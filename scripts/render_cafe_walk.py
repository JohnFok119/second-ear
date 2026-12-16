"""Re-render the cafe clip's walking parts for the walking listener and splice them into the clip.

Reads web/scenes/coffee_shop_v6_words.json + web/scenes/walk_path.json, writes only under
data/samples_v6_words_walk/ and results/next-run/cafe_walk.{md,json}. The seat parts of the new wav
are the old wav's samples, untouched.
"""

from __future__ import annotations

import csv
import json
import shutil
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from secondear.scene import cafe_walk as cw
from secondear.scene.coffee_shop_v2 import ROOM
from secondear.scene.coffee_shop_v3 import _loader, render_coffee_shop_v3
from secondear.scene.generate import load_brir_dirs

DATA = ROOT / "data"
SCENE = ROOT / "web" / "scenes" / "coffee_shop_v6_words.json"
WALK = ROOT / "web" / "scenes" / "walk_path.json"
OLD_DIR = DATA / "samples_v6_words"
OUT_DIR = DATA / "samples_v6_words_walk"
XFADE_S = 0.030
MARGIN_S = 1.0  # level fit ignores this much of the seat audio next to a walking beat


def _row(s: dict, on: float, off: float, offset: float) -> dict:
    row = {"fname": s["clip"]["fname"], "class_idx": s["class"], "duration_s": off - on,
           "offset_s": offset}  # fmt: skip
    if "path" in s["clip"]:
        row["path"] = s["clip"]["path"]
    return row


def _rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x**2))) if len(x) else 0.0


def match_piece_levels(scene: dict, fs: int) -> None:
    """The renderer sets each interval's RMS to gain_db, so a cut piece would come out as loud as
    the whole interval. Add the dB that makes the piece as loud as it is inside its parent."""
    root = DATA / "fsd50k"
    for s in scene["sources"]:
        w = s.get("walk")
        if not w:
            continue
        on, off = s["intervals"][0]
        pon, poff = w["interval"]
        r_piece = _rms(_loader(_row(s, on, off, s["clip_offset_s"]), fs, root))
        r_whole = _rms(_loader(_row(s, pon, poff, w["offset_s"]), fs, root))
        comp = 20 * np.log10(r_piece / r_whole) if r_piece > 1e-9 and r_whole > 1e-9 else 0.0
        s["gain_db"] = float(s["gain_db"] + comp)
        w["level_comp_db"] = float(comp)


def boundaries(records: list[dict], scene: dict) -> list[float]:
    """Step boundaries inside walking beats between two pieces of one voice or grinder interval."""
    kind = {x["id"]: x["kind"] for x in scene["sources"]}
    by = {}
    for r in records:
        by.setdefault(r["parent"], []).append(r)
    out = []
    for pid, rs in by.items():
        if kind[pid] not in ("voice", "machine"):
            continue
        rs.sort(key=lambda r: r["t0"])
        out += [a["t1"] for a, b in pairwise(rs) if abs(a["t1"] - b["t0"]) < 1e-9]
    return sorted(out)


def dips(x: np.ndarray, fs: int, times: list[float]) -> dict:
    """10 ms RMS at each boundary vs the RMS of the +-150 ms around it, in dB (negative = dip)."""
    m = x.astype(np.float64).mean(axis=1)
    h, w = round(0.005 * fs), round(0.15 * fs)
    d = []
    for t in times:
        c = round(t * fs)
        a = np.sqrt(np.mean(m[c - h : c + h] ** 2))
        b = np.sqrt(np.mean(m[c - w : c + w] ** 2))
        d.append(20 * np.log10(max(a, 1e-9) / max(b, 1e-9)))
    return {"n": len(d), "median_db": float(np.median(d)), "worst_db": float(np.min(d))}


