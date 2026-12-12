"""Cafe v6: the story-walk clip with a real conversation and cute voices (plan checks need the
unpacked LibriSpeech readers; file checks read the tracked scene and clip JSON)."""

import json
import re
from itertools import pairwise
from pathlib import Path

import numpy as np
import pytest

from secondear.scene import babble
from secondear.scene import coffee_shop_v6 as v6

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
READERS = [v[4] for v in v6.VOICES.values()]
needs_readers = pytest.mark.skipif(
    not all(any((DATA / babble.LS_DEV_CLEAN / r).rglob("*.flac")) for r in READERS),
    reason="needs the LibriSpeech dev-clean readers under data/asset_downloads/librispeech",
)
# the style the site plays, read from the one place that names it
STYLE = re.search(
    r"export const STYLE = '(\w+)';", (ROOT / "web" / "cafe" / "clip.js").read_text("utf-8")
).group(1)
SCENE = v6.scene_path(STYLE)
CLIP = ROOT / "web" / "clips" / f"cafe_v6_{STYLE}.json"
needs_files = pytest.mark.skipif(not (SCENE.is_file() and CLIP.is_file()), reason="needs v6 files")


def _fake_spans(shift: dict | None = None) -> dict:
    """Line spans without sound: 68 ms a letter, as the babble voice speaks."""
    out = {}
    for tid, lines in v6.LINES.items():
        out[tid] = []
        for n, (t0, text) in enumerate(lines):
            t0 += (shift or {}).get((tid, n), 0.0)
            dur = sum(c.isalpha() for c in text) * babble.LETTER_S + 0.07 * text.count(" ")
            out[tid].append({"id": f"{tid}_{n:02d}", "t0": t0, "t1": t0 + dur, "text": text})
    return out


def test_split_line_keeps_words_and_marks():
    assert babble.split_line("Hey! Over here!") == [("hey", "!"), ("over", ""), ("here", "!")]
    assert babble.split_line("I still can't find my mug.")[2] == ("can't", "")
    assert babble.split_line("So, what?") == [("so", ","), ("what", "?")]


def test_the_looks_match_the_characters():
    # Johnny, 2026-12-11: the guest on the left looks feminine and must not have a man's voice
    assert v6.VOICES["talk_left"][3] == "feminine"
    assert v6.VOICES["talk_front"][3] == "masculine" and v6.VOICES["talk_behind"][3] == "masculine"
    speakers = DATA / "asset_downloads" / "librispeech" / "LibriSpeech" / "SPEAKERS.TXT"
    if speakers.is_file():
        sex = {}
        for line in speakers.read_text("utf-8", errors="ignore").splitlines():
            if line and not line.startswith(";"):
                f = [x.strip() for x in line.split("|")]
                sex[f[0]] = f[1]
        for _, _, _, look, reader, _ in v6.VOICES.values():
            assert sex[reader] == ("F" if look == "feminine" else "M"), reader
    # a feminine voice is pitched above a masculine one
    assert v6.VOICES["talk_left"][5] > v6.VOICES["talk_front"][5] > v6.VOICES["talk_behind"][5]


def test_the_conversation_plan_holds_its_rules():
    spans = _fake_spans()
    v6.check_speech_plan(spans)
    front = spans["talk_front"]
    assert (
        front[0]["text"].startswith("Hey") and "Hello" in front[1]["text"]
    )  # a hello on the way in
    assert front[1]["t1"] <= 7.5
    assert front[-1]["text"] == "Bye!" and front[-1]["t0"] == v6.BYE_S  # then nothing more
    assert not any(48 <= s["t0"] < 60 for s in front)  # quiet while the visitor is at the counter


def test_the_beat_clock_is_the_sites():
    # the clip is cut to the walk's beats: web/cafe/story.js (clipStart, len) and acts.js BYE.say
    story = (ROOT / "web" / "cafe" / "story.js").read_text("utf-8")
    rows = re.findall(
        r"\{ id: '([a-z-]+)',\s+len: ([\d.]+|null),.*?clipStart: ([\d.]+|null),", story
    )
    site = {i: (float(c), float(c) + float(n)) for i, n, c in rows if c != "null" and n != "null"}
    assert site == {k: (float(a), float(b)) for k, (a, b) in v6.STORY_BEATS.items()}
    acts = (ROOT / "web" / "cafe" / "acts.js").read_text("utf-8")
    assert float(re.search(r"export const BYE = \{ say: ([\d.]+)", acts).group(1)) == v6.BYE_SAY_S
    assert v6.BYE_S == 66.9
    front = _fake_spans()["talk_front"]
    assert (
        front[-2]["t1"] <= v6.STORY_BEATS["sit-again"][1]
    )  # the last sit-again line ends before the walk out


