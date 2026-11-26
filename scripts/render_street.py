"""Build the street scene, render it with the cafe's BRIR path, write web/clips/street.mp3 + street.json.

Run: uv run python scripts/render_street.py
"""

from __future__ import annotations

import json
from pathlib import Path

import soundfile as sf

from secondear.scene.street import STREET_JSON, STREET_MP3, build_scene, export_json, render

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    data = ROOT / "data"
    scene = build_scene(data)
    audio, stats = render(scene, data)
    STREET_MP3.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(STREET_MP3), audio.T, int(scene["fs"]), format="MP3")
    export_json(scene, stats, STREET_MP3.stat().st_size)
    print("stats", json.dumps(stats))
    print(STREET_MP3, STREET_MP3.stat().st_size, "bytes")
    print(STREET_JSON)


if __name__ == "__main__":
    main()
