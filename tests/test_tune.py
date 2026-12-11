"""The street tune of the story walk: the clip, its record, the generator and the wiring (no browser, no ffmpeg)."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MP3 = ROOT / "web" / "clips" / "tune.mp3"
META = ROOT / "web" / "clips" / "tune.json"


def _load_make_tune():
    spec = importlib.util.spec_from_file_location("make_tune", ROOT / "scripts" / "make_tune.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_clip_exists_and_is_small():
    assert MP3.is_file()
    assert MP3.stat().st_size < 400_000


def test_record_says_19_2_seconds():
    assert json.loads(META.read_text(encoding="utf-8"))["duration_s"] == 19.2


def test_render_length_peak_and_determinism():
    mod = _load_make_tune()
    a = mod.render()
    b = mod.render()
    assert len(a) == round(44100 * 19.2)
    assert abs(float(np.abs(a).max()) - 0.5) < 1e-6
    assert np.array_equal(a, b)


def test_wiring_is_in_the_page_code():
    sound = (ROOT / "web" / "cafe" / "storysound.js").read_text(encoding="utf-8")
    cafe = (ROOT / "web" / "cafe" / "cafe.js").read_text(encoding="utf-8")
    assert "MUSIC_LEVEL" in sound and "MUSIC_END" in sound
    assert "clips/tune.mp3" in cafe
    assert "musicAudio.fadeTo(g.music" in cafe


def test_the_loop_length_in_the_page_is_the_clip_length():
    sound = (ROOT / "web" / "cafe" / "storysound.js").read_text(encoding="utf-8")
    cafe = (ROOT / "web" / "cafe" / "cafe.js").read_text(encoding="utf-8")
    dur = json.loads(META.read_text(encoding="utf-8"))["duration_s"]
    assert f"export const TUNE_LOOP_S = {dur};" in sound
    assert "loopLen: TUNE_LOOP_S" in cafe


def test_the_tune_reaches_both_ears():
    # the page splits every clip into a left and a right ear (audio.js createChannelSplitter): a one-channel
    # file would play in the left ear only
    import soundfile as sf

    x, _ = sf.read(str(MP3))
    assert x.ndim == 2 and x.shape[1] == 2
    assert float(np.abs(x[:, 0] - x[:, 1]).max()) < 1e-3
    assert json.loads(META.read_text(encoding="utf-8"))["channels"] == 2
