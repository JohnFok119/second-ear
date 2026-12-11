"""Cafe v5: the 74 s story-walk clip (plan checks need the extracted LibriSpeech; file checks
read the tracked scene and clip JSON)."""

import json
from pathlib import Path

import pytest

from secondear.scene import coffee_shop_v5 as v5

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
needs_speech = pytest.mark.skipif(
    not v5._flac(DATA, "1988-24833-0005").is_file(),
    reason="needs data/asset_downloads/librispeech_v5",
)
SCENE = ROOT / "web" / "scenes" / "coffee_shop_v5.json"
CLIP = ROOT / "web" / "clips" / "cafe_v5.json"
needs_files = pytest.mark.skipif(not (SCENE.is_file() and CLIP.is_file()), reason="needs v5 files")


@needs_speech
def test_speech_plan_is_clean():
    v5.check_speech_plan(DATA)
    spans = {t: v5.utterance_spans(DATA, t) for t in v5.SPEECH_TALKERS}
    ids = [s["id"] for v in spans.values() for s in v]
    assert len(ids) == len(set(ids))
    left = spans["talk_left"]
    assert len(left) == 2 and left[0]["text"] != left[1]["text"]
    assert 7 <= left[0]["t0"] and left[0]["t1"] <= 30  # inside sit-two
    assert 33 <= left[1]["t0"] and left[1]["t1"] <= 48  # inside sit-mine


@needs_speech
def test_speech_plan_rejects_a_clash(monkeypatch):
    monkeypatch.setattr(v5, "LEFT_PLAN", [(1.0, ["2428-83699-0042"], [])])
    monkeypatch.setitem(v5.SPEECH_TALKERS, "talk_left", v5.LEFT_PLAN)
    with pytest.raises(ValueError):
        v5.check_speech_plan(DATA)


@needs_files
def test_v5_scene_and_clip_shape():
    scene = json.loads(SCENE.read_text("utf-8"))
    clip = json.loads(CLIP.read_text("utf-8"))
    assert scene["duration_s"] == clip["duration_s"] == 74.0
    assert len(clip["truth_frames"]) >= 740 and clip["fps"] == 10
    assert {"binaural", "right"} <= set(clip["models"])
    ids = [u["id"] for v in scene["utterances"].values() for u in v]
    assert len(ids) == len(set(ids))
    walk2 = [s for s in scene["sources"] if s["track"] == "walk_2"]
    assert min(s["intervals"][0][0] for s in walk2) >= 48.0  # during the coffee beat
    assert set(clip["words"]) == {"talk_front", "talk_left"}
    assert set(clip["clarity"]["talkers"]) >= {"talk_front", "talk_left"}
    for src in scene["sources"]:
        assert len(src.get("clip_offsets_s", src["intervals"])) == len(src["intervals"])
