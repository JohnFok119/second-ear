"""Coffee-shop clip v6: the story walk's 74 s clip with a real conversation and cute voices.

Johnny, 2026-12-11 (live site): "when i enter, theres no hello, sam just immediately start talking",
"the audio keeps going when we say bye and the conversation doesnt seem to flow like an actual
conversation", "a little cutesey higher pitch", "Animal Crossing or Wii games", and "the person on the
left ... is literally a man talking ... The voice they have should match".

Same room, seat, BRIRs, bed, doors, walkers and grinder as v5, on the same beat clock (enter 0 to 7,
sit-two 7 to 30, switch 30 to 33, sit-mine 33 to 48, coffee 48 to 60, sit-again 60 to 66.5, leave 66.5
to 74: the table of web/cafe/story.js, which moved the goodbye after v5 was made). What is new:

* The friend (``talk_front``) says the lines Johnny approved: a hello as you come in, small talk that
  leaves gaps for your answers, nothing while you are at the counter, a goodbye, then nothing.
* Every voice matches the look of its character: the friend and the man behind are masculine, the
  guest on the left is feminine. The two laughs are raised to the pitch of their characters.
* Two styles of the same clip, on the same timeline:
  ``babble``: every letter is one cute voiced grain (``babble.py``), words cannot be understood;
  ``words``: a text-to-speech voice says the real words, raised and quick (needs the line wavs under
  ``data/speech_v6/tts/``; see ``line_audio``).

All voice-like sources are written into ``data/speech_v6/<style>/`` as 48 kHz mono wavs on the clip
timeline (position in the wav = clip time) and read through the ``clip.path`` row field.
"""

from __future__ import annotations

import json
from itertools import pairwise
from pathlib import Path

import numpy as np

from secondear.scene import babble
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
from secondear.scene.coffee_shop_v3 import BED_SNR_DB, CLIPS, STEP_S, WALKERS, _source
from secondear.scene.coffee_shop_v4 import PEAK_MAX, TARGET_RMS
from secondear.scene.coffee_shop_v5 import (
    DURATION_S,
    EVENTS,
    GUARD_S,
    WALKER_SHIFT,
    _multi,
)
from secondear.scene.generate import load_brir_room, load_clip
from secondear.scene.sources import ROOT

STYLES = ("babble", "words")
STORY_BEATS = {  # name -> (start, end) in clip seconds: web/cafe/story.js BEATS (clipStart, len)
    "enter": (0, 7), "sit-two": (7, 30), "switch": (30, 33), "sit-mine": (33, 48),
    "coffee": (48, 60), "sit-again": (60, 66.5), "leave": (66.5, 74),
}  # fmt: skip
BYE_SAY_S = 0.4  # web/cafe/acts.js BYE.say: the "Bye!" bubble opens this long into the leave beat
BYE_S = STORY_BEATS["leave"][0] + BYE_SAY_S  # 66.9: the spoken "Bye!" lands on its bubble
MIN_GAP_S = 0.3  # between two lines of one talker

# talker id -> label, direction (deg, + = left), distance (m), look, LibriSpeech reader for the babble
# grains, target pitch (Hz) of the cute voice. Readers: 251 Mark Nelson (M), 3536 Arielle Lipshaw (F),
# 1272 John Rose (M); all LibriSpeech dev-clean, CC BY 4.0.
VOICES = {
    "talk_front": ("Talking, in front", 0.0, 1.5, "masculine", "251", 250.0),
    "talk_left": ("Talking, on my left", 90.0, 1.5, "feminine", "3536", 420.0),
    "talk_behind": ("Talking, behind", 180.0, 2.93, "masculine", "1272", 215.0),
}
READER_NAMES = {"251": "Mark Nelson", "3536": "Arielle Lipshaw", "1272": "John Rose"}

