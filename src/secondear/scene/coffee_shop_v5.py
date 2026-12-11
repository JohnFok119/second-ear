"""Coffee-shop clip v5: a 74 s clip for the whole story walk, so nobody repeats.

Same room, seats, BRIRs and bed as v3/v4. The clip time is the story time (seconds since the enter
beat starts): enter 0 to 7, sit-two 7 to 30, switch 30 to 33, sit-mine 33 to 48, coffee 48 to 60,
sit-again 60 to 68, leave 68 to 74.

* talk_front (the friend): consecutive LibriSpeech dev-clean utterances of one reader, with pauses,
  silent while the left talker speaks. Never the same utterance twice.
* talk_left: one sentence in sit-two and a different one (same reader) in sit-mine.
* Walker 1 enters at the door exactly as in v4 (door t 1.0, steps 2 to 7). Walker 2, its two doors
  and the right-hand laugh are v4's second half moved 30 s later, into the coffee beat.
* Sound clips are reused only with another part of the file, or at least 30 s apart.

Speech is prepared into ``data/speech_v5/`` as 48 kHz mono wavs aligned to the clip timeline
(position in the wav = clip time) and read through the ``clip.path`` row field, one interval per
utterance with ``clip_offsets_s`` equal to the interval start. LibriSpeech dev-clean is CC BY 4.0
(https://www.openslr.org/12). The flacs are read from ``data/asset_downloads/librispeech_v5``
(extracted from the local ``dev-clean.tar.gz``, nothing downloaded).
"""

from __future__ import annotations

import json
from math import gcd
from pathlib import Path

import numpy as np

from secondear.scene.coffee_shop_v2 import (
    BED_DIRS,
    BED_MAIN,
    BED_SECOND,
    BED_SEED,
    EXTRA_CREDITS,
    FS,
    ROOM,
    ROOM_RT60,
)
from secondear.scene.coffee_shop_v3 import (
    BED_SNR_DB,
    CLIPS,
    STEP_S,
    WALKERS,
    _source,
)
from secondear.scene.coffee_shop_v4 import (  # noqa: F401  (re-exported for the v5 scripts)
    ENERGY_THRESH_DB,
    PEAK_MAX,
    TARGET_RMS,
    WORDS_METHOD,
    split_words,
    voiced_regions,
    words_for_wav,
)
from secondear.scene.generate import load_brir_room
from secondear.scene.sources import ROOT

SCENE_V5_PATH = ROOT / "web" / "scenes" / "coffee_shop_v5.json"
DURATION_S = 74.0
LS_ROOT = Path("asset_downloads") / "librispeech_v5" / "LibriSpeech" / "dev-clean"
SPEECH_DIR = "speech_v5"
STORY_BEATS = {  # name -> (start, end) in clip seconds
    "enter": (0, 7), "sit-two": (7, 30), "switch": (30, 33), "sit-mine": (33, 48),
    "coffee": (48, 60), "sit-again": (60, 68), "leave": (68, 74),
}  # fmt: skip

# Talker windows: (first onset s, [utterance ids], pauses s between them).
FRONT_PLAN = [
    (0.3, ["1988-24833-0005", "1988-24833-0006"], [0.7]),
    (19.5, ["1988-24833-0007", "1988-24833-0008", "1988-24833-0009"], [0.8, 0.8]),
    (43.4, ["1988-24833-0010", "1988-24833-0011", "1988-24833-0012", "1988-24833-0013",
            "1988-24833-0014"], [0.7, 1.0, 0.8, 0.9]),
]  # fmt: skip
LEFT_PLAN = [(12.3, ["2428-83699-0042"], []), (36.2, ["2428-83699-0029"], [])]
GUARD_S = 0.5  # the front talker stops at least this long before the left talker starts
READERS = {
    "1988": 'reader 1988 Ransom, "It\'s Like This, Cat", LibriVox',
    "2428": 'reader 2428 Stephen Kinford, "An Old-Fashioned Christmas", LibriVox',
}
SPEECH_TALKERS = {"talk_front": FRONT_PLAN, "talk_left": LEFT_PLAN}

