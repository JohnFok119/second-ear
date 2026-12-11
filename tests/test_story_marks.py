"""Story-mode sound + marks wiring in the café page (web/cafe/cafe.js, marks.js)."""
import re
from pathlib import Path

CAFE = Path(__file__).resolve().parent.parent / "web" / "cafe"


def test_cafe_js_wires_story_sound_and_marks():
    src = (CAFE / "cafe.js").read_text(encoding="utf-8")
    for needle in ("createStreetAudio", "soundAt", "createMarks", "clips/street.mp3", "FADE_MS", "setYaw(yawDeg)"):
        assert needle in src, needle


def test_marks_js_imports_exist():
    src = (CAFE / "marks.js").read_text(encoding="utf-8")
    rels = re.findall(r"""from\s+['"](\./[^'"]+)['"]""", src)
    assert rels
    for rel in rels:
        assert (CAFE / rel).is_file(), rel
    assert "export function createMarks" in src
