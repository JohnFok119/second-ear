"""The street clip carries both models' guesses and the truth per frame (no model run here)."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _data():
    return json.loads((ROOT / "web" / "clips" / "street.json").read_text(encoding="utf-8"))


def test_models_block_has_both_models_with_300_frames():
    d = _data()
    assert d["hit_deg"] == 20
    assert set(d["models"]) == {"binaural", "right"}
    for m in d["models"].values():
        assert len(m["frames"]) == 300


def test_metrics_in_unit_range():
    for m in _data()["models"].values():
        for k in ("precision20", "recall20", "F20"):
            assert 0.0 <= m["metrics"][k] <= 1.0


def test_truth_frames_length():
    assert len(_data()["truth_frames"]) == 300
