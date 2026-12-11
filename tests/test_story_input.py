"""Story-mode inputs in a real headless Chrome (scripts/check_story_input.mjs) must all PASS. Needs node 22+ and Chrome."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def test_story_input_check_passes():
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed")
    if not CHROME.exists():
        pytest.skip("Chrome is not installed")
    r = subprocess.run([node, "scripts/check_story_input.mjs"], check=False, cwd=ROOT, capture_output=True, text=True, timeout=600)
    if "SKIP" in r.stdout and r.returncode == 0:
        pytest.skip(r.stdout.strip())
    assert r.returncode == 0, r.stdout + r.stderr
