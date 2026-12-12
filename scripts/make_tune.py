"""The street tune of the story walk: a small marimba loop, written and played by this script.

Johnny picked it on the sound page of 2026-12-11 ("B: bouncy marimba"). The notes below are the whole
tune: a melody in C major over a two-note bass and soft off-beat chord dabs, 100 beats per minute with
a light swing, eight bars. Every note is a sine with a quick fourth-harmonic click (a marimba bar) or
a soft low pluck; there are no samples, so nobody else owns any part of it.

The loop is seamless: a note that rings past the end is wrapped round to the start.

The file has two equal channels, so both ears get the tune.

Run: uv run python scripts/make_tune.py        (writes web/clips/tune.mp3 and web/clips/tune.json)
"""

from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
OUT_MP3 = ROOT / "web" / "clips" / "tune.mp3"
OUT_JSON = ROOT / "web" / "clips" / "tune.json"
FS = 44100
BPM = 100
BARS = 8
SWING = 0.28  # every second eighth note comes this share of an eighth late
PEAK = 0.5  # of full scale
NOTE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

MELODY = (
    "G4 . C5 . E5 D5 C5 . | A4 . C5 . F5 E5 D5 . | G4 B4 D5 G5 F5 D5 B4 . | C5 . E5 . G5 . . . | "
    "G4 . C5 . E5 D5 C5 E5 | F5 . A5 . G5 F5 E5 . | D5 E5 F5 D5 B4 G4 B4 D5 | C5 . . G4 C5 . . ."
)  # one entry per eighth note
BASS = (
    "C3 G3 C3 G3 | F3 C3 F3 C3 | G3 D3 G3 D3 | C3 G3 C3 . | "
    "C3 G3 C3 G3 | F3 C3 F3 C3 | G3 D3 G3 D3 | C3 . C3 ."
)  # one entry per beat
CHORDS = (
    [["E4", "G4"]] * 4
    + [["F4", "A4"]] * 4
    + [["D4", "G4"]] * 4
    + [["E4", "G4"]] * 3
    + [None]
    + [["E4", "G4"]] * 4
    + [["F4", "A4"]] * 4
    + [["D4", "G4"]] * 4
    + [["E4", "G4"]]
    + [None] * 3
)  # one entry per beat, played on the off-beat


def hz(name: str) -> float:
    return 440.0 * 2 ** ((NOTE[name[0]] + 12 * (int(name[-1]) + 1) - 69) / 12)


def marimba(f: float, dur: float) -> np.ndarray:
    t = np.arange(int(FS * dur)) / FS
    x = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-22 * t)
    return x * np.exp(-7.5 * t) * np.minimum(1, t / 0.003)


def pluck(f: float, dur: float) -> np.ndarray:
    t = np.arange(int(FS * dur)) / FS
    x = np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-9 * t)
    return x * np.exp(-4.5 * t) * np.minimum(1, t / 0.006)


def seq(s: str) -> list[str | None]:
    return [None if x == "." else x for x in s.replace("|", " ").split()]


def render() -> np.ndarray:
    step = 60 / BPM / 2  # an eighth note
    n = round(FS * BARS * 8 * step)
    y = np.zeros(n)

    def put(x: np.ndarray, at: float, gain: float) -> None:
        idx = (
            round(FS * at) + np.arange(len(x))
        ) % n  # wraps: the tail of a late note lands on the start
        np.add.at(y, idx, gain * x)

    melody, bass = seq(MELODY), seq(BASS)
    assert len(melody) == BARS * 8 and len(bass) == BARS * 4 and len(CHORDS) == BARS * 4
    for k, note in enumerate(melody):
        if note:
            put(marimba(hz(note), 1.6), k * step + (SWING * step if k % 2 else 0), 0.5)
    for k, note in enumerate(bass):
        if note:
            put(pluck(hz(note), 1.2), k * 2 * step, 0.42)
    for k, chord in enumerate(CHORDS):
        for note in chord or []:
            put(marimba(hz(note), 0.7), k * 2 * step + step + SWING * step, 0.13)
    return y / np.abs(y).max() * PEAK


def main() -> None:
    y = render()
    with tempfile.TemporaryDirectory(dir=ROOT / "data") as tmp:  # data/ is git-ignored
        wav = Path(tmp) / "tune.wav"
        # two equal channels: the page splits every clip into a left and a right ear, and a one-channel file
        # would reach the left ear only (web/cafe/audio.js, createChannelSplitter)
        sf.write(str(wav), np.stack([y, y], axis=1).astype(np.float32), FS)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
                        "-ac", "2", "-b:a", "128k", str(OUT_MP3)], check=True)  # fmt: skip
    info = {
        "name": "tune",
        "duration_s": round(len(y) / FS, 3),
        "channels": 2,
        "bpm": BPM,
        "bars": BARS,
        "made_by": "scripts/make_tune.py (notes and sound made by code, no samples)",
    }
    OUT_JSON.write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT_MP3} ({OUT_MP3.stat().st_size} bytes), loop {info['duration_s']} s")


if __name__ == "__main__":
    main()