# (id, label, class, kind, fname, [(clip offset s, onset s, length s), ...], az, dist, gain dB)
EVENTS = [
    ("door_open_1", "Door opens", 7, "door", "352439", [(0.0, 1.0, 1.25)], 50.0, 3.97, -14.0),
    ("door_close_1", "Door closes", 7, "door", "352439", [(2.6, 4.0, 1.0)], 50.0, 3.97, -14.0),
    ("grinder", "Coffee grinder", 5, "machine", "56563", [(0.0, 8.0, 8.2), (0.0, 62.0, 8.2)],
     -130.0, 5.49, -5.0),
    ("laugh_behind", "Laugh, behind", 4, "laugh", "345023", [(0.5, 12.5, 1.5), (5.5, 39.5, 1.2)],
     160.0, 2.93, 0.0),
    ("talk_behind", "Talking, behind", 0, "voice", "82322", [(0.0, 18.0, 10.0), (12.0, 37.0, 10.0)],
     180.0, 2.93, 0.0),
    ("door_open_2", "Door opens", 7, "door", "352439", [(0.0, 55.0, 1.25)], 50.0, 3.97, -14.0),
    ("laugh_right", "Laugh, on my right", 4, "laugh", "89286", [(0.0, 56.0, 3.5)], -90.0, 1.5, 0.0),
    ("door_close_2", "Door closes", 7, "door", "352439", [(2.6, 58.0, 1.0)], 50.0, 3.97, -14.0),
]  # fmt: skip
WALKER_SHIFT = {"walk_1": 0.0, "walk_2": 30.0}  # v4 times plus this
SPEECH_SOURCES = {
    "talk_front": ("Talking, in front", 0.0, 1.5),
    "talk_left": ("Talking, on my left", 90.0, 1.5),
}


def _flac(data_root: Path, utt: str) -> Path:
    spk, chap, _ = utt.split("-")
    return Path(data_root) / LS_ROOT / spk / chap / f"{utt}.flac"


def transcript(data_root: Path, utt: str) -> str:
    spk, chap, _ = utt.split("-")
    f = _flac(data_root, utt).with_name(f"{spk}-{chap}.trans.txt")
    for line in f.read_text(encoding="utf-8").splitlines():
        key, _, text = line.partition(" ")
        if key == utt:
            return text
    raise KeyError(utt)


def utterance_duration(data_root: Path, utt: str) -> float:
    import soundfile as sf

    return sf.info(str(_flac(data_root, utt))).duration


def utterance_spans(data_root: Path, tid: str) -> list[dict]:
    """Per utterance of ``tid``: {id, t0, t1, text} in clip time (t0 from the plan, pauses between)."""
    out: list[dict] = []
    for t0, utts, pauses in SPEECH_TALKERS[tid]:
        t = t0
        for i, u in enumerate(utts):
            d = utterance_duration(data_root, u)
            out.append({"id": u, "t0": round(t, 3), "t1": round(t + d, 3),
                        "text": transcript(data_root, u).lower()})  # fmt: skip
            t += d + (pauses[i] if i < len(pauses) else 0.0)
    return out


def check_speech_plan(data_root: Path) -> None:
    """No utterance twice; front quiet around the left talker; everything inside the clip."""
    spans = {tid: utterance_spans(data_root, tid) for tid in SPEECH_TALKERS}
    ids = [s["id"] for v in spans.values() for s in v]
    if len(ids) != len(set(ids)):
        raise ValueError("an utterance id appears twice")
    for f in spans["talk_front"]:
        for lf in spans["talk_left"]:
            if f["t0"] < lf["t1"] + GUARD_S and lf["t0"] < f["t1"] + GUARD_S:
                raise ValueError(f"front {f['id']} too close to left {lf['id']}")
    last = max(s["t1"] for v in spans.values() for s in v)
    if last > DURATION_S - 0.5:
        raise ValueError(f"speech runs to {last} s")


