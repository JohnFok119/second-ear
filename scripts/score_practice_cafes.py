"""Make, render and score practice cafes with both where-only models.

Run: uv run python scripts/score_practice_cafes.py --n 20 --render --score
Writes data/practice_cafes/cafe_NN/ (scene, wav, labels, float16 heat maps) and
results/next-run/practice_baseline.json + .md.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import time
from pathlib import Path

import numpy as np

from secondear.core import Event, heatmap_to_events
from secondear.eval.agnostic import Counts, count_clip, summarize
from secondear.scene.generate import load_brir_dirs
from secondear.scene.practice_cafe import differs_from_base, make_variant

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "practice_cafes"
RES = ROOT / "results" / "next-run"
BASE_SCENE = ROOT / "web" / "scenes" / "coffee_shop_v6_words.json"
SITE_CLIP = ROOT / "web" / "clips" / "cafe_v6_words.json"
FPS = 10
MODEL_KEYS = ("binaural", "right")


def _export_mod():
    spec = importlib.util.spec_from_file_location(
        "export_cafe_v3", Path(__file__).resolve().parent / "export_cafe_v3.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def decode_score(heatmap, grid, truth_events, n_frames, **decode_kwargs) -> Counts:
    """Decode a cached heat map [frames, C, 37, 72] and count it against the truth.

    Same decoding as BinauralHeatmapLocalizer.predict (heatmap_to_events, agnostic so
    single_cls=0), then count_clip. decode_kwargs go to heatmap_to_events (threshold,
    min_sep_deg, max_events_per_frame, single_cls).
    """
    kw = {"single_cls": 0, **decode_kwargs}
    events = heatmap_to_events(np.asarray(heatmap, dtype=np.float32), grid, **kw)
    return count_clip(events, truth_events, n_frames)


def load_inputs():
    base = json.loads(BASE_SCENE.read_text(encoding="utf-8"))
    manifests = {
        s: json.loads((DATA / f"speech_v6/{s}/manifest.json").read_text(encoding="utf-8"))
        for s in ("words", "babble")
    }
    az, el, dist = load_brir_dirs(base["room"]["name"], str(DATA / "brir" / "prepared"))
    return base, manifests, (az, el, dist)


def cafe_dir(seed: int) -> Path:
    return OUT / f"cafe_{seed:02d}"


def render_all(seeds: list[int]) -> None:
    from secondear.scene.coffee_shop_v3 import render_coffee_shop_v3

    base, manifests, (az, el, dist) = load_inputs()
    for seed in seeds:
        d = cafe_dir(seed)
        scene = make_variant(base, seed, az, el, dist, manifests)
        assert differs_from_base(scene, base), f"seed {seed} too close to the base scene"
        d.mkdir(parents=True, exist_ok=True)
        (d / "scene.json").write_text(json.dumps(scene, indent=2) + "\n", encoding="utf-8")
        if (d / f"{scene['name']}.wav").is_file():
            print(f"cafe_{seed:02d}: wav exists, skipped")
            continue
        render_coffee_shop_v3(scene, DATA, d)
        print(f"cafe_{seed:02d}: rendered")


def _metrics(c: Counts) -> dict:
    m = summarize(c)
    m = {k: (None if v is None else float(v)) for k, v in m.items()}
    m["guesses_per_real_sound"] = c.n_pred / c.n_truth if c.n_truth else None
    return m


def score_all(seeds: list[int], device: str) -> None:
    import soundfile as sf

    from secondear.io.starss23 import read_metadata

    ex = _export_mod()
    locs = {
        k: ex.load_localizer(k, ROOT / "checkpoints", ROOT / "results", device) for k in MODEL_KEYS
    }
    pooled = {k: Counts() for k in MODEL_KEYS}
    per_clip = {k: {} for k in MODEL_KEYS}
    check = {k: 0 for k in MODEL_KEYS}  # n_pred difference, float16 cache vs float32 map
    for seed in seeds:
        d = cafe_dir(seed)
        scene = json.loads((d / "scene.json").read_text(encoding="utf-8"))
        audio = None
        truth = read_metadata(d / f"{scene['name']}_labels.csv")
        truth = [Event(e.frame, 0, e.az_deg, e.el_deg, e.dist_m, e.score) for e in truth]
        for key in MODEL_KEYS:
            loc, threshold, _exp = locs[key]
            npy = d / f"{key}_heatmap.npy"
            if npy.is_file():
                hm32 = None
            else:
                if audio is None:
                    wav, fs = sf.read(d / f"{scene['name']}.wav", dtype="float32", always_2d=True)
                    audio = ex.to_model_rate(wav.T, fs)
                hm32 = loc.heatmap(audio, ex.MODEL_FS)
                np.save(npy, hm32.astype(np.float16))
            hm = np.load(npy)
            n_frames = max(
                round(scene["duration_s"] * FPS), max((e.frame for e in truth), default=-1) + 1,
                hm.shape[0],
            )  # fmt: skip
            kw = {"threshold": threshold, "max_events_per_frame": loc.max_events_per_frame}
            c = decode_score(hm, loc.grid, truth, n_frames, **kw)
            if hm32 is not None:
                check[key] += decode_score(hm32, loc.grid, truth, n_frames, **kw).n_pred - c.n_pred
            pooled[key].add(c)
            m = _metrics(c)
            per_clip[key][f"cafe_{seed:02d}"] = {
                k: m[k] for k in ("F20", "recall20", "precision20", "guesses_per_real_sound")
            }
            print(f"cafe_{seed:02d} {key}: recall20={m['recall20']:.3f} "
                  f"precision20={m['precision20']:.3f} F20={m['F20']:.3f} "
                  f"guesses/real={m['guesses_per_real_sound']:.2f}")  # fmt: skip
    write_results(seeds, locs, pooled, per_clip, check)


def write_results(seeds, locs, pooled, per_clip, check) -> None:
    site = json.loads(SITE_CLIP.read_text(encoding="utf-8"))["models"]
    RES.mkdir(parents=True, exist_ok=True)
    out = {"n_clips": len(seeds), "seeds": seeds, "hit_deg": 20, "models": {}}
    for key in MODEL_KEYS:
        _loc, threshold, exp = locs[key]
        out["models"][key] = {
            "model": exp,
            "threshold": threshold,
            "pooled": _metrics(pooled[key]),
            "per_clip": per_clip[key],
            "n_pred_float32_minus_float16": check[key],
        }
    (RES / "practice_baseline.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    names = {"binaural": "Two ears (where_binaural)", "right": "One ear (where_right)"}
    intro = (
        f"{len(seeds)} practice cafes (seeds {seeds[0]} to {seeds[-1]}), scores pooled over all "
        "clips, a hit is within 20 degrees. Both models at today's threshold and decoding."
    )
    how = (
        "How the practice cafes differ from the site clip: same sounds and room, but every "
        "track is turned to a new direction and moved in time, and the three voices get other "
        "lines and a random style (words or babble); the site clip is not among them."
    )
    head = (
        "| Row | Found (recall20) | Guesses right (precision20) | Fair score (F20) "
        "| Guesses per real sound |"
    )
    lines = ["# Practice cafes: baseline", "", intro, "", how]
    for key in MODEL_KEYS:
        p = out["models"][key]["pooled"]
        s = site[key]["metrics"]
        row1 = (
            f"| Practice cafes, pooled ({p['n_truth']:.0f} real sounds) | {p['recall20']:.1%} "
            f"| {p['precision20']:.1%} | {p['F20']:.3f} | {p['guesses_per_real_sound']:.2f} |"
        )
        row2 = (
            f"| Site clip (reference) | {s['recall20']:.1%} | {s['precision20']:.1%} "
            f"| {s['F20']:.3f} | {s['n_pred'] / s['n_truth']:.2f} |"
        )
        lines += ["", f"## {names[key]}", "", head, "|---|---|---|---|---|", row1, row2]
    (RES / "practice_baseline.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("wrote", RES / "practice_baseline.json", "and .md")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--n", type=int, default=20)
    ap.add_argument("--seeds-from", type=int, default=1)
    ap.add_argument("--render", action="store_true")
    ap.add_argument("--score", action="store_true")
    ap.add_argument("--device", default="cpu")
    a = ap.parse_args()
    seeds = list(range(a.seeds_from, a.seeds_from + a.n))
    t0 = time.perf_counter()
    if a.render:
        render_all(seeds)
    if a.score:
        score_all(seeds, a.device)
    print(f"wall time {time.perf_counter() - t0:.1f} s")


if __name__ == "__main__":
    main()
