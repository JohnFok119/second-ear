"""The `words` style of the v6 voices: a text-to-speech voice says each line, then it is made a cartoon voice.

It needs the Kokoro text-to-speech package: the `tts` extra in pyproject.toml (Johnny's yes, 2026-12-11). The first
run downloads the voice model (about 330 MB), each voice it has not used yet and a small English word model
(spaCy en_core_web_sm) by itself.

For every line of `coffee_shop_v6.LINES` it writes `data/speech_v6/tts/<talker>_<nn>.wav` (48 kHz mono)
and a `.json` beside it with the word times, which is what `coffee_shop_v6.line_audio('words')` reads.

The cartoon voice (Johnny's pick of six samples, 2026-12-15: "E. Bouncy boy"; the first voice, a man's voice raised
9 semitones by a pitch shifter, was "still a real person"):
1. the starting voice is a mix of Kokoro voices (Kokoro-82M, Apache-2.0, https://huggingface.co/hexgrad/Kokoro-82M)
   that fits the character's look: the friend and the man behind lean masculine, the guest on the left is feminine;
2. it speaks slowly (`speed`);
3. the melody of the line is made `melody` times larger: the high parts play a little quicker and the low parts a
   little slower, like a tape that follows the tune (`bounce`);
4. the recording is played `tape` times faster, the old cartoon trick: pitch, voice size and pace go up together.
   Plain resampling, no pitch shifter, so no machine sound.
The words stay understandable.

Run: uv run --extra tts python scripts/make_speech_v6.py      (then: render_cafe_v6.py words)
"""

from __future__ import annotations

import json
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from scipy.interpolate import interp1d
from scipy.ndimage import gaussian_filter1d

from secondear.scene import coffee_shop_v6 as v6
from secondear.scene.babble import split_line

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "speech_v6" / "tts"
KOKORO_FS = 24000
HOP = 256  # pitch track hop at 24 kHz (10.7 ms)
# talker -> (Kokoro voices and their weights, the voice's own speed, tape ratio, melody factor).
# Measured pitch after the treatment is printed by the run and written to each line's record.
TOON = {
    "talk_front": ({"am_michael": 1, "af_heart": 1}, 0.75, 1.5, 1.8),
    "talk_left": ({"af_heart": 1}, 0.75, 1.5, 1.8),
    "talk_behind": ({"am_fenrir": 2, "af_heart": 1}, 0.75, 1.5, 1.8),
}


def voice_name(mix: dict[str, float]) -> str:
    """'am_michael + af_heart' for an even mix, '2 am_fenrir + 1 af_heart' for an uneven one."""
    even = len(set(mix.values())) == 1
    return " + ".join(n if even else f"{w:g} {n}" for n, w in mix.items())


def speak(pipe, voice, text: str, speed: float) -> tuple[np.ndarray, list[dict]]:
    """(audio at 24 kHz, [{w, t0, t1}] with the voice's own word times where it gives them)."""
    chunks, words, at = [], [], 0.0
    for r in pipe(text, voice=voice, speed=speed):
        x = np.asarray(r.audio, dtype=np.float64)
        for tok in getattr(r, "tokens", None) or []:
            w = "".join(ch for ch in tok.text.lower() if ch.isalpha() or ch == "'")
            if w and tok.start_ts is not None and tok.end_ts is not None:
                words.append({"w": w, "t0": at + float(tok.start_ts), "t1": at + float(tok.end_ts)})
        chunks.append(x)
        at += len(x) / KOKORO_FS
    return np.concatenate(chunks), words


def spread_words(text: str, dur: float) -> list[dict]:
    """Fallback when the voice gives no word times: letters-proportional over the line."""
    ws = [w for w, _ in split_line(text)]
    total = sum(len(w) for w in ws)
    out, t = [], 0.0
    for w in ws:
        d = dur * len(w) / total
        out.append({"w": w, "t0": t, "t1": t + d})
        t += d
    return out


def pitch_hz(x: np.ndarray, fs: int, hi: float = 700.0) -> np.ndarray:
    """The voiced pitch values of a line (Hz), by librosa's pYIN."""
    f0, voiced, _ = librosa.pyin(x, fmin=60.0, fmax=hi, sr=fs, frame_length=2048, hop_length=HOP)
    return f0[voiced & np.isfinite(f0)]


