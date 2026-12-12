"""The `words` style of the v6 voices: a text-to-speech voice says each line, then it is made cute.

It needs the Kokoro text-to-speech package: the `tts` extra in pyproject.toml (Johnny's yes, 2026-12-11). The first
run downloads the voice model (about 330 MB) and a small English word model (spaCy en_core_web_sm) by itself.

For every line of `coffee_shop_v6.LINES` it writes `data/speech_v6/tts/<talker>_<nn>.wav` (48 kHz mono)
and a `.json` beside it with the word times, which is what `coffee_shop_v6.line_audio('words')` reads.

Voice per look (Kokoro-82M, Apache-2.0, https://huggingface.co/hexgrad/Kokoro-82M): the friend and the
man behind get masculine voices, the guest on the left a feminine one. "Cute": the pitch goes up by
`SEMITONES` (formants move with it, so the voice gets smaller, like a cartoon character) and the line
is `TEMPO` times quicker. The words stay understandable.

Run: uv run --extra tts python scripts/make_speech_v6.py      (then: render_cafe_v6.py words)
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

from secondear.scene import coffee_shop_v6 as v6
from secondear.scene.babble import split_line

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "speech_v6" / "tts"
KOKORO_FS = 24000
# talker -> (Kokoro voice id, semitones up, tempo). Grades on the model card: am_michael C+, af_heart A, am_fenrir C+.
CUTE = {
    "talk_front": ("am_michael", 9.0, 1.12),
    "talk_left": ("af_heart", 7.0, 1.12),
    "talk_behind": ("am_fenrir", 5.0, 1.12),
}


def speak(pipe, voice: str, text: str) -> tuple[np.ndarray, list[dict]]:
    """(audio at 24 kHz, [{w, t0, t1}] with the voice's own word times where it gives them)."""
    chunks, words, at = [], [], 0.0
    for r in pipe(text, voice=voice, speed=1.0):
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


def cute(x: np.ndarray, semitones: float, tempo: float, tmp: Path) -> np.ndarray:
    """Pitch up (formants follow) and quicker, with ffmpeg's rubberband filter; returns 48 kHz mono."""
    src, dst = tmp / "in.wav", tmp / "out.wav"
    sf.write(str(src), x.astype(np.float32), KOKORO_FS)
    af = f"rubberband=pitch={2 ** (semitones / 12):.5f}:tempo={tempo}:formant=shifted"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-af", af,
                    "-ar", str(v6.FS), "-ac", "1", str(dst)], check=True)  # fmt: skip
    y, fs = sf.read(str(dst), dtype="float64")
    assert fs == v6.FS
    return y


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
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT / "_tmp"
    tmp.mkdir(exist_ok=True)
    for tid, lines in v6.LINES.items():
        voice, semis, tempo = CUTE[tid]
        for n, (_, text) in enumerate(lines):
            x, words = speak(pipe, voice, text)
            if len(words) != len(split_line(text)):
                words = spread_words(text, len(x) / KOKORO_FS)
            y = cute(x, semis, tempo, tmp)
            y /= max(float(np.abs(y).max()), 1e-9)
            y, lead = trim(y)
            dur = len(y) / v6.FS
            words = [
                {
                    "w": w["w"],
                    "t0": round(min(max(w["t0"] / tempo - lead, 0.0), dur), 3),
                    "t1": round(min(max(w["t1"] / tempo - lead, 0.0), dur), 3),
                }
                for w in words
            ]
            wav = OUT / f"{tid}_{n:02d}.wav"
            sf.write(str(wav), y, v6.FS, subtype="FLOAT")
            wav.with_suffix(".json").write_text(
                json.dumps({"text": text, "voice": voice, "semitones": semis, "tempo": tempo,
                            "words": words}, indent=2) + "\n", encoding="utf-8")  # fmt: skip
            print(f"{tid}_{n:02d} {voice} {len(y) / v6.FS:5.2f} s  {text}")
    for f in tmp.iterdir():
        f.unlink()
    tmp.rmdir()


if __name__ == "__main__":
    main()
