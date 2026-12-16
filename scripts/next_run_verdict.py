"""Score one trained two-ear checkpoint on the three tests of the row 7 verdict and tabulate it.

Run: uv run python scripts/next_run_verdict.py --exp where_binaural_r1 --from-drive --device cuda

Steps per experiment NAME (config configs/NAME.yaml, checkpoints/NAME/):
  1. --from-drive: copy best.pt, scaler.npz, history.jsonl from G:\\My Drive\\second-ear\\checkpoints\\NAME
     (read only on G:, sizes checked after the copy).
  2. threshold picked on in-ear val (scripts/pick_threshold.py, writes results/NAME/threshold_val.json).
  3. simulated test: class-agnostic F20 on data/binaural_v2/test at that threshold.
  4. real recordings: scripts/eval_locata.py on the 46 LOCATA eval scenes (whole F20, left/right F20,
     front/back half correct), tag "verdict" -> results/NAME_verdict_locata_eval/.
  5. practice cafes (unless --skip-practice): pooled F20 with today's decoding at the picked
     threshold, and with the cafe decoding settings (results/where_binaural/decode_cafe.json) except
     the threshold.
  6. BTE test (data/binaural_bte/test), only when it exists locally; it does not decide.
Then results/next-run/verdict_rows.json is merge-updated and results/next-run/verdict.md rewritten.

Keep rule (Johnny, 2026-12-15): sim F20 >= 0.541 AND real F20 > 0.099 AND front/back half > 0.604.
Values are compared at the 3 decimals the table shows.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))

DRIVE = Path(r"G:\My Drive\second-ear\checkpoints")
RES = ROOT / "results" / "next-run"
ROWS_JSON = RES / "verdict_rows.json"
VERDICT_MD = RES / "verdict.md"
CAFE_DECODE = ROOT / "results" / "where_binaural" / "decode_cafe.json"
FPS = 10
FILES = ("best.pt", "scaler.npz", "history.jsonl")

SIM_MIN = 0.541  # simulated test F20: must be at least today's
REAL_F20_TODAY = 0.099  # real recordings whole-direction F20: must be above
REAL_FB_TODAY = 0.604  # real recordings front-or-back half: must be above
ROW_ORDER = ("where_binaural", "where_binaural_r1", "where_binaural_r2")
ROW_NAMES = {
    "where_binaural": "R0 (today's two ears)",
    "where_binaural_r1": "R1 (fine-tuned on in-ear + BTE)",
    "where_binaural_r2": "R2 (from scratch on in-ear + BTE)",
}


# ---------------------------------------------------------------- pure helpers


def keep_rule(sim_f20, real_f20, real_fb) -> tuple[bool, list[str]]:
    """Apply the keep rule. Returns (keep, reasons); reasons are the failed (or missing) tests."""
    reasons = []
    checks = (
        ("simulated F20", sim_f20, SIM_MIN, True),
        ("real F20", real_f20, REAL_F20_TODAY, False),
        ("front/back half", real_fb, REAL_FB_TODAY, False),
    )
    for name, val, bar, inclusive in checks:
        if val is None:
            reasons.append(f"{name} missing")
            continue
        v = round(float(val), 3)
        ok = v >= bar if inclusive else v > bar
        if not ok:
            word = "at least" if inclusive else "above"
            reasons.append(f"{name} {v:.3f} is not {word} {bar:.3f}")
    return (not reasons, reasons)


def merge_rows(existing: dict | None, row: dict) -> dict:
    """Return `existing` with `row` stored under its exp name (replacing the same exp)."""
    out = dict(existing or {})
    out[row["exp"]] = row
    return out


def _f(v, d=3) -> str:
    return "n/a" if v is None else f"{v:.{d}f}"


def render_markdown(rows: dict) -> str:
    """verdict.md text from the rows dict (exp name -> row)."""
    ordered = [e for e in ROW_ORDER if e in rows] + sorted(e for e in rows if e not in ROW_ORDER)
    head = (
        "| Row | Threshold | Simulated test F20 | Real F20 | Real left/right F20 "
        "| Real front/back half | Practice F20 (today's decoding) | Practice F20 (cafe decoding) "
        "| Keep? |"
    )
    lines = [
        "# Next run: keep-or-drop verdict",
        "",
        (
            "Keep rule (Johnny, 2026-12-15): keep a new model only if its simulated F20 is at "
            f"least {SIM_MIN:.3f} AND its real-recording F20 (above {REAL_F20_TODAY:.3f}) and "
            f"front/back half (above {REAL_FB_TODAY:.3f}) are both above today's. "
            "No fine-tuning on the real recordings."
        ),
        "",
        head,
        "|" + "---|" * 9,
    ]
    notes = []
    for e in ordered:
        r = rows[e]
        keep, why = keep_rule(r.get("sim_f20"), r.get("real_f20"), r.get("real_fb_half"))
        name = ROW_NAMES.get(e, e)
        if e == "where_binaural":
            verdict = "baseline"
        else:
            verdict = "PASS" if keep else "FAIL"
            notes.append(f"- {name}: " + ("passes all three tests" if keep else "; ".join(why)))
        lines.append(
            f"| {name} | {_f(r.get('threshold'), 2)} | {_f(r.get('sim_f20'))} "
            f"| {_f(r.get('real_f20'))} | {_f(r.get('real_lr_f20'))} | {_f(r.get('real_fb_half'))} "
            f"| {_f(r.get('practice_today_f20'))} | {_f(r.get('practice_cafe_f20'))} | {verdict} |"
        )
    lines += ["", "## Keep rule per row", ""] + (notes or ["(no new model scored yet)"])
    lines += ["", "## BTE test (does not decide)", ""]
    for e in ordered:
        b = rows[e].get("bte_f20")
        text = f"F20 {b:.3f}" if b is not None else "not scored locally"
        lines.append(f"- {ROW_NAMES.get(e, e)}: {text}")
    lines += [
        "",
        (
            "Real recordings: the 46 LOCATA eval scenes. Practice cafes: 20 cafes, scores pooled. "
            "Cafe decoding uses the settings in results/where_binaural/decode_cafe.json with "
            "the row's own threshold."
        ),
        "",
    ]
    return "\n".join(lines)


# ---------------------------------------------------------------- steps


def copy_from_drive(exp: str) -> None:
    """Copy the three checkpoint files from G: (read only there) and check the sizes."""
    src, dst = DRIVE / exp, ROOT / "checkpoints" / exp
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(src / name, dst / name)
        a, b = (src / name).stat().st_size, (dst / name).stat().st_size
        if a != b:
            raise SystemExit(f"size mismatch for {name}: drive {a} vs local {b}")
        print(f"copied {name} ({b} bytes)")


def run(cmd: list[str]) -> None:
    print("$", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True, cwd=ROOT)


def make_localizer(exp: str, threshold: float, device: str):
    from secondear.models.heatmap import BinauralHeatmapLocalizer
    from secondear.train.baseline import load_scaler
    from secondear.train.heatmap import load_config

    cfg = load_config(ROOT / "configs" / f"{exp}.yaml")
    ckpt = ROOT / "checkpoints" / exp
    mean, scale = load_scaler(ckpt / "scaler.npz")
    return BinauralHeatmapLocalizer(
        cfg["ears"],
        ckpt / "best.pt",
        device,
        mean,
        scale,
        name=exp,
        agnostic=True,
        threshold=threshold,
        coarse_step_deg=cfg["coarse_step_deg"],
        fine_step_deg=cfg["fine_step_deg"],
        encoder=cfg["encoder"],
        conformer=cfg["conformer"],
    )


def score_binaural_split(loc, root: Path, split: str) -> dict:
    """Class-agnostic F20 over all scenes of root/split (what eval_heatmap reports as `overall`)."""
    from eval_heatmap import _binaural_stems, _load_binaural

    from secondear.eval.agnostic import Counts, count_clip, summarize
    from secondear.io.starss23 import read_metadata

    total = Counts()
    stems = _binaural_stems(root, split)
    for i, stem in enumerate(stems):
        audio, fs = _load_binaural(root, split, stem)
        truth = read_metadata(root / split / f"{stem}.csv")
        p = loc.predict(audio, fs)
        n_frames = max(p.n_frames, max((e.frame for e in truth), default=-1) + 1)
        total.add(count_clip(p.events, truth, n_frames))
        if (i + 1) % 50 == 0:
            print(f"[{split} {i + 1}/{len(stems)}]", flush=True)
    return {"F20": float(summarize(total)["F20"]), "n_scenes": len(stems)}


def score_practice(loc, threshold: float) -> dict:
    """Pooled practice-cafe F20 with today's decoding and with the cafe decoding (own threshold)."""
    import score_practice_cafes as spc
    import soundfile as sf
    from export_cafe_v3 import MODEL_FS, to_model_rate

    from secondear.core import Event
    from secondear.eval.agnostic import Counts
    from secondear.io.starss23 import read_metadata

    cafe = json.loads(CAFE_DECODE.read_text(encoding="utf-8"))
    cafe_kw = {
        "threshold": threshold,
        "min_sep_deg": cafe["min_sep_deg"],
        "max_events_per_frame": cafe["max_events_per_frame"],
        "persist": cafe["persist"],
    }
    today_kw = {"threshold": threshold, "max_events_per_frame": loc.max_events_per_frame}
    pooled_t, pooled_c = Counts(), Counts()
    for seed in range(1, 21):
        d = spc.cafe_dir(seed)
        scene = json.loads((d / "scene.json").read_text(encoding="utf-8"))
        truth = read_metadata(d / f"{scene['name']}_labels.csv")
        truth = [Event(e.frame, 0, e.az_deg, e.el_deg, e.dist_m, e.score) for e in truth]
        wav, fs = sf.read(d / f"{scene['name']}.wav", dtype="float32", always_2d=True)
        hm = loc.heatmap(to_model_rate(wav.T, fs), MODEL_FS)
        n_frames = max(
            round(scene["duration_s"] * FPS),
            max((e.frame for e in truth), default=-1) + 1,
            hm.shape[0],
        )
        hm = hm.astype(np.float16)  # same float16 cache as the baseline file
        pooled_t.add(spc.decode_score(hm, loc.grid, truth, n_frames, **today_kw))
        pooled_c.add(spc.decode_score(hm, loc.grid, truth, n_frames, **cafe_kw))
        print(f"practice cafe_{seed:02d}", flush=True)
    return {
        "practice_today_f20": spc._metrics(pooled_t)["F20"],
        "practice_cafe_f20": spc._metrics(pooled_c)["F20"],
        "cafe_decode": cafe_kw,
    }


