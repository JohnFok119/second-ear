"""Clarity score maths on synthetic signals; the real-data check skips without the BRIRs."""

import importlib.util
import json
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("clarity_cafe", ROOT / "scripts" / "clarity_cafe.py")
cc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cc)

NB, NF = len(cc.BANDS_HZ), 5


def _p(db_left, db_right):
    """Constant band power [2, bands, frames] at the given dB levels."""
    return np.stack(
        [np.full((NB, NF), 10 ** (db_left / 10)), np.full((NB, NF), 10 ** (db_right / 10))]
    )


def test_weights_sum_to_one():
    assert sum(cc.BAND_WEIGHTS.values()) == pytest.approx(1.0, abs=1e-3)


def test_equal_stem_and_rest_gives_half():
    r = cc.clarity_from_powers(_p(0, 0), _p(0, 0))
    assert r["my"] == pytest.approx(0.5, abs=1e-3)
    assert r["two"] == pytest.approx(0.5, abs=1e-3)


def test_stem_30_db_above_rest_gives_one():
    r = cc.clarity_from_powers(_p(30, 30), _p(0, 0))
    assert r["my"] == pytest.approx(1.0, abs=1e-3)
    assert r["two"] == pytest.approx(1.0, abs=1e-3)


def test_stem_only_in_left_ear():
    stem = _p(30, -60)
    rest = _p(0, 0)
    r = cc.clarity_from_powers(stem, rest)
    assert r["two"].min() > 0.95
    assert r["my"].max() < 0.05


def test_null_outside_intervals():
    entry, _ = cc.talker_entry(_p(0, 0), _p(0, 0), [[0.1, 0.3]], "voice")
    assert [v is not None for v in entry["two"]] == [False, True, True, False, False]
    assert [v is not None for v in entry["my"]] == [False, True, True, False, False]
    assert entry["levels_db"]["left"][0] is None and len(entry["levels_db"]["right"][1]) == NB


def test_aud_per_ear_per_band():
    entry, _ = cc.talker_entry(_p(30, 0), _p(0, 0), [[0.1, 0.3]], "voice")
    assert entry["aud"]["left"][0] is None and entry["aud"]["right"][4] is None
    assert len(entry["aud"]["left"][1]) == NB
    assert entry["aud"]["left"][1] == [1.0] * NB  # 30 dB above the rest
    assert entry["aud"]["right"][1] == [0.5] * NB  # equal power


def test_band_powers_find_tone_band():
    fs = 16000
    t = np.arange(fs * 2) / fs
    x = np.stack([np.sin(2 * np.pi * 1000 * t)] * 2)
    p = cc.band_powers(x, fs, 20)
    assert int(np.argmax(p[0, :, 10])) == cc.BANDS_HZ.index(1000)


@pytest.mark.skipif(
    not (ROOT / "data" / "brir" / "prepared").is_dir(), reason="needs data/brir/prepared"
)
def test_real_clip_left_talker_better_with_two_ears():
    scene = json.loads((ROOT / "web" / "scenes" / "coffee_shop_v3.json").read_text("utf-8"))
    scene["sources"] = [s for s in scene["sources"] if s["id"] in ("talk_left", "door_open_1")]
    _clar, raw = cc.compute(scene, ROOT / "data", 300)
    a = raw["talk_left"]["active"]
    assert raw["talk_left"]["two"][a].mean() > raw["talk_left"]["my"][a].mean()


def test_fold_pieces_puts_walking_frames_back_under_the_plain_id():
    def entry(two):
        lv = [[1.0] if v is not None else None for v in two]
        return {"kind": "voice", "two": two, "my": list(two), "levels_db": {"left": lv, "right": lv},
                "aud": {"left": lv, "right": lv}}

    talkers = {"talk_front": entry([None, None, 0.9]), "talk_front@0": entry([0.5, 0.6, None]),
               "laugh_right@1": entry([None, 0.7, None])}
    cc.fold_pieces(talkers)
    assert set(talkers) == {"talk_front", "laugh_right"}
    assert talkers["talk_front"]["two"] == [0.5, 0.6, 0.9]
    assert talkers["talk_front"]["my"] == [0.5, 0.6, 0.9]
    assert talkers["talk_front"]["levels_db"]["left"] == [[1.0], [1.0], [1.0]]
    assert talkers["laugh_right"]["two"] == [None, 0.7, None]