def prepare_speech(data_root: Path, out_dir: Path | None = None) -> dict[str, Path]:
    """Write the two timeline-aligned 48 kHz speech wavs (utterances at RMS ``TARGET_RMS``)."""
    import soundfile as sf
    from scipy.signal import resample_poly

    data_root = Path(data_root)
    out_dir = Path(out_dir) if out_dir else data_root / SPEECH_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    check_speech_plan(data_root)
    paths = {}
    for tid in SPEECH_TALKERS:
        wav = np.zeros(round(DURATION_S * FS))
        for sp in utterance_spans(data_root, tid):
            x, fs0 = sf.read(str(_flac(data_root, sp["id"])), dtype="float64")
            if fs0 != 16000 or x.ndim != 1:
                raise ValueError(f"{sp['id']}: expected 16 kHz mono")
            g = gcd(FS, 16000)
            x = resample_poly(x, FS // g, 16000 // g)
            x *= min(TARGET_RMS / np.sqrt(np.mean(x**2)), PEAK_MAX / np.abs(x).max())
            a = round(sp["t0"] * FS)
            wav[a : a + len(x)] += x
        paths[tid] = out_dir / f"{tid}.wav"
        sf.write(str(paths[tid]), wav, FS, subtype="FLOAT")
    return paths


def _multi(room, sid, label, cls, kind, fname, parts, az, dist, gain, clip_extra=None):
    """A source with several intervals (one clip offset each); the first part builds the dict."""
    off0, on0, len0 = parts[0]
    s = _source(room, sid, label, cls, kind, fname, off0, on0, len0, az, dist, gain, track=sid)
    s["intervals"] = [[on, round(on + ln, 3)] for _, on, ln in parts]
    s["clip_offsets_s"] = [off for off, _, _ in parts]
    if clip_extra:
        s["clip"].update(clip_extra)
    return s


def build_scene_v5(data_root: Path) -> dict:
    """The v5 scene dict (needs the BRIRs and the prepared speech wavs)."""
    data_root = Path(data_root)
    room = load_brir_room(ROOM, str(data_root / "brir" / "prepared"))
    sources = [_multi(room, *e) for e in EVENTS]
    for tid, (label, az, dist) in SPEECH_SOURCES.items():
        spans = utterance_spans(data_root, tid)
        parts = [(sp["t0"], sp["t0"], round(sp["t1"] - sp["t0"], 3)) for sp in spans]
        sources.append(
            _multi(room, tid, label, 0, "voice", "+".join(sp["id"] for sp in spans), parts,
                   az, dist, 0.0,
                   {"path": f"{SPEECH_DIR}/{tid}.wav", "url": "https://www.openslr.org/12"})
        )  # fmt: skip
    for wid, label, fname, offset, on, gain, path in WALKERS:
        shift = WALKER_SHIFT[wid]
        for i, (az, dist) in enumerate(path):
            s = _source(room, f"{wid}_{i}", label, 6, "steps", fname, offset + i * STEP_S,
                        on + shift + i * STEP_S, STEP_S, az, dist, gain, track=wid)  # fmt: skip
            sources.append(s)
    sources.sort(key=lambda s: s["intervals"][0][0])
    used = {s["clip"]["fname"] for s in sources if "path" not in s["clip"]}
    credits = [
        {"title": t, "uploader": u, "license": lic, "url": f"https://freesound.org/s/{f}/"}
        for f, (t, u, lic) in CLIPS.items()
        if f in used
    ]
    utts = {tid: utterance_spans(data_root, tid) for tid in SPEECH_TALKERS}
    for spk, reader in READERS.items():
        ids = [sp["id"] for v in utts.values() for sp in v if sp["id"].startswith(spk + "-")]
        credits.append(
            {
                "title": f"LibriSpeech dev-clean {', '.join(ids)} ({reader})",
                "uploader": "Panayotov et al.",
                "license": "CC-BY-4.0",
                "url": "https://www.openslr.org/12",
            }
        )
    return {
        "name": "coffee_shop_v5",
        "duration_s": DURATION_S,
        "fs": FS,
        "room": {
            "name": ROOM,
            "rt60": ROOM_RT60,
            "brir": "TU Berlin Auditorium 3",
            "head": "KEMAR",
        },
        "bed": {
            "files": [BED_MAIN, BED_SECOND],
            "snr_db": BED_SNR_DB,
            "second_rel_db": -3.0,
            "dirs": BED_DIRS,
            "seed": BED_SEED,
        },
        "beats": {k: list(v) for k, v in STORY_BEATS.items()},
        "sources": sources,
        "credits": credits + EXTRA_CREDITS,
        "utterances": utts,
        "transcripts": {tid: " ".join(sp["text"] for sp in v) for tid, v in utts.items()},
    }


def save_scene_v5(scene: dict, path: Path = SCENE_V5_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(scene, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def words_for_talker(x: np.ndarray, fs: int, spans: list[dict]) -> list[dict]:
    """Per utterance (the wav is on the clip timeline), so a region never straddles two lines."""
    out: list[dict] = []
    for sp in spans:
        a, b = round(sp["t0"] * fs), round(sp["t1"] * fs)
        out += words_for_wav(x[a:b], fs, sp["text"], sp["t0"])
    return out
