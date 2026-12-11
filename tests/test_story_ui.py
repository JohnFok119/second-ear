"""Story-mode screen layer (web/cafe/storyui.js) and its hooks in cafe.js; the old café strings must survive."""
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


def _read(*parts: str) -> str:
    return WEB.joinpath(*parts).read_text(encoding="utf-8")


def test_storyui_has_the_story_strings():
    src = _read("cafe", "storyui.js")
    for needle in ("createStoryUI", "WHEEL_MS = 600", "prefers-reduced-motion",
                   "passive: false", "aria-label", "Move on", "Two ears", "My ear",
                   "dialoguePress", "dialogueTick", "dialogueView", "story-talk", "story-thread", "placeThread", "story-chapter", "story-obj",
                   "story-tap", "story-talk-face", "story-chapter-art", "placeSign", "story-chapter-card", "placeSignFace", "story-signface", "quadMatrix", "story-slip", "scriptNumbers", "resultText", "story-steps-result", "'Enter'", "linesLeft"):
        assert needle in src, needle
    assert "story-receipt" not in src  # no receipt at the counter: both numbers are on the end card only
    assert "RESULT_LINE" not in src and "68%" not in src  # the numbers come from the clip, never typed here
    # the words come from the script (dialogue-data.js), not from the beat table or the screen layer
    assert "line:" not in _read("cafe", "story.js")
    assert "Come with me to learn about my experience" in _read("cafe", "dialogue-data.js")
    assert "Come with me to learn about my experience" not in src


def test_cafe_js_hooks_the_story_ui():
    src = _read("cafe", "cafe.js")
    for needle in ("createStoryUI", "storyUi.update", "storyUi.placeThread", "storyUi.placeSign", "storyUi.placeSignFace", "signQuad", "signRect", "setThread", "hearing.setSay", "friendByeAt", "prefers-reduced-motion"):
        assert needle in src, needle


def test_story_css_block_and_old_strings():
    css = _read("style.css")
    for needle in ("story mode", ".story-mode", ".story-talk", ".story-thread", ".story-msg", ".story-chapter", ".story-obj", ".story-tap", ".story-signface", ".story-slip", "--toy-ink", "Fredoka", "touch-action:none",
                   "@media (max-width: 600px)"):
        assert needle in css, needle
    assert ".story-receipt" not in css
    for gone in ("story-continue", "story-dot"):
        assert gone not in css, gone
        assert gone not in _read("cafe", "storyui.js"), gone
    js = _read("cafe", "cafe.js")
    for old in ("Second Ear", "Drag to look around", "Computer-made café", "Listen as:", "View:", "Sit in my seat", "See from above"):
        assert old in js, old


def test_pages_load_the_toy_font_once():
    for page in ("index.html", "cafe.html"):
        links = [ln for ln in _read(page).splitlines() if "fonts.googleapis.com" in ln]
        assert len(links) == 1, page
        assert "Fredoka" in links[0], page
        assert "Courier+Prime" in links[0], page