def build_row(exp: str, device: str, skip_practice: bool) -> dict:
    py = sys.executable
    run(
        [py, "scripts/pick_threshold.py", "--config", f"configs/{exp}.yaml",
         "--root", "data/binaural_v2", "--split", "val", "--device", device]
    )  # fmt: skip
    tfile = ROOT / "results" / exp / "threshold_val.json"
    thr = float(json.loads(tfile.read_text(encoding="utf-8"))["chosen"])
    print("threshold", thr)
    loc = make_localizer(exp, thr, device)
    sim = score_binaural_split(loc, ROOT / "data" / "binaural_v2", "test")
    run(
        [py, "scripts/eval_locata.py", "--config", f"configs/{exp}.yaml", "--threshold", str(thr),
         "--splits", "eval", "--tag", "verdict", "--device", device]
    )  # fmt: skip
    mfile = ROOT / "results" / f"{exp}_verdict_locata_eval" / "metrics.json"
    m = json.loads(mfile.read_text(encoding="utf-8"))
    row = {
        "exp": exp,
        "threshold": thr,
        "sim_f20": sim["F20"],
        "sim_n_scenes": sim["n_scenes"],
        "real_f20": m["overall"]["F20"],
        "real_lr_f20": m["lateral"]["lat_F20"],
        "real_fb_half": m["anatomy"]["hemisphere_correct_frac"],
        "real_guesses_per_sound": m["guesses_per_real_sound"],
        "real_n_clips": m["n_clips"],
        "practice_today_f20": None,
        "practice_cafe_f20": None,
        "bte_f20": None,
    }
    if not skip_practice:
        row.update(score_practice(loc, thr))
    bte = ROOT / "data" / "binaural_bte"
    if (bte / "test").is_dir() and any((bte / "test").glob("*.wav")):
        row["bte_f20"] = score_binaural_split(loc, bte, "test")["F20"]
    return row


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--exp", required=True, help="experiment name, e.g. where_binaural_r1")
    ap.add_argument("--from-drive", action="store_true", help="copy the checkpoint from G: first")
    ap.add_argument("--device", default="cuda")
    ap.add_argument("--skip-practice", action="store_true")
    a = ap.parse_args()
    if a.from_drive:
        copy_from_drive(a.exp)
    row = build_row(a.exp, a.device, a.skip_practice)
    RES.mkdir(parents=True, exist_ok=True)
    existing = json.loads(ROWS_JSON.read_text(encoding="utf-8")) if ROWS_JSON.is_file() else {}
    rows = merge_rows(existing, row)
    ROWS_JSON.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    VERDICT_MD.write_text(render_markdown(rows), encoding="utf-8")
    print(json.dumps(row, indent=2))
    print("keep:", keep_rule(row["sim_f20"], row["real_f20"], row["real_fb_half"]))


if __name__ == "__main__":
    main()
