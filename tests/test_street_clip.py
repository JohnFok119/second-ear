"""The street clip: only CC0 / CC-BY sources, every clip credited, mp3 present and small."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OK = {"CC0", "CC-BY-3.0", "CC-BY-4.0"}


def _data():
    return json.loads((ROOT / "web" / "clips" / "street.json").read_text(encoding="utf-8"))


def test_street_json_lists_only_cc0_or_cc_by():
    d = _data()
    assert d["credits"] and d["sources"]
    assert {c["license"] for c in d["credits"]} <= OK
    assert all(s["license"] in OK for s in d["sources"])
    assert d["bed"]["license"] in OK


def test_every_clip_id_is_in_credits_md():
    d = _data()
    text = (ROOT / "web" / "CREDITS.md").read_text(encoding="utf-8")
    section = text.split("## Street clip", 1)[1].split("\n## ", 1)[0]
    ids = {c["id"] for c in d["credits"]}
    assert ids >= {s["clip"] for s in d["sources"]} | {d["bed"]["clip"]}
    for cid in ids:
        assert re.search(rf"freesound\.org/s/{cid}/", section), cid


def test_street_mp3_exists_and_is_small():
    mp3 = ROOT / "web" / "clips" / "street.mp3"
    assert mp3.is_file()
    assert 0 < mp3.stat().st_size < 600_000