@pytest.mark.parametrize(
    "shift",
    [
        {("talk_front", 4): -8.0},  # the friend talks over the guest on the left
        {("talk_front", 7): 8.0},  # the friend talks while the visitor is at the counter
        {("talk_front", 9): 1.2},  # the last line runs into the "Bye!"
        {("talk_left", 1): -10.0},  # the left guest's second line leaves sit-mine
    ],
)
def test_the_plan_rejects_a_clash(shift):
    with pytest.raises(ValueError):
        v6.check_speech_plan(_fake_spans(shift))


@needs_readers
def test_babble_line_is_built_to_the_letter():
    reader, target = v6.VOICES["talk_left"][4], v6.VOICES["talk_left"][5]
    text = "No way, you got the tickets?"
    a = babble.babble_line(DATA, reader, text, target)
    b = babble.babble_line(DATA, reader, text, target)
    assert np.array_equal(a["audio"], b["audio"])  # nothing random at run time
    assert [w["w"] for w in a["words"]] == ["no", "way", "you", "got", "the", "tickets"]
    for w in a["words"]:
        assert abs((w["t1"] - w["t0"]) - len(w["w"]) * babble.LETTER_S) < 1e-3
    assert abs(np.abs(a["audio"]).max() - 1.0) < 1e-9
    got = babble.median_f0(a["audio"], 48000)
    assert 0.85 * target < got < 1.15 * target  # the voice lands on its pitch


@needs_files
def test_v6_scene_and_clip_shape():
    scene = json.loads(SCENE.read_text("utf-8"))
    clip = json.loads(CLIP.read_text("utf-8"))
    assert scene["name"] == f"coffee_shop_v6_{STYLE}" and scene["duration_s"] == 74.0
    assert clip["duration_s"] == 74.0 and clip["clip"] == f"cafe_v6_{STYLE}"
    by_id = {s["id"]: s for s in scene["sources"]}
    for tid, (_, _, _, look, _, _) in v6.VOICES.items():
        assert by_id[tid]["kind"] == "voice" and by_id[tid]["clip"]["look"] == look
        assert by_id[tid]["clip"]["path"].startswith(f"speech_v6/{STYLE}/")
    front = by_id["talk_front"]["intervals"]
    assert 2.0 <= front[0][0] <= 5.0  # the hello, after the door
    assert front[-1][0] == v6.BYE_S and front[-1][1] < 68.0  # "Bye!", then quiet
    assert not any(a < 60 and b > 48 for a, b in front)  # quiet at the counter
    left = by_id["talk_left"]["intervals"]
    assert (
        len(left) == 2
        and 7 <= left[0][0]
        and left[0][1] <= 30
        and 33 <= left[1][0]
        and left[1][1] <= 48
    )
    for a, b in front:  # the friend never talks over the guest on the left
        assert all(b + 0.5 <= la or lb + 0.5 <= a for la, lb in left)
    # words: the friend's and the left guest's, inside their lines, in order
    assert set(clip["words"]) == {"talk_front", "talk_left"}
    for tid, ws in clip["words"].items():
        assert all(w["t0"] < w["t1"] for w in ws)
        assert all(a["t1"] <= b["t0"] + 1e-6 for a, b in pairwise(ws))
        ivs = by_id[tid]["intervals"]
        assert all(any(a - 1e-6 <= w["t0"] and w["t1"] <= b + 0.05 for a, b in ivs) for w in ws)
    said = " ".join(w["w"] for w in clip["words"]["talk_front"])
    assert said.startswith("hey over here hello so good to see you") and said.endswith("bye")
    # both models were run on this clip, and the clarity table covers every voice and laugh
    for m in ("binaural", "right"):
        assert (
            len(clip["models"][m]["frames"]) == 740 and "recall20" in clip["models"][m]["metrics"]
        )
    assert set(clip["clarity"]["talkers"]) == {*v6.VOICES, *v6.LAUGHS}
    credits = " ".join(c["title"] for c in scene["credits"])
    assert ("LibriSpeech" if STYLE == "babble" else "Kokoro-82M") in credits and "played faster" in credits


@needs_files
def test_v6_clip_files_are_small():
    assert CLIP.stat().st_size < 2_000_000
    assert CLIP.with_suffix(".mp3").stat().st_size < 1_600_000