# (onset in clip seconds, text). The friend's lines are Johnny's approved draft of 2026-12-11; the other
# two talkers' lines are the First Mate's.
LINES = {
    "talk_front": [
        (3.5, "Hey! Over here!"),  # with the wave (acts.js FRIEND_WAVE at 3.6 s)
        (5.2, "Hello! So good to see you."),
        (7.6, "It is loud in here today, isn't it?"),
        (10.5, "How was your week?"),
        (19.5, "Mine was busy. We moved offices and I still can't find my mug."),
        (24.6, "Oh, and I tried the new noodle place. You would love it."),
        (33.2, "So, what are you doing this weekend?"),
        (42.0, "We should go hiking if the weather holds. The trail by the lake is open again."),
        (60.3, "You're back! Was there a line?"),
        (63.5, "Okay, I have to run. This was fun!"),
        (BYE_S, "Bye!"),
    ],
    "talk_left": [
        (12.3, "No way, you got the tickets? I have wanted to see that show for ages."),
        (36.2, "And then the cat knocked the whole plant off the shelf. Dirt everywhere."),
    ],
    "talk_behind": [
        (18.0, "Yeah, I'm at the café now. No, the one on the corner."),
        (22.6, "I will send you the file tonight, I promise."),
        (26.3, "Okay. Talk soon."),
        (37.0, "Sorry, it is noisy in here. Can you say that again?"),
        (41.4, "Right. Thursday works for me."),
    ],
}
WORD_TALKERS = (
    "talk_front",
    "talk_left",
)  # talkers whose words the walk shows in bubbles (as in v5)

# The two laughs keep their clips; each is played faster so its pitch lands on its character.
# id -> label, FSD50K fname, [(clip offset s, onset s, length s)], az, dist, look, target pitch (Hz)
LAUGHS = {
    "laugh_behind": ("Laugh, behind", "345023", [(0.5, 12.5, 1.5), (5.5, 39.5, 1.2)], 160.0, 2.93,
                     "feminine", 430.0),
    "laugh_right": ("Laugh, on my right", "89286", [(0.0, 56.0, 3.5)], -90.0, 1.5,
                    "masculine", 260.0),
}  # fmt: skip
LAUGH_RATIO = (1.0, 2.0)  # the speed-up of a laugh stays inside this range
REPLACED = {"talk_behind", *LAUGHS}  # v5 event ids that v6 makes itself


def scene_name(style: str) -> str:
    return f"coffee_shop_v6_{style}"


def scene_path(style: str) -> Path:
    return ROOT / "web" / "scenes" / f"{scene_name(style)}.json"


def speech_dir(style: str) -> str:
    return f"speech_v6/{style}"


def _level(x: np.ndarray) -> np.ndarray:
    rms = float(np.sqrt(np.mean(x**2)))
    return x * min(TARGET_RMS / max(rms, 1e-9), PEAK_MAX / max(float(np.abs(x).max()), 1e-9))


def line_audio(data_root: Path, style: str, tid: str, n: int, text: str) -> dict:
    """{'audio' (48 kHz mono), 'words': [{w, t0, t1}] from the line's start, 'duration_s'}."""
    if style == "babble":
        _, _, _, _, reader, f0 = VOICES[tid]
        return babble.babble_line(Path(data_root), reader, text, f0, FS)
    if style == "words":
        import soundfile as sf

        wav = Path(data_root) / "speech_v6" / "tts" / f"{tid}_{n:02d}.wav"
        if not wav.is_file():
            raise FileNotFoundError(f"{wav}: run scripts/make_speech_v6.py first (the TTS lines)")
        x, fs = sf.read(str(wav), dtype="float64")
        if fs != FS or x.ndim != 1:
            raise ValueError(f"{wav.name}: expected {FS} Hz mono")
        words = json.loads(wav.with_suffix(".json").read_text("utf-8"))["words"]
        return {"audio": x, "words": words, "duration_s": round(len(x) / FS, 3)}
    raise ValueError(f"unknown style {style!r}")


def line_spans(data_root: Path, style: str) -> dict[str, list[dict]]:
    """Per talker and line: {id, t0, t1, text, words (clip time)}, plus the audio under '_audio'."""
    out: dict[str, list[dict]] = {}
    for tid, lines in LINES.items():
        out[tid] = []
        for n, (t0, text) in enumerate(lines):
            r = line_audio(data_root, style, tid, n, text)
            words = [{"w": w["w"], "t0": round(w["t0"] + t0, 3), "t1": round(w["t1"] + t0, 3)}
                     for w in r["words"]]  # fmt: skip
            out[tid].append({"id": f"{tid}_{n:02d}", "t0": round(t0, 3),
                             "t1": round(t0 + r["duration_s"], 3), "text": text, "words": words,
                             "_audio": r["audio"]})  # fmt: skip
    return out


