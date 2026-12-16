"""Cafe clip, walking parts re-made for the listener's place and heading along the walk.

The site clip (``coffee_shop_v6_words``) puts every source relative to the seat. While the visitor
walks (enter, coffee, leave) the listener is somewhere else and faces another way, so each source is
re-placed per 1 s step: the world point of the source (fixed in the cafe), seen from the listener's
pose at the middle of the step, then snapped to the closest measured room direction (any distance),
with a 1/r level correction for the distance difference.

Conventions (web/cafe/geo.js): a seat-relative source at (az, dist) sits at world
x = -dist * sin(az), z = -dist * cos(az) (marks frame: seat at the origin, facing -Z, x to the right);
az is + to the left. A listener pose (x, z, heading) has heading = turned left from -Z, so a source
straight ahead of the seat seen from a listener turned +90 appears at -90.
"""

from __future__ import annotations

import copy
import math
from itertools import pairwise

import numpy as np

from secondear.scene.coffee_shop_v3 import FADE_S

FPS = 10  # walk_path.json frames per second
GAIN_CLAMP_DB = 12.0  # the 1/r level correction stays inside +-this
TIE_DEG = 1.0  # grid directions within this much of the best angle error count as tied


def wrap_deg(a):
    return (np.asarray(a, dtype=np.float64) + 180.0) % 360.0 - 180.0


def world_point(src: dict) -> tuple[float, float]:
    """World (x, z) of a source given seat-relative az_deg / dist_m."""
    a = math.radians(float(src["az_deg"]))
    d = float(src["dist_m"])
    return -d * math.sin(a), -d * math.cos(a)


def relative(pose, point) -> tuple[float, float]:
    """(az_true, dist_true) of a world point seen from a pose (x, z, heading_deg)."""
    x, z, heading = pose
    dx, dz = point[0] - x, point[1] - z
    az = math.degrees(math.atan2(-dx, -dz)) - heading
    return float(wrap_deg(az)), math.hypot(dx, dz)


def pick_brir(az_true: float, dist_true: float, grid) -> tuple[int, float, float]:
    """(index, az error deg, grid distance m): smallest angle error over all distances.

    Directions within ``TIE_DEG`` of the best error are tied; the tie goes to the one whose
    distance is closest to ``dist_true``. ``grid`` is (az, el, dist) arrays as ``load_brir_dirs``.
    """
    az, _, dist = grid
    err = np.abs(wrap_deg(az - az_true))
    best = float(err.min())
    cand = np.flatnonzero(err <= best + TIE_DEG)
    idx = int(cand[np.argmin(np.abs(dist[cand] - dist_true) + 1e-6 * err[cand])])
    return idx, float(err[idx]), float(dist[idx])


def level_db(dist_grid: float, dist_true: float) -> float:
    """1/r correction of a BRIR measured at ``dist_grid`` for a source at ``dist_true``."""
    g = 20.0 * math.log10(dist_grid / max(dist_true, 1e-3))
    return float(np.clip(g, -GAIN_CLAMP_DB, GAIN_CLAMP_DB))


def beats_s(walk_path: dict, names=("enter", "coffee", "leave")) -> dict[str, tuple[float, float]]:
    """Walking beats in clip seconds from the frame table of walk_path.json."""
    return {
        n: (walk_path["beats"][n][0] / FPS, (walk_path["beats"][n][1] + 1) / FPS) for n in names
    }


def pose_at(walk_path: dict, t: float):
    frames = walk_path["frames"]
    i = int(np.clip(round(t * FPS), 0, len(frames) - 1))
    return tuple(frames[i])


def _frames(on: float, off: float) -> range:
    first = math.floor(on * FPS + 1e-9)
    last = math.ceil(off * FPS - 1e-9)
    return range(first, max(last, first + 1))


def _cuts(
    on: float, off: float, beats: dict, step_s: float
) -> list[tuple[float, float, str | None, str | None]]:
    """Pieces (a, b, beat, kind) covering [on, off]: seat pieces (beat None) and walking steps."""
    cuts = {round(on, 6), round(off, 6)}
    for b0, b1 in beats.values():
        for t in (b0, b1):
            if on < t < off:
                cuts.add(round(t, 6))
        k = 1
        while b0 + k * step_s < b1 - 1e-9:
            t = round(b0 + k * step_s, 6)
            if on < t < off:
                cuts.add(t)
            k += 1
    pts = sorted(cuts)
    out = []
    for a, b in pairwise(pts):
        mid = (a + b) / 2
        beat = next((n for n, (b0, b1) in beats.items() if b0 <= mid < b1), None)
        out.append((a, b, beat))
    return out


