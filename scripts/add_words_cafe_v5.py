"""Add approximate word timings (``words``) to web/clips/cafe_v5.json.

The speech wavs are on the clip timeline, so each utterance is cut out of them at its scene
interval. Run: uv run python scripts/add_words_cafe_v5.py
"""

from __future__ import annotations

import json
from pathlib import Path

import soundfile as sf

from secondear.scene.coffee_shop_v5 import (
    ENERGY_THRESH_DB,
    WORDS_METHOD,
    split_words,
    words_for_talker,
)

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    clip_path = ROOT / "web" / "clips" / "cafe_v5.json"
    scene = json.loads((ROOT / "web" / "scenes" / "coffee_shop_v5.json").read_text("utf-8"))
    data = json.loads(clip_path.read_text("utf-8"))
    words = {}
    for tid, spans in scene["utterances"].items():
        (src,) = [s for s in scene["sources"] if s["id"] == tid]
        x, fs = sf.read(str(ROOT / "data" / src["clip"]["path"]), dtype="float64")
        words[tid] = words_for_talker(x, fs, spans)
        n_text = len(split_words(scene["transcripts"][tid]))
        print(f"{tid}: {len(words[tid])}/{n_text} words")
        print(" ".join(f"{w['w']}[{w['t0']:.2f}-{w['t1']:.2f}]" for w in words[tid]))
    data["words"] = words
    data["words_method"] = WORDS_METHOD
    data["words_threshold_db"] = ENERGY_THRESH_DB
    clip_path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
