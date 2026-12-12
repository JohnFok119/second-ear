"""Prepare the v6 voices, build + save the v6 scene, render it and print every line's interval.

Run: uv run python scripts/render_cafe_v6.py babble        (or: words, once the TTS lines exist)
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from secondear.scene import coffee_shop_v6 as v6
from secondear.scene.coffee_shop_v3 import render_coffee_shop_v3

ROOT = Path(__file__).resolve().parents[1]


def main(style: str) -> None:
    data = ROOT / "data"
    man = v6.prepare_speech(data, style)
    for tid, lines in man["lines"].items():
        for s in lines:
            print(f"{tid} {s['t0']:6.2f}-{s['t1']:6.2f}  {s['text']}")
    for lid, parts in man["laughs"].items():
        for p in parts:
            print(
                f"{lid} {p['t0']:6.2f}-{p['t1']:6.2f}  pitch in {p['f0_in']} Hz, played {p['ratio']} x faster"
            )
    scene = v6.build_scene(data, style)
    print("scene", v6.save_scene(scene))
    paths, stats = render_coffee_shop_v3(scene, data, data / f"samples_v6_{style}")
    for kind, path in paths.items():
        print(kind, path)
    print("v6 stats", json.dumps(stats))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "babble")
