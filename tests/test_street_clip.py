"""The street clip: only CC0 / CC-BY sources, every clip credited, mp3 present and small."""
import json
import math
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


def _rel_az(world_xz, pose):
    """Azimuth (+ left) of a world point for a listener pose (x, z, heading deg turned left from -Z)."""
    dx, dz = world_xz[0] - pose[0], world_xz[1] - pose[1]
    h = math.radians(pose[2])
    ahead = -dx * math.sin(h) - dz * math.cos(h)
    left = -dx * math.cos(h) + dz * math.sin(h)
    return math.degrees(math.atan2(left, ahead))


def _cars(d):
    return [s for s in d["sources"] if s["kind"] == "car"]


def test_listener_has_300_frames_and_loop_is_10_to_30():
    d = _data()
    assert len(d["listener"]) == 300 and d["fps"] == 10
    assert all(len(p) == 3 for p in d["listener"])
    assert d["loop"] == [10.0, 30.0] and d["intro_s"] == 10.0 and d["duration_s"] == 30.0


def test_car_track_matches_world_and_listener_at_closest_frame():
    d = _data()
    cars = _cars(d)
    assert len(cars) == 3
    for s in cars:
        row = min(s["track"], key=lambda r: r[3])
        f, az = row[0], row[1]
        world = next(w for w in s["world"] if round(w[0] * d["fps"]) == f)
        want = _rel_az((world[1], world[2]), d["listener"][f])
        diff = abs((az - want + 180) % 360 - 180)
        assert diff < 10, (s["id"], az, want)


def test_car_closest_approaches_are_at_5_17_25_s():
    d = _data()
    for s, want in zip(_cars(d), (5.0, 17.0, 25.0), strict=True):
        row = min(s["track"], key=lambda r: r[3])
        assert abs(row[0] / d["fps"] - want) <= 0.2, (s["id"], row)
        assert s["model"].startswith("cars_") and s["lane_z"] < -5.7