def check_speech_plan(spans: dict[str, list[dict]]) -> None:
    """The rules of the conversation, on the real line lengths. Raises ValueError with the reason."""
    for tid, v in spans.items():
        for a, b in pairwise(v):
            if b["t0"] < a["t1"] + MIN_GAP_S:
                raise ValueError(f"{tid}: {b['id']} starts {b['t0']} s, {a['id']} ends {a['t1']} s")
    front, left = spans["talk_front"], spans["talk_left"]
    for f in front:
        for lf in left:
            if f["t0"] < lf["t1"] + GUARD_S and lf["t0"] < f["t1"] + GUARD_S:
                raise ValueError(f"front {f['id']} too close to left {lf['id']}")
    c0, c1 = STORY_BEATS["coffee"]
    for f in front:
        if f["t0"] < c1 and c0 < f["t1"]:
            raise ValueError(f"front {f['id']} talks while the visitor is at the counter")
    if front[0]["t0"] < 2.0 or front[0]["t1"] > STORY_BEATS["enter"][1]:
        raise ValueError("the hello must fall inside the walk in, after the door")
    bye = front[-1]
    if bye["text"] != "Bye!" or abs(bye["t0"] - BYE_S) > 1e-6 or front[-2]["t1"] > BYE_S - 0.2:
        raise ValueError("the last line of the friend must be 'Bye!' at the bubble's time, alone")
    s0, s1 = STORY_BEATS["sit-two"]
    m0, m1 = STORY_BEATS["sit-mine"]
    if not (
        s0 <= left[0]["t0"] and left[0]["t1"] <= s1 and m0 <= left[1]["t0"] and left[1]["t1"] <= m1
    ):
        raise ValueError("the left guest speaks once inside sit-two and once inside sit-mine")
    last = max(s["t1"] for v in spans.values() for s in v)
    if last > DURATION_S - 0.5:
        raise ValueError(f"speech runs to {last} s")


def laugh_parts(data_root: Path) -> dict[str, list[dict]]:
    """Per laugh and interval: {t0, t1, ratio, f0_in, _audio}: the clip part played ``ratio`` faster."""
    out: dict[str, list[dict]] = {}
    for lid, (_, fname, parts, _, _, _, target) in LAUGHS.items():
        x = load_clip({"fname": fname}, FS, Path(data_root) / "fsd50k")
        out[lid] = []
        for off, on, length in parts:
            a = round(off * FS)
            f0 = babble.median_f0(x[a : a + round(length * FS)], FS)
            ratio = float(np.clip(target / f0, *LAUGH_RATIO)) if f0 > 0 else 1.25
            seg = x[a : a + round(length * ratio * FS)]  # more of the clip, so the length stays
            y = babble.raise_clip(seg, ratio)[: round(length * FS)]
            out[lid].append({"t0": on, "t1": round(on + len(y) / FS, 3), "ratio": round(ratio, 3),
                             "f0_in": round(f0, 1), "_audio": y})  # fmt: skip
    return out


def prepare_speech(data_root: Path, style: str) -> dict:
    """Write the timeline wavs of the three talkers and the two laughs; returns the manifest."""
    import soundfile as sf

    data_root = Path(data_root)
    out_dir = data_root / speech_dir(style)
    out_dir.mkdir(parents=True, exist_ok=True)
    spans = line_spans(data_root, style)
    check_speech_plan(spans)
    laughs = laugh_parts(data_root)
    n = round(DURATION_S * FS)
    for sid, parts in {**spans, **laughs}.items():
        wav = np.zeros(n)
        for p in parts:
            x = _level(p["_audio"])
            a = round(p["t0"] * FS)
            wav[a : a + len(x)] += x[: n - a]
        sf.write(str(out_dir / f"{sid}.wav"), wav, FS, subtype="FLOAT")
    manifest = {
        "style": style,
        "lines": {t: [{k: v for k, v in s.items() if k != "_audio"} for s in sp]
                  for t, sp in spans.items()},
        "laughs": {t: [{k: v for k, v in s.items() if k != "_audio"} for s in sp]
                   for t, sp in laughs.items()},
    }  # fmt: skip
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
                                           encoding="utf-8")  # fmt: skip
    return manifest


def load_manifest(data_root: Path, style: str) -> dict:
    return json.loads((Path(data_root) / speech_dir(style) / "manifest.json").read_text("utf-8"))


