import numpy as np

from secondear.scene import cafe_walk as cw


def test_relative_at_seat_returns_own_direction():
    for az, d in [(0.0, 1.5), (90.0, 1.5), (-130.0, 5.49), (179.59, 2.93)]:
        pt = cw.world_point({"az_deg": az, "dist_m": d})
        a, r = cw.relative((0.0, 0.0, 0.0), pt)
        assert abs(float(cw.wrap_deg(a - az))) < 1e-9
        assert abs(r - d) < 1e-9


def test_turn_left_moves_front_source_to_the_right():
    pt = cw.world_point({"az_deg": 0.0, "dist_m": 2.0})
    a, r = cw.relative((0.0, 0.0, 90.0), pt)
    assert abs(a - (-90.0)) < 1e-9
    assert abs(r - 2.0) < 1e-9


def test_walking_towards_a_source_shortens_distance():
    pt = cw.world_point({"az_deg": 0.0, "dist_m": 3.0})
    a, r = cw.relative((0.0, -1.0, 0.0), pt)
    assert abs(a) < 1e-9 and abs(r - 2.0) < 1e-9


def test_splice_keeps_seat_samples_identical():
    rng = np.random.default_rng(0)
    old = rng.integers(-3000, 3000, size=(1000, 2)).astype(np.int16)
    new = rng.integers(-3000, 3000, size=(1000, 2)).astype(np.int16)
    spans = [(0, 200), (500, 700)]
    out = cw.splice(old, new, spans, xf=20)
    seat = np.ones(1000, bool)
    for a, b in spans:
        seat[a:b] = False
    assert np.array_equal(out[seat], old[seat].astype(np.float64))
    assert np.array_equal(out[20:180], new[20:180].astype(np.float64))
    # the fade starts at old and ends at new at a seat edge
    assert abs(out[500, 0] - old[500, 0]) < abs(new[500, 0] - old[500, 0]) * 0.1 + 40.0
    assert abs(out[519, 0] - new[519, 0]) < abs(new[519, 0] - old[519, 0]) * 0.1 + 40.0
    assert np.array_equal(out[600:660], new[600:660].astype(np.float64))


def test_pick_brir_on_a_grid_direction_has_zero_error():
    az = np.array([-10.0, 0.0, 10.0, 0.0, 30.0])
    el = np.zeros(5)
    dist = np.array([1.5, 1.5, 1.5, 3.0, 3.0])
    idx, err, d = cw.pick_brir(10.0, 1.5, (az, el, dist))
    assert idx == 2 and err == 0.0 and d == 1.5
    # tie between the two 0-degree directions goes to the nearer distance
    idx, err, d = cw.pick_brir(0.0, 2.9, (az, el, dist))
    assert idx == 3 and err == 0.0 and d == 3.0


def test_walk_scene_cuts_into_steps_and_keeps_seat_intervals():
    grid = (np.arange(-179.0, 180.0), np.zeros(359), np.full(359, 1.5))
    scene = {
        "name": "t",
        "sources": [
            {
                "id": "a",
                "class": 1,
                "track": "a",
                "az_deg": 0.0,
                "el_deg": 0.0,
                "dist_m": 1.5,
                "gain_db": 0.0,
                "intervals": [[1.0, 3.2], [20.0, 25.0]],
                "clip_offset_s": 0.0,
                "clip_offsets_s": [0.0, 5.0],
                "clip": {"fname": "x"},
            },
        ],
    }
    wp = {
        "frames": [[0.0, 0.0, 0.0]] * 100,
        "beats": {"enter": [0, 29], "coffee": [50, 59], "leave": [70, 99]},
    }
    new, rec = cw.walk_scene(scene, wp, grid)
    ids = {s["id"]: s for s in new["sources"]}
    assert ids["a"]["intervals"] == [[20.0, 25.0]] and ids["a"]["clip_offsets_s"] == [5.0]
    steps = sorted((r["t0"], r["t1"]) for r in rec)
    assert steps == [(1.0, 2.0), (2.0, 3.0)]
    assert ids["a@2"]["intervals"] == [[2.975, 3.2]] and ids["a@2"]["clip_offset_s"] == 1.975
    assert ids["a@0"]["intervals"] == [[1.0, 2.025]] and ids["a@1"]["intervals"] == [[1.975, 3.025]]
    assert all(r["err"] == 0.0 for r in rec)
    assert abs(sum(r["t1"] - r["t0"] for r in rec) - 2.0) < 1e-9
