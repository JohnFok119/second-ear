"""Street clip for the story walk (audio only): the pavement outside the cafe, two ears, no room.

The listener walks street A west for ``INTRO_S`` (10 s, the story camera's path) and then stands at the
cafe door. Their pose per 0.1 s comes from ``web/scenes/street_path.json`` (``scripts/export_path.mjs``).
Sources live in the WORLD frame of ``web/cafe`` (seat at the origin facing -Z, +X right, metres): three
cars on real lanes, a pigeon fixed at the door, a passer-by on the near pavement. Outdoors there is no
room tail, so every sound goes through the dry HUTUBS head filters (subject pp8, ``HRTF_PATH``, loaded
with ``binaural.hrir.load_hrirs``), any direction. Every source is cut into 0.1 s pieces; each piece uses
the nearest measured HRIR for its direction RELATIVE to the listener at that moment, and neighbouring
pieces cross-fade linearly. Distance cue: level by 1/r (closest point of a path = 1), no low-pass. The
traffic bed is spread over 8 azimuths through the same dry HRIRs (fixed to the head).

Relative positions are (x ahead, y left) in metres. Azimuth: + is left, 0 straight ahead, 180 behind
(same as the cafe labels).

Loop: only ``LOOP`` = [10, 30) s loops. The clip is rendered ``LOOP_XFADE_S`` longer than
``DURATION_S`` and the extra tail is cross-faded (equal power) into 10 s, so the last sample runs
straight into the sample at 10 s (a player with loopStart 10 / loopEnd 30 is seamless).

Licences are read from the FSD50K metadata, never typed; only CC0 / CC-BY clips are accepted.
Output level: ``LEVEL_BELOW_CAFE_DB`` under the cafe clip's RMS (``web/clips/cafe_v4.mp3``).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter1d
from scipy.signal import fftconvolve

from secondear.binaural.hrir import load_hrirs, nearest_index
from secondear.scene.coffee_shop_v2 import FS, _rms
from secondear.scene.generate import load_bed, load_clip
from secondear.scene.sources import ROOT

DURATION_S = 30.0
INTRO_S = 10.0
LOOP = (10.0, 30.0)  # only [10, 30) loops; the first 10 s are the walk in
FPS = 10  # listener poses and tracks: one per 0.1 s, the same as PIECE_S
LOOP_XFADE_S = 1.5
FADE_S = 0.05
LEVEL_BELOW_CAFE_DB = 6.0
BED_BELOW_EVENTS_DB = 4.0
BED_DIRS = 8
BED_SEED = 11
BED_BALANCE_S = 1.0  # the bed's left and right energies are matched over this window
PIECE_S = 0.1  # a moving source changes HRIR at most this often
CAR_SPEED = 10.0  # m/s
CAR_RANGE_M = 30.0  # a car is rendered while it is within this distance of the listener
NEAR_LANE_Z = -7.9  # road z -12.7 .. -5.7 (web/cafe/outdoor.js); near lane, traffic going west (-X)
FAR_LANE_Z = -10.5  # far lane, traffic going east (+X)
WALK_Z = -3.8  # near sidewalk z -5.7 .. -3.2
DOOR_X = -2.8  # the door gap (path.js GATE.x)
WALK_SPEED = 2.4  # m/s, as the old passer-by (12 m in 5 s)
HRTF_PATH = ROOT / "data" / "hrtf" / "hutubs" / "pp8_HRIRs_measured.sofa"
CAFE_MP3 = ROOT / "web" / "clips" / "cafe_v4.mp3"
STREET_MP3 = ROOT / "web" / "clips" / "street.mp3"
STREET_JSON = ROOT / "web" / "clips" / "street.json"
STREET_PATH = ROOT / "web" / "scenes" / "street_path.json"  # written by scripts/export_path.mjs
LICENCES = {
    "http://creativecommons.org/publicdomain/zero/1.0/": "CC0",
    "http://creativecommons.org/licenses/by/3.0/": "CC-BY-3.0",
    "http://creativecommons.org/licenses/by/4.0/": "CC-BY-4.0",
}
BED_CLIP = "378258"  # riverside traffic ambient noise (traffic bed)

# (id, label, kind, fname, gain dB rel, el deg, path). Path:
#   ("car", lane z, direction along x, closest-approach time s, model)
#   ("door", x ahead, y left of the standing listener, onset s, length s): static in the world
#   ("walker", onset s, length s): along the near pavement going -X, level with the door at mid length
EVENTS = [
    ("car_1", "Car passing on the near lane, going west", "car", "207118", 0.0, 0.0,
     ("car", NEAR_LANE_Z, -1.0, 5.0, "cars_sedan")),
    ("pigeon", "Pigeon, behind on my left at the door", "bird", "319512", -10.0, 20.0,
     ("door", -2.6, 1.5, 5.0, 3.5)),
    ("steps", "Footsteps of a passer-by crossing the door on the pavement", "steps", "384100",
     -6.0, 0.0, ("walker", 11.5, 5.0)),
    ("car_2", "Car passing on the far lane, going east", "car", "17926", 0.0, 0.0,
     ("car", FAR_LANE_Z, 1.0, 17.0, "cars_taxi")),
    ("car_3", "Car passing on the near lane, going west", "car", "336754", 0.0, 0.0,
     ("car", NEAR_LANE_Z, -1.0, 25.0, "cars_van")),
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


def load_listener(path: Path = STREET_PATH) -> list[tuple[float, float, float]]:
    """Listener poses (x, z, heading deg) per 0.1 s; heading + = turned left from -Z (walk_path.json rule)."""
    d = json.loads(Path(path).read_text(encoding="utf-8"))
    if d["fps"] != FPS or len(d["frames"]) != round(DURATION_S * FPS):
        raise ValueError(f"{path}: expected {round(DURATION_S * FPS)} frames at {FPS} fps")
    return [(float(x), float(z), float(h)) for x, z, h in d["frames"]]


def rel_position(wx: float, wz: float, pose: tuple[float, float, float]) -> tuple[float, float]:
    """(x ahead, y left) of the world point (wx, wz) for a listener pose (x, z, heading deg)."""
    px, pz, h = pose
    hr = np.radians(h)
    dx, dz = wx - px, wz - pz
    return float(-dx * np.sin(hr) - dz * np.cos(hr)), float(-dx * np.cos(hr) + dz * np.sin(hr))


def _world(a: float, left: float, pose: tuple[float, float, float]) -> tuple[float, float]:
    """World (x, z) of the point ``a`` ahead and ``left`` to the left of a listener pose."""
    px, pz, h = pose
    hr = np.radians(h)
    return float(px - a * np.sin(hr) - left * np.cos(hr)), float(
        pz - a * np.cos(hr) + left * np.sin(hr)
    )


def _track_row(f: int, wx: float, wz: float, listener, el: float) -> list[float]:
    az, d = _polar(*rel_position(wx, wz, listener[min(f, len(listener) - 1)]))
    return [f, round(az, 2), el, round(d, 2)]


def build_scene(data_root: Path) -> dict:
    """The street scene dict (needs the FSD50K eval clips + metadata + web/scenes/street_path.json)."""
    fsd = Path(data_root) / "fsd50k"
    listener = load_listener()
    nfr = len(listener)
    credits: dict[str, dict] = {}
    sources = []
    for sid, label, kind, fname, gain, el, path in EVENTS:
        credits.setdefault(fname, read_credit(fname, fsd))
        extra: dict = {}
        if path[0] == "car":
            _, lane, sgn, tc, model = path
            xc = listener[round(tc * FPS)][0]  # the car is level with the listener at tc
            xz = [(xc + sgn * CAR_SPEED * (f / FPS - tc), lane) for f in range(nfr)]
            dist = [np.hypot(*rel_position(x, z, listener[f])) for f, (x, z) in enumerate(xz)]
            near = [f for f, d in enumerate(dist) if d <= CAR_RANGE_M]
            f0, f1 = near[0], near[-1]
            extra = {"model": model, "lane_z": lane}
        elif path[0] == "door":
            _, ahead, left, on, length = path
            f0, f1 = round(on * FPS), round((on + length) * FPS)
            wx, wz = _world(ahead, left, listener[-1])  # placed once, from the standing pose
            xz = [(wx, wz)] * nfr
        else:
            _, on, length = path
            f0, f1 = round(on * FPS), round((on + length) * FPS)
            tm = on + length / 2
            xz = [(DOOR_X - WALK_SPEED * (f / FPS - tm), WALK_Z) for f in range(nfr)]
        frames = range(f0, f1 + 1)
        moving = path[0] != "door"
        world = [[round(f / FPS, 3), round(xz[f][0], 3), round(xz[f][1], 3)] for f in frames]
        if not moving:
            world = world[:1]
        track = [_track_row(f, *xz[f], listener, el) for f in frames]
        sources.append(
            {
                "id": sid,
                "label": label,
                "kind": kind,
                "clip": fname,
                "t0": round(f0 / FPS, 3),
                "t1": round(f1 / FPS, 3),
                "gain_db": gain,
                "el_deg": el,
                "moving": moving,
                "from": {"az_deg": track[0][1], "dist_m": track[0][3]},
                "to": {"az_deg": track[-1][1], "dist_m": track[-1][3]},
                "world": world,
                "track": track,
                **extra,
            }
        )
    credits.setdefault(BED_CLIP, read_credit(BED_CLIP, fsd))
    return {
        "name": "street",
        "duration_s": DURATION_S,
        "fs": FS,
        "loop_xfade_s": LOOP_XFADE_S,
        "listener_text": "walking the street west to the cafe door for 10 s, then standing at the door",
        "listener": [list(p) for p in listener],
        "head": {"hrtf": "HUTUBS pp8", "dry": True, "distance": "1/r, closest point of a path = 1"},
        "bed": {"clip": BED_CLIP, "dirs": BED_DIRS, "seed": BED_SEED},
        "sources": sources,
        "credits": list(credits.values()),
    }


def _excerpt(fname: str, fs: int, root: Path, length_s: float) -> np.ndarray:
    """``length_s`` of the clip: its loudest window."""
    x = load_clip({"fname": fname}, fs, root)
    n = round(length_s * fs)
    if len(x) < n:
        x = np.tile(x, int(np.ceil(n / len(x))))
    hop = round(0.05 * fs)
    block = round(0.25 * fs)
    env = np.array([np.mean(x[i : i + block] ** 2) for i in range(0, len(x) - block + 1, hop)])
    k = max(1, (n - block) // hop + 1)
    win = np.convolve(env, np.ones(k), mode="valid")
    start = min(int(np.argmax(win)) * hop, len(x) - n)
    seg = x[start : start + n].copy()
    f = min(round(FADE_S * fs), n // 2)
    ramp = np.linspace(0.0, 1.0, f)
    seg[:f] *= ramp
    seg[n - f :] *= ramp[::-1]
    return seg


def _car_excerpt(fname: str, fs: int, root: Path, n: int, peak_at: int) -> np.ndarray:
    """``n`` samples with the clip's loudest 0.25 s at sample ``peak_at``; zeros where the clip is short."""
    x = load_clip({"fname": fname}, fs, root)
    hop, block = round(0.05 * fs), round(0.25 * fs)
    env = np.array([np.mean(x[i : i + block] ** 2) for i in range(0, len(x) - block + 1, hop)])
    shift = int(np.argmax(env)) * hop + block // 2 - peak_at  # clip sample that lands on sample 0
    seg = np.zeros(n)
    lo, hi = max(0, shift), min(len(x), shift + n)
    seg[lo - shift : hi - shift] = x[lo:hi]
    f = min(round(FADE_S * fs), n // 2)
    ramp = np.linspace(0.0, 1.0, f)
    seg[:f] *= ramp
    seg[n - f :] *= ramp[::-1]
    return seg


def _piece_irs(hr, track: list[list[float]]) -> list[np.ndarray]:
    """HRIR pairs [2, taps] per track row (frame, az, el, dist), scaled by 1/r (closest point = 1)."""
    r_min = min(row[3] for row in track)
    irs = []
    for _, az, el, d in track:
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


def _balance_lr(bed: np.ndarray, fs: int, win_s: float = BED_BALANCE_S) -> np.ndarray:
    """Match the bed's left and right energy over a sliding ``win_s`` window (diffuse traffic has no side).

    Without this the bed leans a few dB to one side for seconds at a time (a few loud directions through
    the head filters), and that lean masked the cars' own left / right cue where a car is far.
    """
    size = max(1, round(win_s * fs))
    env = np.stack([uniform_filter1d(c * c, size, mode="nearest") for c in bed]) + 1e-12
    gain = np.sqrt(env.mean(axis=0, keepdims=True) / env)
    return bed * gain


def render(scene: dict, data_root: Path) -> tuple[np.ndarray, dict]:
    """(audio [2, n] float32 at the street loudness, stats). Needs ``web/clips/cafe_v4.mp3``."""
    data_root = Path(data_root)
    fsd = data_root / "fsd50k"
    fs = int(scene["fs"])
    n = round(scene["duration_s"] * fs)
    xf = round(scene["loop_xfade_s"] * fs)
    ls = round(LOOP[0] * fs)
    total = n + xf
    hr = load_hrirs(HRTF_PATH, fs)
    mix = np.zeros((2, total))
    for s in scene["sources"]:
        track = s["track"]
        length = (track[-1][0] - track[0][0]) / FPS
        if s["kind"] == "car":
            closest = min(range(len(track)), key=lambda i: track[i][3])
            x = _car_excerpt(s["clip"], fs, fsd, round(length * fs), round(closest / FPS * fs))
        else:
            x = _excerpt(s["clip"], fs, fsd, length)
        x *= 10 ** (s["gain_db"] / 20) / _rms(x)
        wet = _moving(x, _piece_irs(hr, track))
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
    bed = _balance_lr(bed, fs)
    bed *= _rms(mix) / (_rms(bed) * 10 ** (BED_BELOW_EVENTS_DB / 20))
    full = mix + bed
    t = np.linspace(0.0, np.pi / 2, xf)
    out = full[:, :n].copy()
    # the tail after the end fades into the loop start (10 s), so loopStart 10 / loopEnd 30 is seamless
    out[:, ls : ls + xf] = full[:, ls : ls + xf] * np.sin(t) + full[:, n : n + xf] * np.cos(t)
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
    """The record for credits, the viewer and the scorer: listener track, sources with world path and
    relative track, clip ids, licences."""
    cred = {c["id"]: c for c in scene["credits"]}
    keys = ("id", "label", "kind", "clip", "t0", "t1", "gain_db", "el_deg", "moving", "from", "to")
    more = ("world", "track", "model", "lane_z")
    data = {
        "version": 2,
        "clip": "street",
        "duration_s": scene["duration_s"],
        "fps": FPS,
        "intro_s": INTRO_S,
        "loop": list(LOOP),
        "loop_xfade_s": scene["loop_xfade_s"],
        "listener_text": scene["listener_text"],
        "listener": scene["listener"],
        "head": scene["head"],
        "azimuth": "+ left, 0 ahead, 180 behind (degrees), relative to the listener",
        "level": {**stats, "below_cafe_db": LEVEL_BELOW_CAFE_DB},
        "mp3_bytes": mp3_bytes,
        "sources": [
            {k: s[k] for k in keys + more if k in s} | {"license": cred[s["clip"]]["license"]}
            for s in scene["sources"]
        ],
        "bed": {**scene["bed"], "license": cred[scene["bed"]["clip"]]["license"]},
        "credits": scene["credits"],
    }
    Path(path).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