def walk_scene(scene: dict, walk_path: dict, grid, step_s: float = 1.0):
    """(new scene, records): every source piece inside a walking beat is re-placed per step.

    Pieces outside the walking beats keep the source as is (same BRIR, gain, offsets). A piece
    cut from a longer interval carries ``walk.parent`` (id, interval, offset) so the caller can
    keep its loudness equal to the parent's. ``records`` has one dict per walking step: id, parent,
    beat, t0, t1, az_true, az_used, err, dist_true, dist_grid, idx, gain_corr_db, and per 0.1 s
    frame ``frames`` = [(frame, az_true, dist_true)].
    """
    beats = beats_s(walk_path)
    new = copy.deepcopy(scene)
    out_sources: list[dict] = []
    records: list[dict] = []
    for src in scene["sources"]:
        kept_iv, kept_off = [], []
        offsets = src.get("clip_offsets_s")
        point = world_point(src)
        n_piece = 0
        for i, (on, off) in enumerate(src["intervals"]):
            off0 = float(offsets[i] if offsets else src["clip_offset_s"])
            pieces = _cuts(float(on), float(off), beats, step_s)
            if all(p[2] is None for p in pieces) and len(pieces) == 1:
                kept_iv.append([on, off])
                kept_off.append(off0)
                continue
            for j, (a, b, beat) in enumerate(pieces):
                e = copy.deepcopy(src)
                e.pop("clip_offsets_s", None)
                e["id"] = f"{src['id']}@{n_piece}"
                n_piece += 1
                # neighbours overlap by FADE_S centred on the cut, so the loader's fade-out and
                # fade-in cross-fade instead of leaving a gap; truth (frames, records) stays [a, b]
                ra = round(a - FADE_S / 2, 6) if j > 0 else a
                rb = round(b + FADE_S / 2, 6) if j < len(pieces) - 1 else b
                e["intervals"] = [[ra, rb]]
                e["clip_offset_s"] = round(off0 + (ra - on), 6)
                e["walk"] = {"parent": src["id"], "interval": [on, off], "offset_s": off0,
                             "beat": beat, "truth": [a, b]}  # fmt: skip
                if beat is not None:
                    pose = pose_at(walk_path, (a + b) / 2)
                    az_t, d_t = relative(pose, point)
                    idx, err, d_g = pick_brir(az_t, d_t, grid)
                    corr = level_db(d_g, d_t)
                    e["brir_idx"] = idx
                    e["az_deg"] = float(grid[0][idx])
                    e["el_deg"] = float(grid[1][idx])
                    e["dist_m"] = float(d_g)
                    e["gain_db"] = float(src["gain_db"]) + corr
                    fr = []
                    for f in _frames(a, b):
                        az_f, d_f = relative(
                            tuple(walk_path["frames"][min(f, len(walk_path["frames"]) - 1)]), point
                        )
                        fr.append((f, az_f, d_f))
                    e["walk"].update({"az_true": az_t, "az_used": e["az_deg"], "err": err})
                    records.append({
                        "id": e["id"], "parent": src["id"], "beat": beat, "t0": a, "t1": b,
                        "az_true": az_t, "az_used": e["az_deg"], "err": err, "dist_true": d_t,
                        "dist_grid": d_g, "idx": idx, "gain_corr_db": corr,
                        "cls": src["class"], "track": src["track"], "el": src["el_deg"],
                        "frames": fr,
                    })  # fmt: skip
                out_sources.append(e)
        if kept_iv:
            k = copy.deepcopy(src)
            k["intervals"] = kept_iv
            if offsets:
                k["clip_offsets_s"] = kept_off
            out_sources.append(k)
    out_sources.sort(key=lambda s: s["intervals"][0][0])
    new["sources"] = out_sources
    new["name"] = scene["name"]
    return new, records


def error_stats(records: list[dict], thresh_deg: float = 10.0) -> dict:
    """Share of sound-moments (source x 0.1 s frame) placed > thresh from the true direction."""
    errs, dists = [], []
    for r in records:
        for _, az_f, d_f in r["frames"]:
            errs.append(abs(float(wrap_deg(r["az_used"] - az_f))))
            dists.append(d_f)
    if not errs:
        return {"moments": 0, "share_over": None, "median_deg": None, "p90_deg": None}
    e = np.asarray(errs)
    g = [r["dist_grid"] for r in records]
    return {
        "moments": len(e),
        "share_over": float(np.mean(e > thresh_deg)),
        "median_deg": float(np.median(e)),
        "p90_deg": float(np.percentile(e, 90)),
        "grid_dist_range_m": [float(min(g)), float(max(g))],
        "true_dist_range_m": [float(min(dists)), float(max(dists))],
    }


def splice(old: np.ndarray, new: np.ndarray, spans: list[tuple[int, int]], xf: int) -> np.ndarray:
    """``old`` with ``new`` inside the sample ``spans`` (end exclusive); arrays [n, ch].

    Outside the spans the output is ``old`` itself (same samples). At each span edge that touches
    seat audio a ``xf``-sample equal-power cross-fade sits entirely inside the span.
    """
    out = np.array(old, dtype=np.float64)
    old = out.copy()
    new = np.asarray(new, dtype=np.float64)
    n = len(old)
    t = (np.arange(xf) + 0.5) / xf
    w_new = np.sin(0.5 * np.pi * t)[:, None]
    w_old = np.cos(0.5 * np.pi * t)[:, None]
    for a, b in spans:
        a, b = max(a, 0), min(b, n)
        out[a:b] = new[a:b]
        if a > 0:  # seat audio before: old -> new over the first xf samples of the span
            out[a : a + xf] = old[a : a + xf] * w_old + new[a : a + xf] * w_new
        if b < n:  # seat audio after: new -> old over the last xf samples of the span
            out[b - xf : b] = new[b - xf : b] * w_old + old[b - xf : b] * w_new
    return out
