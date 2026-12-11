"""Cute babble voices for the café ("Animalese" style): one short voiced grain per letter.

A voice is built from a LibriSpeech dev-clean reader that is already on this machine (CC BY 4.0,
https://www.openslr.org/12). From the reader's first utterances we cut voiced grains (pieces of
vowels and voiced consonants, found with a pitch tracker), keep 26 that sound different from each
other and give one to each letter. A line is then spoken letter by letter: every grain is played
faster, which raises its pitch to the voice's target and shortens it to one letter slot. The words
cannot be understood; the rhythm of the words, the commas and the question marks can.

Nothing here is random at run time: the grain choice and the small pitch wobble per letter are
seeded from the reader id and the text, so the same line always gives the same samples.
"""

from __future__ import annotations

import zlib
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np

LS_DEV_CLEAN = Path("asset_downloads") / "librispeech" / "LibriSpeech" / "dev-clean"
SRC_FS = 16000
LETTER_S = 0.068  # one letter slot
FADE_S = 0.012  # raised-cosine edge of a grain
WORD_GAP_S = 0.07
COMMA_GAP_S = 0.16
STOP_GAP_S = 0.28  # after . ! ?
MAX_RATIO = 2.6  # the largest speed-up a grain is cut for
N_UTTS = 16  # utterances of the reader that are searched for grains
CACHE_DIR = Path("speech_v6") / "voices"  # under data/: the grains of a reader, found once
VOWELS = "aeiou"
LETTERS = VOWELS + "bcdfghjklmnpqrstvwxyz"


def reader_utterances(data_root: Path, reader: str, n: int = N_UTTS) -> list[Path]:
    """The first ``n`` flac files of the reader (sorted by name, so the pick is stable)."""
    files = sorted((Path(data_root) / LS_DEV_CLEAN / reader).rglob("*.flac"))
    if len(files) < n:
        raise FileNotFoundError(f"reader {reader}: {len(files)} utterances under {LS_DEV_CLEAN}")
    return files[:n]