def build_scene(data_root: Path, style: str) -> dict:
    """The v6 scene dict (needs the BRIRs and ``prepare_speech`` run for this style)."""
    data_root = Path(data_root)
    man = load_manifest(data_root, style)
    room = load_brir_room(ROOM, str(data_root / "brir" / "prepared"))
    sources = [_multi(room, *e) for e in EVENTS if e[0] not in REPLACED]
    how = "babble grains of LibriSpeech reader" if style == "babble" else "text-to-speech voice"
    for tid, (label, az, dist, look, reader, _) in VOICES.items():
        sp = man["lines"][tid]
        parts = [(s["t0"], s["t0"], round(s["t1"] - s["t0"], 3)) for s in sp]
        sources.append(
            _multi(room, tid, label, 0, "voice", f"{tid} ({look}, {how} {reader})", parts, az, dist,
                   0.0, {"path": f"{speech_dir(style)}/{tid}.wav", "look": look})
        )  # fmt: skip
    for lid, (label, fname, _, az, dist, look, _) in LAUGHS.items():
        parts = [(p["t0"], p["t0"], round(p["t1"] - p["t0"], 3)) for p in man["laughs"][lid]]
        sources.append(
            _multi(room, lid, label, 4, "laugh", fname, parts, az, dist, 0.0,
                   {"path": f"{speech_dir(style)}/{lid}.wav", "look": look,
                    "url": f"https://freesound.org/s/{fname}/",
                    "raised": [p["ratio"] for p in man["laughs"][lid]]})
        )  # fmt: skip
    for wid, label, fname, offset, on, gain, path in WALKERS:
        shift = WALKER_SHIFT[wid]
        for i, (az, dist) in enumerate(path):
            sources.append(
                _source(room, f"{wid}_{i}", label, 6, "steps", fname, offset + i * STEP_S,
                        on + shift + i * STEP_S, STEP_S, az, dist, gain, track=wid)
            )  # fmt: skip
    for s in sources:
        if "path" in s["clip"] and s["id"] in VOICES:
            s["clip"].pop("url", None)  # _source wrote a freesound link for the made-up fname
    sources.sort(key=lambda s: s["intervals"][0][0])
    used = {s["clip"]["fname"] for s in sources if "path" not in s["clip"]} | {
        v[1] for v in LAUGHS.values()
    }
    credits = [
        {"title": t + (" (played faster)" if f in {v[1] for v in LAUGHS.values()} else ""),
         "uploader": u, "license": lic, "url": f"https://freesound.org/s/{f}/"}
        for f, (t, u, lic) in CLIPS.items()
        if f in used
    ]  # fmt: skip
    if style == "babble":
        for _, _, _, look, reader, _ in VOICES.values():
            credits.append(
                {
                    "title": f"LibriSpeech dev-clean, reader {reader} {READER_NAMES[reader]} "
                    f"(short voiced grains, played faster, as a {look} babble voice)",
                    "uploader": "Panayotov et al.",
                    "license": "CC-BY-4.0",
                    "url": "https://www.openslr.org/12",
                }
            )
    else:  # words: the voices that scripts/make_speech_v6.py used, read from its records
        for tid, (_, _, _, look, _, _) in VOICES.items():
            rec = json.loads(
                (Path(data_root) / "speech_v6" / "tts" / f"{tid}_00.json").read_text("utf-8")
            )
            credits.append(
                {
                    "title": f"Kokoro-82M text to speech, voice {rec['voice']} (spoken slowly, the melody made "
                    f"{rec['melody']:g} times larger, then played {rec['tape']:g} times faster, as a {look} "
                    "cartoon voice)",
                    "uploader": "hexgrad",
                    "license": "Apache-2.0",
                    "url": "https://huggingface.co/hexgrad/Kokoro-82M",
                }
            )
    utts = {t: [{k: s[k] for k in ("id", "t0", "t1", "text")} for s in man["lines"][t]]
            for t in WORD_TALKERS}  # fmt: skip
    return {
        "name": scene_name(style),
        "style": style,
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
        "transcripts": {t: " ".join(s["text"] for s in v) for t, v in utts.items()},
        "words": {t: [w for s in man["lines"][t] for w in s["words"]] for t in WORD_TALKERS},
        "looks": {**{t: v[3] for t, v in VOICES.items()}, **{t: v[5] for t, v in LAUGHS.items()}},
    }


def save_scene(scene: dict) -> Path:
    path = scene_path(scene["style"])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(scene, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path
