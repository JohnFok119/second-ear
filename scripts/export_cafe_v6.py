"""Run both where-only models on a cafe v6 clip (thin wrapper over export_cafe_v3.py).

Writes web/clips/cafe_v6_<style>.json and .mp3.
Run: uv run python scripts/export_cafe_v6.py babble        (or: words)
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "export_cafe_v3", Path(__file__).resolve().parent / "export_cafe_v3.py"
)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)

if __name__ == "__main__":
    style = sys.argv.pop(1) if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else "babble"
    _mod.main(f"v6_{style}")
