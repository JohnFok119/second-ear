"""Practice cafe generator: determinism, grid snapping, timing, voices, decode_score."""

import importlib.util
import json
from pathlib import Path

import numpy as np
import pytest

from secondear.core import Event, Grid, heatmap_to_events
from secondear.eval.agnostic import count_clip
from secondear.scene.generate import load_brir_dirs
from secondear.scene.practice_cafe import differs_from_base, make_variant

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "web" / "scenes" / "coffee_shop_v6_words.json"
BRIR = ROOT / "data" / "brir" / "prepared"
MANS = {s: ROOT / "data" / "speech_v6" / s / "manifest.json" for s in ("words", "babble")}

pytestmark = pytest.mark.skipif(
    not (
        BASE.is_file()
        and (BRIR / "auditorium3.npz").is_file()
        and all(p.is_file() for p in MANS.values())
    ),
    reason="needs the base scene, prepared BRIRs and the speech manifests",
)


@pytest.fixture(scope="module")
def ctx():
    base = json.loads(BASE.read_text(encoding="utf-8"))
    mans = {s: json.loads(p.read_text(encoding="utf-8")) for s, p in MANS.items()}
    grid = load_brir_dirs(base["room"]["name"], str(BRIR))
    return base, mans, grid


def _make(ctx, seed):
    base, mans, (az, el, dist) = ctx
    return make_variant(base, seed, az, el, dist, mans)


def test_deterministic_in_seed(ctx):
    assert _make(ctx, 3) == _make(ctx, 3)
    assert _make(ctx, 3) != _make(ctx, 4)


def test_sources_sit_on_the_grid(ctx):
    _, _, (az, el, dist) = ctx
    g = np.stack(
        [np.cos(np.deg2rad(el)) * np.cos(np.deg2rad(az)),
         np.cos(np.deg2rad(el)) * np.sin(np.deg2rad(az)), np.sin(np.deg2rad(el))], 1)  # fmt: skip
    for seed in (1, 2, 3):
        for s in _make(ctx, seed)["sources"]:
            a, e = np.deg2rad(s["az_deg"]), np.deg2rad(s["el_deg"])
            t = np.array([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)])
            sel = np.isclose(dist, s["dist_m"], atol=0.01)
            ang = np.degrees(np.arccos(np.clip(g[sel] @ t, -1, 1))).min()
            assert ang <= 5.0
            assert abs(az[s["brir_idx"]] - s["az_deg"]) < 0.02


def test_intervals_inside_clip_and_voices_distinct(ctx):
    for seed in range(1, 21):
        sc = _make(ctx, seed)
        dur = sc["duration_s"]
        for s in sc["sources"]:
            assert all(0.2 <= a < b <= dur - 0.2 for a, b in s["intervals"])
        tids = [s["clip"]["path"].split("/")[-1] for s in sc["sources"] if s["kind"] == "voice"]
        assert len(tids) == 3 and len(set(tids)) == 3
        assert sc["name"] == f"practice_cafe_{seed:02d}"
        assert sc["bed"]["seed"] == 1000 + seed


def test_differs_from_base(ctx):
    base = ctx[0]
    assert all(differs_from_base(_make(ctx, s), base) for s in range(1, 21))
    assert not differs_from_base(base, base)


def test_decode_score_matches_decode_then_count():
    spec = importlib.util.spec_from_file_location(
        "score_practice_cafes", ROOT / "scripts" / "score_practice_cafes.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    grid = Grid.default(5.0)
    rng = np.random.default_rng(0)
    hm = (rng.random((6, 1, len(grid.el_deg), len(grid.az_deg))) * 0.6).astype(np.float32)
    hm[2, 0, 18, 10] = 0.95
    hm[3, 0, 20, 40] = 0.9
    truth = [Event(2, 0, float(grid.az_deg[10]), float(grid.el_deg[18]), 1.0, 1.0),
             Event(4, 0, 10.0, 0.0, 1.0, 1.0)]  # fmt: skip
    got = mod.decode_score(hm, grid, truth, 6, threshold=0.5, max_events_per_frame=3)
    want = count_clip(
        heatmap_to_events(hm, grid, 0.5, max_events_per_frame=3, single_cls=0), truth, 6
    )
    assert got == want
    assert got.n_pred > 0 and got.n_tp20 >= 1
