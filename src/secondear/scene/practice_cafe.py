"""Practice cafes: random variants of the site's cafe scene, for scoring both models.

Each variant keeps the base scene's sounds (same clips, gains, kinds) but turns every track
to a new direction (snapped to a measured BRIR direction), moves it in time, and gives each
voice slot another line set and another style (words or babble). Pure functions, no I/O.
"""

from __future__ import annotations

import copy

import numpy as np

SNAP_DEG = 5.0
EDGE_S = 0.2
TRIES = 50
VOICE_TIDS = ("talk_front", "talk_left", "talk_behind")
LAUGH_TIDS = ("laugh_behind", "laugh_right")
STYLES = ("words", "babble")
DROP_KEYS = ("utterances", "transcripts", "words", "looks", "beats")


def _unit(az, el) -> np.ndarray:
    a, e = np.deg2rad(az), np.deg2rad(el)
    return np.stack([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)], axis=-1)


def _snap(az, el, dist, grid_az, grid_el, grid_dist):
    """(index, angle error in deg) of the grid direction nearest (az, el) at ``dist`` metres.

    Tries the source's own distance first; if the error is over SNAP_DEG, the other measured
    distances, nearest first. Returns (None, err) when none is close enough.
    """
    uv = _unit(np.asarray(grid_az, float), np.asarray(grid_el, float))
    t = _unit(az, el)
    gd = np.asarray(grid_dist, float)
    best_err = 180.0
    for d in sorted(np.unique(np.round(gd, 2)), key=lambda x: abs(x - dist)):
        sel = np.flatnonzero(np.isclose(gd, d, atol=0.01))
        k = int(np.argmax(uv[sel] @ t))
        err = float(np.degrees(np.arccos(np.clip(uv[sel[k]] @ t, -1.0, 1.0))))
        best_err = min(best_err, err)
        if err <= SNAP_DEG:
            return int(sel[k]), err
    return None, best_err


def _group(sources: list[dict]) -> dict[str, list[dict]]:
    tracks: dict[str, list[dict]] = {}
    for s in sources:
        tracks.setdefault(s["track"], []).append(s)
    return tracks


def _shift_range(intervals, duration: float) -> tuple[float, float]:
    lo = EDGE_S - min(a for a, _ in intervals)
    hi = duration - EDGE_S - max(b for _, b in intervals)
    if hi < lo:
        raise ValueError("track does not fit inside the clip")
    return lo, hi


def make_variant(base, seed, grid_az, grid_el, grid_dist, manifests) -> dict:
    """One practice cafe scene (deterministic in ``seed``); see the module docstring."""
    rng = np.random.default_rng(seed)
    scene = copy.deepcopy(base)
    for k in DROP_KEYS:
        scene.pop(k, None)
    duration = float(scene["duration_s"])
    tracks = _group(scene["sources"])
    voice_slots = [t for t, ss in tracks.items() if ss[0]["kind"] == "voice"]
    laugh_slots = [t for t, ss in tracks.items() if ss[0]["kind"] == "laugh"]
    if len(voice_slots) > len(VOICE_TIDS) or len(laugh_slots) > len(LAUGH_TIDS):
        raise ValueError("more voice or laugh slots than line sets")
    pick = {}
    for slots, tids in ((voice_slots, VOICE_TIDS), (laugh_slots, LAUGH_TIDS)):
        order = rng.permutation(len(tids))
        for slot, o in zip(slots, order, strict=False):
            pick[slot] = (tids[int(o)], STYLES[int(rng.integers(len(STYLES)))])

    for tname, ss in tracks.items():
        # (a) one turn for the whole track, every source snapped, redrawn until all fit
        for _ in range(TRIES):
            theta = float(rng.uniform(0.0, 360.0))
            snaps = [
                _snap(s["az_deg"] + theta, s["el_deg"], s["dist_m"], grid_az, grid_el, grid_dist)
                for s in ss
            ]
            if all(i is not None for i, _ in snaps):
                break
        else:
            raise RuntimeError(f"{tname}: no turn found in {TRIES} tries")
        for s, (i, _) in zip(ss, snaps, strict=True):
            s["az_deg"] = round(float(grid_az[i]), 2)
            s["el_deg"] = round(float(grid_el[i]), 2)
            s["dist_m"] = round(float(grid_dist[i]), 2)
            s["brir_idx"] = int(i)
        # (b)/(c) time: voices and laughs take a manifest line set, the rest just move
        if tname in pick:
            tid, style = pick[tname]
            man = manifests[style]
            parts = man["lines"][tid] if tid in man["lines"] else man["laughs"][tid]
            lo, hi = _shift_range([(p["t0"], p["t1"]) for p in parts], duration)
            d = round(float(rng.uniform(lo, hi)), 3)
            s = ss[0]
            s["intervals"] = [[round(p["t0"] + d, 3), round(p["t1"] + d, 3)] for p in parts]
            s["clip_offsets_s"] = [float(p["t0"]) for p in parts]
            s["clip_offset_s"] = float(parts[0]["t0"])
            s["clip"]["path"] = f"speech_v6/{style}/{tid}.wav"
            s["clip"]["fname"] = f"{tid} ({style})"
            s["clip"].pop("look", None)
            s["label"] = "Laugh" if s["kind"] == "laugh" else "Talking"
            s["variant_of"] = tid
        else:
            ivs = [iv for s in ss for iv in s["intervals"]]
            lo, hi = _shift_range(ivs, duration)
            d = round(float(rng.uniform(lo, hi)), 3)
            for s in ss:
                s["intervals"] = [[round(a + d, 3), round(b + d, 3)] for a, b in s["intervals"]]
                if s["kind"] == "steps":
                    s["label"] = "Footsteps"
    scene["sources"].sort(key=lambda s: s["intervals"][0][0])
    scene["bed"]["seed"] = 1000 + int(seed)
    scene["name"] = f"practice_cafe_{seed:02d}"
    return scene


def _track_key(sources: list[dict]) -> dict[str, tuple]:
    out: dict[str, tuple] = {}
    for tname, ss in _group(sources).items():
        idx = frozenset(s["brir_idx"] for s in ss)
        ivs = tuple(sorted((round(a, 3), round(b, 3)) for s in ss for a, b in s["intervals"]))
        out[tname] = (idx, ivs)
    return out


def differs_from_base(variant: dict, base: dict) -> bool:
    """True if at most 25% of tracks keep both the base's brir_idx set and its intervals."""
    v, b = _track_key(variant["sources"]), _track_key(base["sources"])
    same = sum(1 for t in b if v.get(t) == b[t])
    return same <= 0.25 * len(b)
