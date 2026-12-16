"""Pick café decoding settings per model by pooled F20 on the practice cafés.

Run: uv run python scripts/pick_cafe_decode.py            (full sweep)
     uv run python scripts/pick_cafe_decode.py --dry --clips 1   (timing only, writes nothing)
Reads cached data/practice_cafes/cafe_NN/<key>_heatmap.npy. Writes
results/where_<model>/decode_cafe.json and results/next-run/decode_sweep.md.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import multiprocessing as mp
import time
from pathlib import Path

import numpy as np

from secondear.core import Event, Grid
from secondear.eval.agnostic import Counts, summarize

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "results"
MODELS = {"binaural": "where_binaural", "right": "where_right"}
TODAY = {
    "binaural": {"threshold": 0.3, "min_sep_deg": 10, "max_events_per_frame": 5, "persist": 0},
    "right": {"threshold": 0.2, "min_sep_deg": 10, "max_events_per_frame": 5, "persist": 0},
}
SPACE = {
    "threshold": [round(0.10 + 0.05 * i, 2) for i in range(15)],
    "min_sep_deg": [10, 20, 30, 45],
    "max_events_per_frame": [1, 2, 3, 5],
    "persist": [0, 1],
}
PICKED_ON = "results/next-run practice cafes 1-20, pooled F20"
FPS = 10

_DATA: dict = {}


def _spc():
    spec = importlib.util.spec_from_file_location(
        "score_practice_cafes", Path(__file__).resolve().parent / "score_practice_cafes.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def load_clips(n: int | None) -> list[dict]:
    """Cached heat maps (float32) + truth + n_frames for every practice cafe that has both."""
    from secondear.io.starss23 import read_metadata

    spc = _spc()
    clips = []
    for d in sorted(spc.OUT.glob("cafe_*")):
        if not all((d / f"{k}_heatmap.npy").is_file() for k in MODELS):
            continue
        scene = json.loads((d / "scene.json").read_text(encoding="utf-8"))
        truth = read_metadata(d / f"{scene['name']}_labels.csv")
        truth = [Event(e.frame, 0, e.az_deg, e.el_deg, e.dist_m, e.score) for e in truth]
        maps = {k: np.load(d / f"{k}_heatmap.npy").astype(np.float32) for k in MODELS}
        n_frames = max(
            round(scene["duration_s"] * FPS),
            max((e.frame for e in truth), default=-1) + 1,
            *(m.shape[0] for m in maps.values()),
        )
        clips.append({"name": d.name, "truth": truth, "n_frames": n_frames, "maps": maps})
        if n is not None and len(clips) >= n:
            break
    return clips


def _init(n):
    _DATA["clips"] = load_clips(n)
    _DATA["grid"] = Grid.default()
    _DATA["spc"] = _spc()


def _score_clip(job):
    key, cfg, i = job
    c = _DATA["clips"][i]
    return _DATA["spc"].decode_score(
        c["maps"][key], _DATA["grid"], c["truth"], c["n_frames"], **cfg
    )


def metrics(c: Counts) -> dict:
    m = {k: (None if v is None else float(v)) for k, v in summarize(c).items()}
    m["guesses_per_real_sound"] = c.n_pred / c.n_truth if c.n_truth else None
    return m


class Scorer:
    def __init__(self, n_clips: int | None, workers: int):
        _init(n_clips)
        self.n = len(_DATA["clips"])
        self.pool = None
        if workers > 1 and self.n > 1:
            self.pool = mp.Pool(min(workers, self.n), initializer=_init, initargs=(n_clips,))
        self.cache: dict = {}
        self.evals = 0
        self.secs = 0.0

    def counts(self, key: str, s: dict) -> Counts:
        ck = (key, tuple(sorted(s.items())))
        if ck not in self.cache:
            cfg = {k: s[k] for k in s}
            t0 = time.perf_counter()
            jobs = [(key, cfg, i) for i in range(self.n)]
            parts = self.pool.map(_score_clip, jobs) if self.pool else map(_score_clip, jobs)
            tot = Counts()
            for p in parts:
                tot.add(p)
            self.secs += time.perf_counter() - t0
            self.evals += 1
            self.cache[ck] = tot
        return self.cache[ck]


def search(sc: Scorer, key: str, dry: bool):
    cur = dict(TODAY[key])
    rows = []
    space = SPACE
    if dry:
        space = {"threshold": [cur["threshold"], round(cur["threshold"] + 0.05, 2)]}
    for p in (1, 2):
        for param, values in space.items():
            best_v, best_f = cur[param], metrics(sc.counts(key, cur))["F20"]
            for v in values:
                m = metrics(sc.counts(key, {**cur, param: v}))
                rows.append((p, param, v, m))
                if m["F20"] > best_f:
                    best_v, best_f = v, m["F20"]
            cur[param] = best_v
        if dry:
            break
    return cur, rows


def write_md(path: Path, out: dict) -> None:
    lines = ["# Café decoding sweep", "", f"Picked on: {PICKED_ON}. A hit is within 20 degrees."]
    for key, o in out.items():
        lines += ["", f"## {MODELS[key]}", ""]
        lines += [
            "| Pass | Setting | Value | F20 | Found | Guesses right | Guesses per real sound |",
            "|---|---|---|---|---|---|---|",
        ]
        for p, param, v, m in o["rows"]:
            lines.append(
                f"| {p} | {param} | {v} | {m['F20']:.3f} | {m['recall20']:.1%} "
                f"| {m['precision20']:.1%} | {m['guesses_per_real_sound']:.2f} |"
            )
        for label, setting, m in (
            ("Before (today", o["today_s"], o["today"]),
            ("After (picked", o["chosen_s"], o["chosen"]),
        ):
            lines += [
                "",
                (
                    f"{label} {setting}): F20 {m['F20']:.3f}, found {m['recall20']:.1%}, "
                    f"right {m['precision20']:.1%}, "
                    f"guesses per real sound {m['guesses_per_real_sound']:.2f}."
                ),
            ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--clips", type=int, default=None, help="use only the first N clips")
    ap.add_argument("--dry", action="store_true", help="2 settings, pass 1 only, write nothing")
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()
    sc = Scorer(a.clips, a.workers)
    print(f"{sc.n} clips")
    out = {}
    for key in MODELS:
        chosen, rows = search(sc, key, a.dry)
        out[key] = {
            "rows": rows,
            "chosen_s": chosen,
            "today_s": TODAY[key],
            "chosen": metrics(sc.counts(key, chosen)),
            "today": metrics(sc.counts(key, TODAY[key])),
        }
        print(key, "today", TODAY[key], "->", chosen, f"F20 {out[key]['chosen']['F20']:.3f}")
    print(f"{sc.evals} configs, {sc.secs / max(sc.evals, 1) / max(sc.n, 1):.3f} s per config per clip "
          f"(wall, {sc.n} clips, workers={a.workers})")  # fmt: skip
    if a.dry:
        return
    for key, o in out.items():
        doc = {
            **o["chosen_s"],
            "picked_on": PICKED_ON,
            "practice": o["chosen"],
            "today": o["today"],
        }
        p = RES / MODELS[key] / "decode_cafe.json"
        p.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        print("wrote", p)
    write_md(RES / "next-run" / "decode_sweep.md", out)


if __name__ == "__main__":
    main()
