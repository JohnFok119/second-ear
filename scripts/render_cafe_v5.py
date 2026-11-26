"""Prepare the v5 speech, build + save the v5 scene, render it and print each talker's intervals.

Run: uv run python scripts/render_cafe_v5.py
"""

from __future__ import annotations

import json
from pathlib import Path

from secondear.scene.coffee_shop_v3 import render_coffee_shop_v3
from secondear.scene.coffee_shop_v5 import build_scene_v5, prepare_speech, save_scene_v5

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    data = ROOT / "data"
    for tid, p in prepare_speech(data).items():
        print("prepared", tid, p)
    scene = build_scene_v5(data)
    save_scene_v5(scene)
    for tid, utts in scene["utterances"].items():
        for u in utts:
            print(f"{tid} {u['id']} {u['t0']:.2f}-{u['t1']:.2f}  {u['text'][:60]}")
    paths, stats = render_coffee_shop_v3(scene, data, data / "samples_v5")
    for kind, path in paths.items():
        print(kind, path)
    print("v5 stats", json.dumps(stats))


if __name__ == "__main__":
    main()