def bounce(x: np.ndarray, k: float) -> tuple[np.ndarray, np.ndarray]:
    """Makes the melody of a line k times larger (in semitones around its middle pitch).

    The local play speed follows the pitch: r(t) = (f0(t) / median f0) ** (k - 1), so a part that is
    above the middle gets higher still (and a little shorter), a part below gets lower (and longer).
    Returns the line and `tau`: the new time, in samples, of every sample of the old line (for the
    word times). A line with too little voiced sound to find a melody comes back unchanged.
    """
    f0, voiced, _ = librosa.pyin(
        x, fmin=60.0, fmax=500.0, sr=KOKORO_FS, frame_length=2048, hop_length=HOP
    )
    ok = voiced & np.isfinite(f0)
    t = np.arange(len(x), dtype=np.float64)
    if ok.sum() < 8 or k == 1.0:
        return x, t
    idx = np.arange(len(f0))
    lf = gaussian_filter1d(
        np.interp(idx, idx[ok], np.log(f0[ok])), 3.0
    )  # through the unvoiced parts
    r = np.clip(np.exp((k - 1.0) * (lf - np.median(np.log(f0[ok])))), 0.72, 1.5)
    r_t = np.interp(t, idx * HOP, r)
    tau = np.concatenate([[0.0], np.cumsum(1.0 / r_t)[:-1]])
    src = np.interp(np.arange(int(tau[-1])), tau, t)  # the old position of every new sample
    return interp1d(t, x, kind="cubic", assume_sorted=True)(src), tau


def tape(x: np.ndarray, ratio: float) -> np.ndarray:
    """Plays the recording `ratio` times faster (pitch, voice size and pace together); 48 kHz mono."""
    return librosa.resample(x, orig_sr=KOKORO_FS * ratio, target_sr=v6.FS, res_type="soxr_vhq")


def trim(y: np.ndarray, floor_db: float = -40.0, pad_s: float = 0.03) -> tuple[np.ndarray, float]:
    """Cuts the silence the voice leaves before and after a line (about 0.35 s and 0.5 s); returns the
    line and the seconds cut from its start, so the word times can follow."""
    loud = np.nonzero(np.abs(y) > 10 ** (floor_db / 20))[0]
    a = max(int(loud[0]) - round(pad_s * v6.FS), 0)
    b = min(int(loud[-1]) + round(pad_s * v6.FS), len(y))
    return y[a:b], a / v6.FS


def main() -> None:
    from kokoro import KPipeline  # the `tts` extra

    pipe = KPipeline(lang_code="a")  # American English
    packs = {}

    def mixed(mix: dict[str, float]):
        for name in mix:
            if name not in packs:
                packs[name] = pipe.load_single_voice(name)
        return sum(packs[n] * w for n, w in mix.items()) / sum(mix.values())

    OUT.mkdir(parents=True, exist_ok=True)
    for tid, lines in v6.LINES.items():
        mix, speed, ratio, melody = TOON[tid]
        voice, name, hz = mixed(mix), voice_name(mix), []
        for n, (_, text) in enumerate(lines):
            x, words = speak(pipe, voice, text, speed)
            if len(words) != len(split_line(text)):
                words = spread_words(text, len(x) / KOKORO_FS)
            x, tau = bounce(x, melody)
            y = tape(x, ratio)
            y /= max(float(np.abs(y).max()), 1e-9)
            y, lead = trim(y)
            dur = len(y) / v6.FS

            def at(sec: float, tau=tau, lead=lead, dur=dur, ratio=ratio) -> float:
                """A time of the spoken line -> its time in the finished line."""
                i = min(max(sec * KOKORO_FS, 0.0), len(tau) - 1.0)
                moved = float(np.interp(i, np.arange(len(tau)), tau)) / KOKORO_FS / ratio - lead
                return round(min(max(moved, 0.0), dur), 3)

            words = [{"w": w["w"], "t0": at(w["t0"]), "t1": at(w["t1"])} for w in words]
            line_hz = pitch_hz(y, v6.FS)
            hz.append(line_hz)
            wav = OUT / f"{tid}_{n:02d}.wav"
            sf.write(str(wav), y, v6.FS, subtype="FLOAT")
            wav.with_suffix(".json").write_text(
                json.dumps({"text": text, "voice": name, "speed": speed, "tape": ratio, "melody": melody,
                            "pitch_hz": round(float(np.median(line_hz)), 1) if len(line_hz) else None,
                            "words": words}, indent=2) + "\n", encoding="utf-8")  # fmt: skip
            print(f"{tid}_{n:02d} {name} {dur:5.2f} s  {text}")
        allhz = np.concatenate(hz)
        spread = float(np.std(12 * np.log2(allhz / np.median(allhz))))
        print(
            f"{tid}: middle pitch {np.median(allhz):.0f} Hz, melody spread {spread:.1f} semitones"
        )


if __name__ == "__main__":
    main()
