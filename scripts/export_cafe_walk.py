"""Ship the café clip whose walking parts are heard from the walking listener.

Runs both models on data/samples_v6_words_walk (made by render_cafe_walk.py), writes
web/clips/cafe_v6_words.json + .mp3 with the listener's poses (web/scenes/walk_path.json), the
words, and the clarity numbers. The old clip is kept at data/samples_v6_words_walk/cafe_v6_words.before.json.

The walked scene's sources are cut in 1 s steps and listener-relative, so the clip's `sources`,
`tracks` and `truth_frames` (the world truth in the seat frame, which the site turns into
listener-relative with the pose) are rebuilt from the seat scene web/scenes/coffee_shop_v6_words.json.
The metrics (found / right) come from the labels csv, which is listener-relative in walking beats.

Run: uv run python scripts/export_cafe_walk.py
"""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = Path(__file__).resolve().parent


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main() -> None:
    ex = _load("export_cafe_v3")
    words = _load("add_words_cafe_v6")
    d = ROOT / "data" / "samples_v6_words_walk"
    walked = d / "coffee_shop_v6_words_walk_scene.json"
    seat_scene = ROOT / "web" / "scenes" / "coffee_shop_v6_words.json"
    out_json, _ = ex.export_cafe_v3(
        walked,
        d / "coffee_shop_v6_words.wav",
        d / "coffee_shop_v6_words_labels.csv",
        d / "coffee_shop_v6_words.mp3",
        ROOT / "web" / "clips",
        ROOT / "checkpoints",
        ROOT / "results",
        "cpu",
        "cafe_v6_words",
    )
    data = json.loads(out_json.read_text("utf-8"))
    n_frames = len(data["truth_frames"])
    seat = json.loads(seat_scene.read_text("utf-8"))
    data["sources"] = [
        {k: s[k] for k in ("id", "label", "kind", "track", "az_deg", "el_deg", "dist_m", "intervals")}
        for s in seat["sources"]
    ]
    data["tracks"] = ex.group_tracks(seat["sources"])
    data["truth_frames"] = ex.truth_frames(seat["sources"], n_frames)
    wp = json.loads((ROOT / "web" / "scenes" / "walk_path.json").read_text("utf-8"))
    if len(wp["frames"]) != n_frames:
        raise SystemExit(f"error: walk_path has {len(wp['frames'])} frames, clip {n_frames}")
    data["listener"] = wp["frames"]
    out_json.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    words.main("words")
    subprocess.run(
        [
            sys.executable,
            str(SCRIPTS / "clarity_cafe.py"),
            "--clip",
            "web/clips/cafe_v6_words.json",
            "--scene",
            str(walked.relative_to(ROOT)),
            "--data",
            "data",
        ],
        check=True,
        cwd=ROOT,
    )
    data = json.loads(out_json.read_text("utf-8"))
    size = out_json.stat().st_size
    if size >= 2_000_000:
        raise SystemExit(f"error: {out_json} is {size} bytes, over 2 MB")
    for key, m in data["models"].items():
        mt = m["metrics"]
        print(key, m["model"], {k: mt.get(k) for k in ("F20", "precision20", "recall20", "LE_deg")})
    print(out_json, size, "bytes")


if __name__ == "__main__":
    main()