def _pitch_track(x: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(f0 per frame, voiced flag, rms per frame) at a 10 ms hop."""
    import librosa

    f0, voiced, _ = librosa.pyin(x, fmin=65.0, fmax=420.0, sr=SRC_FS, frame_length=1024,
                                 hop_length=160)  # fmt: skip
    rms = librosa.feature.rms(y=x, frame_length=1024, hop_length=160)[0]
    n = min(len(f0), len(rms))
    return np.nan_to_num(f0[:n]), voiced[:n].astype(bool), rms[:n]


@lru_cache(maxsize=8)
def reader_voice(data_root: str, reader: str) -> dict:
    """{'f0': the reader's median pitch, 'grains': {letter: (samples at 16 kHz, grain pitch)}}."""
    import librosa
    import soundfile as sf

    cache = Path(data_root) / CACHE_DIR / f"{reader}.npz"
    grain_n = round((LETTER_S + 2 * FADE_S) * MAX_RATIO * SRC_FS)
    if cache.exists():
        z = np.load(cache)
        fresh = int(z["n_utts"]) == N_UTTS and float(z["max_ratio"]) == MAX_RATIO
        if fresh and z["grains"].shape[1] == grain_n:  # a changed letter or fade length cuts the grains again
            grains = {ch: (z["grains"][k], float(z["grain_f0"][k])) for k, ch in enumerate(LETTERS)}
            return {"f0": float(z["f0"]), "grains": grains, "candidates": int(z["candidates"])}
    cands: list[tuple[np.ndarray, float, float, np.ndarray]] = []  # samples, f0, rms, mfcc
    all_f0: list[float] = []
    for f in reader_utterances(Path(data_root), reader):
        x, fs = sf.read(str(f), dtype="float64")
        if fs != SRC_FS or x.ndim != 1:
            raise ValueError(f"{f.name}: expected 16 kHz mono")
        f0, voiced, rms = _pitch_track(x)
        all_f0 += [v for v, ok in zip(f0, voiced) if ok]
        need = grain_n // 160 + 1  # frames a grain spans
        loud = np.median(rms[voiced]) * 0.7 if voiced.any() else 0.0
        i = 0
        while i + need <= len(voiced):
            if voiced[i : i + need].all() and rms[i : i + need].min() > loud:
                a = i * 160
                g = x[a : a + grain_n]
                if len(g) == grain_n:
                    mf = librosa.feature.mfcc(y=g, sr=SRC_FS, n_mfcc=13, n_fft=512, hop_length=160)
                    cands.append((g.copy(), float(np.median(f0[i : i + need])),
                                  float(rms[i : i + need].mean()), mf.mean(axis=1)[1:]))  # fmt: skip
                i += max(need // 2, 1)  # the next grain starts half a grain later
            else:
                i += 1
    if len(cands) < len(LETTERS):
        raise ValueError(f"reader {reader}: only {len(cands)} voiced grains found")
    # 26 grains that differ: farthest-point pick on the MFCC means, from the loudest grain
    feats = np.stack([c[3] for c in cands])
    feats = (feats - feats.mean(0)) / (feats.std(0) + 1e-9)
    picked = [int(np.argmax([c[2] for c in cands]))]
    dist = np.linalg.norm(feats - feats[picked[0]], axis=1)
    while len(picked) < len(LETTERS):
        nxt = int(np.argmax(dist))
        picked.append(nxt)
        dist = np.minimum(dist, np.linalg.norm(feats - feats[nxt], axis=1))
    picked.sort(key=lambda k: -cands[k][2])  # the five loudest grains become the vowels
    grains = {ch: (cands[k][0], cands[k][1]) for ch, k in zip(LETTERS, picked)}
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez(cache, grains=np.stack([cands[k][0] for k in picked]),
             grain_f0=np.array([cands[k][1] for k in picked]), f0=np.median(all_f0),
             candidates=len(cands), n_utts=N_UTTS, max_ratio=MAX_RATIO)  # fmt: skip
    return {"f0": float(np.median(all_f0)), "grains": grains, "candidates": len(cands)}


def _letter(grain: np.ndarray, ratio: float, fs: int) -> np.ndarray:
    """The grain played ``ratio`` times faster, as one windowed letter slot at ``fs``."""
    from scipy.signal import resample_poly

    fr = Fraction(fs / (SRC_FS * ratio)).limit_denominator(60)
    y = resample_poly(grain, fr.numerator, fr.denominator)
    n = round((LETTER_S + 2 * FADE_S) * fs)
    y = y[:n] if len(y) >= n else np.pad(y, (0, n - len(y)))
    k = round(FADE_S * fs)
    ramp = 0.5 - 0.5 * np.cos(np.linspace(0.0, np.pi, k))
    y[:k] *= ramp
    y[-k:] *= ramp[::-1]
    return y


def split_line(text: str) -> list[tuple[str, str]]:
    """[(word as shown, punctuation after it)]: 'Hey! Over here!' -> [('hey','!'),('over',''),('here','!')]."""
    out = []
    for tok in text.replace("’", "'").split():
        tail = ""
        while tok and tok[-1] in ",.!?;:":
            tail = tok[-1] + tail
            tok = tok[:-1]
        word = "".join(ch for ch in tok.lower() if ch.isalpha() or ch == "'")
        if any(ch.isalpha() for ch in word):
            out.append((word, tail))
    return out


def babble_line(data_root: Path, reader: str, text: str, target_f0: float, fs: int = 48000) -> dict:
    """{'audio': mono float64 at ``fs`` (peak about 1), 'words': [{w, t0, t1}], 'duration_s'}."""
    voice = reader_voice(str(data_root), reader)
    rng = np.random.default_rng(zlib.crc32(f"{reader}|{text}".encode()))
    words = split_line(text)
    n_letters = sum(sum(ch.isalpha() for ch in w) for w, _ in words)
    total = n_letters * LETTER_S + len(words) * STOP_GAP_S + 1.0
    y = np.zeros(round(total * fs))
    t, done, out_words = 0.0, 0, []
    for wi, (word, tail) in enumerate(words):
        t0 = t
        n_word = max(sum(c.isalpha() for c in word), 1)
        li = 0
        for ch in word:
            if not ch.isalpha():
                continue
            li += 1
            ch = ch if ch in voice["grains"] else "e"  # letters outside a-z use one grain
            grain, g_f0 = voice["grains"][ch]
            semis = -2.0 * done / max(n_letters - 1, 1) + rng.uniform(-1.1, 1.1)  # falls a little
            if "?" in tail:
                semis += 4.0 * li / n_word  # a question rises on its last word
            if "!" in tail and wi == 0:
                semis += 2.0
            ratio = float(np.clip(target_f0 * 2 ** (semis / 12) / g_f0, 1.0, MAX_RATIO))
            piece = _letter(grain, ratio, fs)
            a = round((t - FADE_S) * fs) if t > FADE_S else 0
            y[a : a + len(piece)] += piece
            t += LETTER_S
            done += 1
        out_words.append({"w": word, "t0": round(t0, 3), "t1": round(t, 3)})
        t += STOP_GAP_S if any(c in tail for c in ".!?") else COMMA_GAP_S if tail else WORD_GAP_S
    end = out_words[-1]["t1"] + FADE_S
    y = y[: round(end * fs)]
    y /= max(np.abs(y).max(), 1e-9)
    return {"audio": y, "words": out_words, "duration_s": round(len(y) / fs, 3)}


def median_f0(x: np.ndarray, fs: int) -> float:
    """Median pitch of the voiced part of ``x`` (0.0 when nothing is voiced)."""
    from scipy.signal import resample_poly

    g = Fraction(SRC_FS, fs).limit_denominator(1000)
    f0, voiced, _ = _pitch_track(resample_poly(x, g.numerator, g.denominator))
    return float(np.median(f0[voiced])) if voiced.any() else 0.0


def raise_clip(x: np.ndarray, ratio: float) -> np.ndarray:
    """``x`` played ``ratio`` times faster: pitch and formants go up together, the clip gets shorter."""
    from scipy.signal import resample_poly

    fr = Fraction(1.0 / ratio).limit_denominator(60)
    return resample_poly(x, fr.numerator, fr.denominator)
