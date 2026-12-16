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


def _hr():
    import pytest

    from secondear.scene import street as S

    if not S.HRTF_PATH.exists():
        pytest.skip("HUTUBS pp8 not downloaded")
    return S, S.load_hrirs(S.HRTF_PATH, S.FS)


def test_each_car_alone_is_louder_on_its_own_side_before_and_after_closest_approach():
    """Noise through the car's own track: L-R sign equals sign(sin az) wherever |sin az| > 0.5 and d < 15 m."""
    import numpy as np

    S, hr = _hr()
    d = _data()
    fs, checked = S.FS, 0
    for s in _cars(d):
        tr = s["track"]
        n = round((tr[-1][0] - tr[0][0]) / d["fps"] * fs)
        x = np.random.default_rng(0).standard_normal(n)
        wet = S._moving(x, S._piece_irs(hr, tr))
        for w in range(int(n / fs / 0.5)):
            row = tr[min(int((w + 0.5) * 0.5 * d["fps"]), len(tr) - 1)]
            sin = math.sin(math.radians(row[1]))
            if abs(sin) <= 0.5 or row[3] > 15:
                continue
            a, b = int(w * 0.5 * fs), int((w + 1) * 0.5 * fs)
            lr = 10 * np.log10(np.sum(wet[0, a:b] ** 2) / np.sum(wet[1, a:b] ** 2))
            assert lr * sin > 0, (s["id"], s["t0"] + w * 0.5, row[1], lr)
            checked += 1
    assert checked >= 10


def test_bed_is_left_right_balanced_in_every_second():
    """A bed leaning to one side masked the far cars' side cue (it read +4 dB left where a car was right)."""
    import numpy as np
    import pytest

    S, hr = _hr()
    wav = S.ROOT / "data" / "fsd50k" / "FSD50K.eval_audio" / f"{S.BED_CLIP}.wav"
    if not wav.exists():
        pytest.skip("FSD50K bed clip not downloaded")
    fs = S.FS
    bed = S._balance_lr(
        S._bed(wav, hr, fs, S.BED_DIRS, np.random.default_rng(S.BED_SEED), 30 * fs), fs
    )
    for i in range(1, 29):
        s = bed[:, i * fs : (i + 1) * fs]
        assert abs(10 * np.log10(np.sum(s[0] ** 2) / np.sum(s[1] ** 2))) < 1.0, i
