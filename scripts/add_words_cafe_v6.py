"""Add the word timings (``words``) to web/clips/cafe_v6_<style>.json.

The v6 lines are built by this project (babble) or come with their word times (text to speech), so
the times are taken from the scene file and not estimated from the sound.
Run: uv run python scripts/add_words_cafe_v6.py babble        (or: words)
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORDS_METHOD = {
    "babble": "exact: each word is built letter by letter, 68 ms a letter",
    "words": "from the text-to-speech voice's own word times",
}


def main(style: str) -> None:
    clip_path = ROOT / "web" / "clips" / f"cafe_v6_{style}.json"
    scene = json.loads(
        (ROOT / "web" / "scenes" / f"coffee_shop_v6_{style}.json").read_text("utf-8")
    )
    data = json.loads(clip_path.read_text("utf-8"))
    data["words"] = scene["words"]
    data["words_method"] = WORDS_METHOD[style]
    data["style"] = style
    for tid, ws in data["words"].items():
        print(f"{tid}: {len(ws)} words, {ws[0]['t0']:.2f} to {ws[-1]['t1']:.2f} s")
    clip_path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "babble")