def source_indices(scene: dict) -> dict[str, int]:
    """track -> source_idx within its class, as coffee_shop_v3._plan numbers them."""
    seen: dict[int, list[str]] = {}
    for s in scene["sources"]:
        t = seen.setdefault(s["class"], [])
        if s["track"] not in t:
            t.append(s["track"])
    return {tr: i for lst in seen.values() for i, tr in enumerate(lst)}


def main() -> None:
    scene = json.loads(SCENE.read_text("utf-8"))
    walk = json.loads(WALK.read_text("utf-8"))
    fs = int(scene["fs"])
    grid = load_brir_dirs(ROOM, str(DATA / "brir" / "prepared"))
    beats = cw.beats_s(walk)

    new_scene, records = cw.walk_scene(scene, walk, grid)
    match_piece_levels(new_scene, fs)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "coffee_shop_v6_words_walk_scene.json").write_text(
        json.dumps(new_scene, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"walked scene: {len(new_scene['sources'])} sources, {len(records)} steps; rendering ...")
    paths, _stats = render_coffee_shop_v3(new_scene, DATA, OUT_DIR)
    raw_wav = OUT_DIR / "coffee_shop_v6_words_walking_render.wav"
    shutil.move(paths["wav"], raw_wav)
    paths["mp3"].unlink()
    paths["labels"].unlink()

    old, fs_old = sf.read(str(OLD_DIR / "coffee_shop_v6_words.wav"), dtype="int16")
    new, fs_new = sf.read(str(raw_wav), dtype="int16")
    assert fs_old == fs_new == fs and old.shape == new.shape, (old.shape, new.shape)
    n = len(old)
    spans = [(round(a * fs), round(b * fs)) for a, b in beats.values()]
    walking = np.zeros(n, bool)
    for a, b in spans:
        walking[a:b] = True
    near = np.zeros(n, bool)
    m = round(MARGIN_S * fs)
    for a, b in spans:
        near[max(a - m, 0) : b + m] = True
    fit = ~near
    o64, n64 = old.astype(np.float64), new.astype(np.float64)
    k = float(np.sum(o64[fit] * n64[fit]) / np.sum(n64[fit] ** 2))
    corr = float(np.corrcoef(o64[fit].ravel(), n64[fit].ravel())[0, 1])
    print(f"level fit on seat audio: old = {k:.4f} * new (corr {corr:.4f})")

    mixed = cw.splice(old, n64 * k, spans, round(XFADE_S * fs))
    peak = float(np.abs(mixed).max())
    out = np.clip(np.rint(mixed), -32768, 32767).astype(np.int16)
    wav = OUT_DIR / "coffee_shop_v6_words.wav"
    sf.write(str(wav), out, fs, subtype="PCM_16")
    sf.write(str(OUT_DIR / "coffee_shop_v6_words.mp3"), out.astype(np.float32) / 32768.0, fs,
             format="MP3")  # fmt: skip
    back, _ = sf.read(str(wav), dtype="int16")
    same = np.array_equal(back[~walking], old[~walking])
    print(
        f"seat samples old vs new: {'identical' if same else 'DIFFERENT'} "
        f"({int((~walking).sum())} samples per channel, peak before int16 {peak:.0f})"
    )
    if not same:
        raise SystemExit(1)

    # labels: old rows outside the walking frames, geometric truth inside
    with open(OLD_DIR / "coffee_shop_v6_words_labels.csv", newline="", encoding="utf-8") as f:
        old_rows = [list(map(int, r)) for r in csv.reader(f)]
    in_walk = lambda fr: any(round(a * 10) <= fr < round(b * 10) for a, b in beats.values())
    rows = [r for r in old_rows if not in_walk(r[0])]
    sidx = source_indices(scene)
    for r in records:
        for fr, az_f, d_f in r["frames"]:
            if in_walk(fr):
                rows.append([fr, r["cls"], sidx[r["track"]], round(az_f), round(r["el"]),
                             round(d_f * 100)])  # fmt: skip
    rows.sort(key=lambda r: (r[0], r[1], r[2]))
    with open(OUT_DIR / "coffee_shop_v6_words_labels.csv", "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(rows)

    # honesty numbers
    bt = boundaries(records, scene)
    before_wav = OUT_DIR / "coffee_shop_v6_words_before_overlap.wav"
    dip = {"after": dips(out, fs, bt)}
    if before_wav.is_file():
        dip["before"] = dips(sf.read(str(before_wav), dtype="int16")[0], fs, bt)
    print("level dips at step boundaries (voice, grinder):", dip)
    per = {}
    for name in beats:
        per[name] = cw.error_stats([r for r in records if r["beat"] == name])
    overall = cw.error_stats(records)
    result = {
        "scene": "coffee_shop_v6_words", "threshold_deg": 10.0, "step_s": 1.0,
        "beats_s": {k_: list(v) for k_, v in beats.items()},
        "level_fit_k": k, "level_fit_corr": corr, "crossfade_s": XFADE_S,
        "overall": overall, "per_beat": per, "boundary_dips_db": dip,
        "steps": [{kk: vv for kk, vv in r.items() if kk != "frames"} for r in records],
    }  # fmt: skip
    res = ROOT / "results" / "next-run"
    res.mkdir(parents=True, exist_ok=True)
    (res / "cafe_walk.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")

    def line(name, s):
        if not s["moments"]:
            return f"| {name} | 0 | | | | |"
        g, t = s["grid_dist_range_m"], s["true_dist_range_m"]
        return (
            f"| {name} | {s['moments']} | {100 * s['share_over']:.1f}% | {s['median_deg']:.1f} | "
            f"{s['p90_deg']:.1f} | {g[0]:.2f} to {g[1]:.2f} (true {t[0]:.2f} to {t[1]:.2f}) |"
        )

    md = [
        "# Cafe clip, walking parts placed for the walking listener",
        "",
        (
            "Walking beats (enter, coffee, leave) re-rendered per 1 s step: world point of each "
            "source seen from the listener pose at mid-step, nearest measured direction (any "
            "distance, ties to the closer distance), 1/r level correction clamped to +-12 dB. "
            "Seat parts are the old wav's samples."
        ),
        "",
        (
            "Honesty: sound-moment = active source x 0.1 s frame; error = |direction used - true "
            "direction from the pose of that frame|."
        ),
        "",
        "| beat | moments | over 10 deg | median deg | p90 deg | distance of the room responses used, m |",
        "|---|---|---|---|---|---|",
        *[line(nm, s) for nm, s in per.items()],
        line("overall", overall),
        "",
        (
            f"Level fit of the new render to the old on seat audio: x{k:.4f} "
            f"(correlation {corr:.4f}). Cross-fade {XFADE_S * 1000:.0f} ms inside the walking "
            "side of each seat edge."
        ),
        "",
        (
            f"Level dip at {dip['after']['n']} voice/grinder step boundaries (10 ms RMS vs "
            "the mean of +-150 ms), dB: "
            + ", ".join(
                f"{k_} median {v['median_db']:.1f}, worst {v['worst_db']:.1f}"
                for k_, v in dip.items()
            )
            + ". Neighbouring pieces overlap by the 50 ms loader fade centred on each cut."
        ),
        "",
        "Worst steps (error between the step's mid pose and the grid):",
        "",
        "| step | beat | t0 | az true | az used | err deg | dist true | dist used |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in sorted(records, key=lambda r: -r["err"])[:8]:
        md.append(f"| {r['id']} | {r['beat']} | {r['t0']:.1f} | {r['az_true']:.1f} | "
                  f"{r['az_used']:.1f} | {r['err']:.1f} | {r['dist_true']:.2f} | "
                  f"{r['dist_grid']:.2f} |")  # fmt: skip
    (res / "cafe_walk.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md[6:13]))


if __name__ == "__main__":
    main()
