"""Street clip for the story walk (audio only): the pavement outside the cafe, two ears, no room.

The listener stands on the cafe's near pavement facing along the street. Outdoors there is no room
tail, so every sound goes through the dry HUTUBS head filters (subject pp8, ``HRTF_PATH``, loaded with
``binaural.hrir.load_hrirs``), any direction. Positions are (x ahead, y left) in metres; a moving
source glides: its path is cut into short pieces, each piece uses the nearest measured HRIR, and
neighbouring pieces cross-fade linearly. Distance cue: level by 1/r (closest point of a path = 1),
no low-pass. The traffic bed is spread over 8 azimuths through the same dry HRIRs.

Azimuth: + is left, 0 straight ahead, 180 behind (same as the cafe labels).

Loop: the clip is rendered ``LOOP_XFADE_S`` longer than ``DURATION_S`` and the extra tail is
cross-faded (equal power) into the head, so the last sample runs straight into the first.

Licences are read from the FSD50K metadata, never typed; only CC0 / CC-BY clips are accepted.
Output level: ``LEVEL_BELOW_CAFE_DB`` under the cafe clip's RMS (``web/clips/cafe_v4.mp3``).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import fftconvolve

from secondear.binaural.hrir import load_hrirs, nearest_index
from secondear.scene.coffee_shop_v2 import FS, _rms
from secondear.scene.generate import load_bed, load_clip
from secondear.scene.sources import ROOT

DURATION_S = 20.0
LOOP_XFADE_S = 1.5
FADE_S = 0.05
LEVEL_BELOW_CAFE_DB = 6.0
BED_BELOW_EVENTS_DB = 4.0
BED_DIRS = 8
BED_SEED = 11
PIECE_S = 0.1  # a moving source changes HRIR at most this often
HRTF_PATH = ROOT / "data" / "hrtf" / "hutubs" / "pp8_HRIRs_measured.sofa"
CAFE_MP3 = ROOT / "web" / "clips" / "cafe_v4.mp3"
STREET_MP3 = ROOT / "web" / "clips" / "street.mp3"
STREET_JSON = ROOT / "web" / "clips" / "street.json"
LICENCES = {
    "http://creativecommons.org/publicdomain/zero/1.0/": "CC0",
    "http://creativecommons.org/licenses/by/3.0/": "CC-BY-3.0",
    "http://creativecommons.org/licenses/by/4.0/": "CC-BY-4.0",
}
BED_CLIP = "378258"  # riverside traffic ambient noise (traffic bed)

# (id, label, kind, fname, onset s, length s, gain dB rel, (x, y) ahead / left in m at start, at end, el deg)
# A car crossing the road 5 m ahead, a pigeon behind, a passer-by on the pavement 1.5 m to the left
# walking from ahead to behind, a car back the other way.
EVENTS = [
    ("car_1", "Car passing, right to left", "car", "207118", 2.0, 4.5, 0.0,
     (5.0, -12.0), (5.0, 12.0), 0.0),
    ("pigeon", "Pigeon, behind on my left", "bird", "319512", 5.0, 3.5, -10.0,
     (-2.6, 1.5), (-2.6, 1.5), 20.0),
    ("steps", "Footsteps of a passer-by, coming from ahead on the pavement", "steps", "384100",
     8.5, 5.0, -6.0, (6.0, 1.5), (-6.0, 1.5), 0.0),
    ("car_2", "Car passing, left to right", "car", "17926", 14.0, 4.0, 0.0,
     (5.0, 12.0), (5.0, -12.0), 0.0),
]  # fmt: skip


def _polar(x: float, y: float) -> tuple[float, float]:
    """(azimuth deg, distance m) of a point x ahead, y left."""
    return float(np.degrees(np.arctan2(y, x))), float(np.hypot(x, y))


def read_credit(fname: str, fsd_root: Path) -> dict:
    """Title, uploader and licence of one FSD50K eval clip, from the metadata. CC0 / CC-BY only."""
    meta = json.loads(
        (Path(fsd_root) / "FSD50K.metadata" / "eval_clips_info_FSD50K.json").read_text(
            encoding="utf-8"
        )
    )[fname]
    lic = LICENCES.get(meta["license"])
    if lic is None:
        raise ValueError(f"{fname}: licence {meta['license']} is not CC0 / CC-BY")
    return {
        "id": fname,
        "title": meta["title"],
        "uploader": meta["uploader"],
        "license": lic,
        "url": f"https://freesound.org/s/{fname}/",
    }


def build_scene(data_root: Path) -> dict:
    """The street scene dict (needs the FSD50K eval clips + metadata)."""
    fsd = Path(data_root) / "fsd50k"
    credits: dict[str, dict] = {}
    sources = []
    for sid, label, kind, fname, on, length, gain, p0, p1, el in EVENTS:
        credits.setdefault(fname, read_credit(fname, fsd))
        az0, d0 = _polar(*p0)
        az1, d1 = _polar(*p1)
        sources.append(
            {
                "id": sid,
                "label": label,
                "kind": kind,
                "clip": fname,
                "t0": on,
                "t1": round(on + length, 3),
                "gain_db": gain,
                "el_deg": el,
                "p0": list(p0),
                "p1": list(p1),
                "from": {"az_deg": round(az0, 1), "dist_m": round(d0, 2)},
                "to": {"az_deg": round(az1, 1), "dist_m": round(d1, 2)},
                "moving": p0 != p1,
            }
        )
    credits.setdefault(BED_CLIP, read_credit(BED_CLIP, fsd))
    return {
        "name": "street",
        "duration_s": DURATION_S,
        "fs": FS,
        "loop_xfade_s": LOOP_XFADE_S,
        "listener": "standing on the cafe's near pavement, facing along the street",
        "head": {"hrtf": "HUTUBS pp8", "dry": True, "distance": "1/r, closest point of a path = 1"},
        "bed": {"clip": BED_CLIP, "dirs": BED_DIRS, "seed": BED_SEED},
        "sources": sources,
        "credits": list(credits.values()),
    }


def _excerpt(fname: str, fs: int, root: Path, length_s: float, centre_on_peak: bool) -> np.ndarray:
    """``length_s`` of the clip: centred on its loudest 0.25 s (passing car) or its loudest window."""
    x = load_clip({"fname": fname}, fs, root)
    n = round(length_s * fs)
    if len(x) < n:
        x = np.tile(x, int(np.ceil(n / len(x))))
    hop = round(0.05 * fs)
    block = round(0.25 * fs)
    env = np.array([np.mean(x[i : i + block] ** 2) for i in range(0, len(x) - block + 1, hop)])
    if centre_on_peak:
        peak = int(np.argmax(env)) * hop + block // 2
        start = int(np.clip(peak - n // 2, 0, len(x) - n))
    else:
        k = max(1, (n - block) // hop + 1)
        win = np.convolve(env, np.ones(k), mode="valid")
        start = min(int(np.argmax(win)) * hop, len(x) - n)
    seg = x[start : start + n].copy()
    f = min(round(FADE_S * fs), n // 2)
    ramp = np.linspace(0.0, 1.0, f)
    seg[:f] *= ramp
    seg[n - f :] *= ramp[::-1]
    return seg


def _piece_irs(hr, p0, p1, el: float, n_pieces: int) -> list[np.ndarray]:
    """HRIR pairs [2, taps] along the straight path p0 -> p1, scaled by 1/r (closest point = 1)."""
    pts = [
        (p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f)
        for f in np.linspace(0.0, 1.0, n_pieces)
    ]
    pol = [_polar(*p) for p in pts]
    r_min = min(d for _, d in pol)
    irs = []
    for az, d in pol:
        i = nearest_index(az, el, hr)
        irs.append(np.stack([hr.left[i], hr.right[i]]) * (r_min / d))
    return irs


def _moving(x: np.ndarray, irs: list[np.ndarray]) -> np.ndarray:
    """``x`` through IRs [2, taps], linearly cross-faded along the signal. [2, n + taps - 1]."""
    n = len(x)
    taps = irs[0].shape[1]
    out = np.zeros((2, n + taps - 1))
    if len(irs) == 1:
        for c in range(2):
            out[c] = fftconvolve(x, irs[0][c])
        return out
    u = np.linspace(0.0, len(irs) - 1, n)
    for k, ir in enumerate(irs):
        w = np.clip(1.0 - np.abs(u - k), 0.0, 1.0)
        nz = np.flatnonzero(w)
        if len(nz) == 0:
            continue
        a, b = nz[0], nz[-1] + 1
        seg = x[a:b] * w[a:b]
        for c in range(2):
            out[c, a : b + taps - 1] += fftconvolve(seg, ir[c])
    return out


def _bed(path: Path, hr, fs: int, dirs: int, rng: np.random.Generator, n: int) -> np.ndarray:
    """The traffic bed from ``dirs`` azimuths through the dry HRIRs, summed; [2, n], unscaled."""
    bed = np.asarray(load_bed(str(path), fs), dtype=np.float64)
    offsets = rng.random(dirs)
    out = np.zeros((2, n))
    for k in range(dirs):
        start = int(offsets[k] * len(bed))
        seg = bed[(start + np.arange(n)) % len(bed)]
        i = nearest_index(k * 360.0 / dirs, 0.0, hr)
        for c, h in enumerate((hr.left[i], hr.right[i])):
            out[c] += fftconvolve(seg, h)[:n]
    return out


def render(scene: dict, data_root: Path) -> tuple[np.ndarray, dict]:
    """(audio [2, n] float32 at the street loudness, stats). Needs ``web/clips/cafe_v4.mp3``."""
    data_root = Path(data_root)
    fsd = data_root / "fsd50k"
    fs = int(scene["fs"])
    n = round(scene["duration_s"] * fs)
    xf = round(scene["loop_xfade_s"] * fs)
    total = n + xf
    hr = load_hrirs(HRTF_PATH, fs)
    mix = np.zeros((2, total))
    for s in scene["sources"]:
        length = s["t1"] - s["t0"]
        x = _excerpt(s["clip"], fs, fsd, length, centre_on_peak=s["kind"] == "car")
        x *= 10 ** (s["gain_db"] / 20) / _rms(x)
        pieces = max(2, round(length / PIECE_S) + 1) if s["moving"] else 1
        wet = _moving(x, _piece_irs(hr, s["p0"], s["p1"], s["el_deg"], pieces))
        start = round(s["t0"] * fs)
        seg = wet[:, : total - start]
        mix[:, start : start + seg.shape[1]] += seg
    rng = np.random.default_rng(int(scene["bed"]["seed"]))
    bed = _bed(
        fsd / "FSD50K.eval_audio" / f"{scene['bed']['clip']}.wav",
        hr,
        fs,
        int(scene["bed"]["dirs"]),
        rng,
        total,
    )
    bed *= _rms(mix) / (_rms(bed) * 10 ** (BED_BELOW_EVENTS_DB / 20))
    full = mix + bed
    t = np.linspace(0.0, np.pi / 2, xf)
    out = full[:, :n].copy()
    out[:, :xf] = full[:, :xf] * np.sin(t) + full[:, n : n + xf] * np.cos(t)  # tail fades into head
    cafe, _ = sf.read(str(CAFE_MP3), dtype="float64")
    target = _rms(cafe) * 10 ** (-LEVEL_BELOW_CAFE_DB / 20)
    out *= target / _rms(out)
    peak = float(np.abs(out).max())
    stats = {
        "rms_dbfs": round(20 * np.log10(_rms(out)), 2),
        "cafe_rms_dbfs": round(20 * np.log10(_rms(cafe)), 2),
        "peak_dbfs": round(20 * np.log10(peak), 2),
    }
    if peak > 0.89:  # keep headroom below -1 dBFS for the mp3 encoder
        out *= 0.89 / peak
        stats["peak_limited"] = True
        stats["rms_dbfs"] = round(20 * np.log10(_rms(out)), 2)
    return out.astype(np.float32), stats


def export_json(scene: dict, stats: dict, mp3_bytes: int, path: Path = STREET_JSON) -> None:
    """The record for credits and the viewer: sources with clip id, direction, start / end; licences."""
    cred = {c["id"]: c for c in scene["credits"]}
    keys = ("id", "label", "kind", "clip", "t0", "t1", "gain_db", "el_deg", "moving", "from", "to")
    data = {
        "version": 1,
        "clip": "street",
        "duration_s": scene["duration_s"],
        "loop_xfade_s": scene["loop_xfade_s"],
        "listener": scene["listener"],
        "head": scene["head"],
        "azimuth": "+ left, 0 ahead, 180 behind (degrees)",
        "level": {**stats, "below_cafe_db": LEVEL_BELOW_CAFE_DB},
        "mp3_bytes": mp3_bytes,
        "sources": [
            {k: s[k] for k in keys} | {"license": cred[s["clip"]]["license"]}
            for s in scene["sources"]
        ],
        "bed": {**scene["bed"], "license": cred[scene["bed"]["clip"]]["license"]},
        "credits": scene["credits"],
    }
    Path(path).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
