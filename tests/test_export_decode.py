"""export_cafe_v3 picks up results/<exp>/decode_cafe.json."""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _export():
    spec = importlib.util.spec_from_file_location(
        "export_cafe_v3", ROOT / "scripts" / "export_cafe_v3.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_load_decode_cafe(tmp_path):
    ex = _export()
    assert ex.load_decode_cafe(tmp_path, "where_x") is None
    d = {"threshold": 0.45, "min_sep_deg": 30, "max_events_per_frame": 2, "persist": 1,
         "picked_on": "x", "practice": {}, "today": {}}  # fmt: skip
    (tmp_path / "where_x").mkdir()
    (tmp_path / "where_x" / "decode_cafe.json").write_text(json.dumps(d), encoding="utf-8")
    assert ex.load_decode_cafe(tmp_path, "where_x") == {
        "threshold": 0.45, "min_sep_deg": 30, "max_events_per_frame": 2, "persist": 1,
    }  # fmt: skip
