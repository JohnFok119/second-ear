"""web/details.html (the write-up + earlier viewer) loads in a real headless Chrome with no console errors (scripts/check_details_page.mjs). Needs node 22+ and Chrome."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def test_details_page_check_passes():
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed")
    if not CHROME.exists():
        pytest.skip("Chrome is not installed")
    r = subprocess.run([node, "scripts/check_details_page.mjs"], check=False, cwd=ROOT, capture_output=True, text=True, timeout=240)
    if "SKIP" in r.stdout and r.returncode == 0:
        pytest.skip(r.stdout.strip())
    assert r.returncode == 0, r.stdout + r.stderr
