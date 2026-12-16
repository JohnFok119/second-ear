"""Run both where-only models on the street clip, score them, write results and street.json.

Audio: only web/clips/street.mp3 exists (no wav is kept), so it is decoded with soundfile.
Run: uv run python scripts/export_street_models.py
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import replace
from pathlib import Path

import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))

from export_cafe_v3 import (
    FPS,
    HIT_DEG,
    MAX_BYTES,
    MODELS,
    guesses_per_frame,
    load_decode_cafe,
    load_localizer,
    to_model_rate,
)

from secondear.core import Event, heatmap_to_events
from secondear.eval.agnostic import count_clip, summarize
from secondear.models.baseline import FS as MODEL_FS

ROOT = Path(__file__).resolve().parents[1]
STREET = ROOT / "web" / "clips" / "street.json"
PARTS = {"whole": (0, 300), "walk": (0, 100), "standing": (100, 300)}


def truth_events(sources: list[dict]) -> list[Event]:
    """One Event (cls 0) per active source per track frame."""
    return [
        Event(int(f), 0, float(az), float(el), float(d), 1.0)
        for s in sources
        for f, az, el, d in s["track"]
    ]


def truth_frames(sources: list[dict], n_frames: int) -> list[list[list]]:
    """Per frame, [az, el, source_id] of sources active then (café layout)."""
    out: list[list[list]] = [[] for _ in range(n_frames)]
    for s in sources:
        for f, az, el, _d in s["track"]:
            if 0 <= f < n_frames:
                out[int(f)].append([round(float(az), 1), round(float(el), 1), s["id"]])
    return out


def score(events: list[Event], truth: list[Event], lo: int, hi: int) -> dict:
    """Metrics on frames [lo, hi), frames shifted to start at 0."""
    ev = [replace(e, frame=e.frame - lo) for e in events if lo <= e.frame < hi]
    tr = [replace(e, frame=e.frame - lo) for e in truth if lo <= e.frame < hi]
    m = summarize(count_clip(ev, tr, hi - lo))
    out = {k: (None if v is None else float(v)) for k, v in m.items()}
    out["guesses_per_real"] = (len(ev) / len(tr)) if tr else None
    return out


def f3(v) -> str:
    return "n/a" if v is None else f"{v:.3f}"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--ckpt-root", default="checkpoints")
    ap.add_argument("--results", default="results")
    ap.add_argument("--device", default="cpu")
    a = ap.parse_args()
    ckpt_root, results = Path(a.ckpt_root), Path(a.results)

    clip = json.loads(STREET.read_text(encoding="utf-8"))
    n_frames = round(clip["duration_s"] * FPS)
    audio, fs = sf.read(ROOT / "web" / "clips" / "street.mp3", dtype="float32", always_2d=True)
    audio = to_model_rate(audio.T, fs)
    truth = truth_events(clip["sources"])

    cafe = json.loads((ROOT / "web/clips/cafe_v6_words.json").read_text(encoding="utf-8"))
    res: dict = {"hit_deg": HIT_DEG, "models": {}, "cafe_v6_words": {}}
    block: dict = {}
    for key in MODELS:
        loc, thr, exp = load_localizer(key, ckpt_root, results, a.device)
        pred = loc.predict(audio, MODEL_FS)
        today = pred.events
        decode = load_decode_cafe(results, exp)
        cafe_ev = today
        if decode is not None and pred.heatmap is not None:
            cafe_ev = heatmap_to_events(
                pred.heatmap, pred.grid, single_cls=0 if loc.agnostic else None, **decode
            )
        res["models"][key] = {"model": exp, "today": {}, "cafe": {}}
        for setting, ev in (("today", today), ("cafe", cafe_ev)):
            for part, (lo, hi) in PARTS.items():
                res["models"][key][setting][part] = score(ev, truth, lo, hi)
        res["cafe_v6_words"][key] = cafe["models"][key]["metrics"]
        entry = {
            "model": exp,
            "threshold": decode["threshold"] if decode else thr,
            "metrics": {
                k: v
                for k, v in res["models"][key]["cafe"]["whole"].items()
                if k != "guesses_per_real"
            },
            "frames": guesses_per_frame(cafe_ev, n_frames),
        }
        if decode is not None:
            entry["decode"] = decode
        block[key] = entry

    out_dir = ROOT / "results" / "next-run"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "street.json").write_text(json.dumps(res, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# Street clip, both models",
        "",
        (
            "Truth: every source's own track (one real sound per active source per frame), "
            f"hit within {HIT_DEG} deg. Walk = frames 0-99, standing = frames 100-299. "
            "Audio decoded from web/clips/street.mp3 (no wav is kept)."
        ),
        "",
        "found = recall20, guesses right = precision20, fair score = F20.",
    ]
    for key, m in res["models"].items():
        for setting, label in (("today", "today's decoding"), ("cafe", "cafe decoding")):
            lines += [
                "",
                f"## {key} ({m['model']}), {label}",
                "",
                "| part | found | guesses right | fair score | guesses per real sound |",
                "|---|---|---|---|---|",
            ]
            for part in PARTS:
                x = m[setting][part]
                lines.append(
                    f"| {part} | {f3(x['recall20'])} | {f3(x['precision20'])} | {f3(x['F20'])} "
                    f"| {f3(x['guesses_per_real'])} |"
                )
    lines += ["", "## Cafe clip for comparison (cafe_v6_words, cafe decoding)", ""]
    for key, x in res["cafe_v6_words"].items():
        lines.append(
            f"- {key}: found {f3(x['recall20'])}, guesses right {f3(x['precision20'])}, "
            f"fair score {f3(x['F20'])}, guesses per real sound {f3(x['n_pred'] / x['n_truth'])}"
        )
    (out_dir / "street.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    clip["hit_deg"] = HIT_DEG
    clip["models"] = block
    clip["truth_frames"] = truth_frames(clip["sources"], n_frames)
    STREET.write_text(json.dumps(clip, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    size = STREET.stat().st_size
    if size >= MAX_BYTES:
        raise SystemExit(f"{STREET} is {size} bytes, over 2 MB")
    print((out_dir / "street.md").read_text(encoding="utf-8"))
    print(STREET, size, "bytes")


if __name__ == "__main__":
    main()
