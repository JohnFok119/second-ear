"""Static checks on the pixel café as mounted in the site (web/). No browser needed."""
import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
ASSETS = WEB / "assets" / "cafe"


def _read(name: str) -> str:
    return (WEB / name).read_text(encoding="utf-8")


def _hero_section() -> str:
    html = _read("index.html")
    m = re.search(r'<section class="cafe-hero" id="showcase"[^>]*>.*?</section>', html, re.DOTALL)
    assert m, "index.html has no .cafe-hero #showcase section"
    return m.group(0)


def test_index_is_the_stage_only():
    html = _read("index.html")
    body = html[html.index("<body>"):]
    first = re.search(r"<(section|header|main|nav|div)[ >]", body)
    assert first and first.group(1) == "section"
    assert 'id="cafe-root"' in _hero_section()
    # the site is only the walk; nothing of the old write-up or the earlier viewer stays on the stage page
    for gone in ('class="hero"', 'id="problem"', 'id="advanced"', 'id="advanced-view"', 'id="how"', "<main", "<footer"):
        assert gone not in html, gone
    assert re.search(r"html,\s*body\s*\{[^}]*overflow:\s*hidden", html)  # one full-screen stage: nothing scrolls
    assert '<script type="importmap">' in html
    assert "<noscript>" in html and 'href="https://github.com/JohnFok119/second-ear"' in html.split("<noscript>")[1].split("</noscript>")[0]
    assert "write-up" not in html.split("<noscript>")[1].split("</noscript>")[0]
    assert "Second Ear: where do you hear it?" in html and 'name="description"' in html


def test_hero_css_fills_the_viewport():
    css = (WEB / "style.css").read_text(encoding="utf-8")
    m = re.search(r"section\.cafe-hero\s*\{([^}]*)\}", css)
    assert m, "no section.cafe-hero rule"
    rule = m.group(1)
    assert "100vh" in rule and "100dvh" in rule
    assert rule.index("100vh") < rule.index("100dvh")  # vh first, dvh overrides where supported


def test_cafe_template_has_the_controls():
    js = (WEB / "cafe" / "cafe.js").read_text(encoding="utf-8")
    for ident in ("cafe-play", "cafe-time", "cafe-mode-seat", "cafe-mode-over", "cafe-ear-two", "cafe-ear-mine",
                  "cafe-sound", "cafe-caption", "cafe-legend", "cafe-cue"):
        assert ident in js, ident
    assert "I'm deaf in my left ear. Sit in my seat." in js
    assert "Computer-made café, not a recording." in js
    assert "Scroll for how it works" not in js
    assert 'href="#problem"' not in js
    assert "prefers-reduced-motion" in js
    assert "loop: true" in js
    assert "Infinity" in (WEB / "cafe" / "firstperson.js").read_text(encoding="utf-8")


def test_no_webgl_fallback_still_wired():
    js = (WEB / "cafe" / "cafe.js").read_text(encoding="utf-8")
    assert "FALLBACK_SRC" in js and "enterFallback" in js and "nowebgl" in js
    assert (ASSETS / "fallback.jpg").exists()


def test_no_showcase_js_script_tag():
    html = _read("index.html")
    assert not re.search(r"<script[^>]*showcase\.js", html)
    assert not (WEB / "showcase.js").exists()
    assert 'src="cafe/site.js"' in html
    assert 'src="advanced.js"' not in html and 'src="problem.js"' not in html


def test_site_mounts_the_story_walk():
    assert "mountCafe(root, { story: true, loadCard })" in _read("cafe/site.js")
    js = _read("cafe/cafe.js")
    assert "opts.story" in js and "createStorySteps" in js and "leaveStory" in js


def test_glbs_are_licensed_and_folder_is_small():
    licenses = (ASSETS / "LICENSES.md").read_text(encoding="utf-8")
    glbs = sorted(ASSETS.glob("*.glb"))
    assert glbs
    missing = [g.name for g in glbs if g.name not in licenses]
    assert not missing, f"not listed in LICENSES.md: {missing}"
    total = sum(f.stat().st_size for f in ASSETS.rglob("*") if f.is_file())
    assert total < 8 * 1024 * 1024, total


def test_fallback_image_is_small():
    fb = ASSETS / "fallback.jpg"
    assert fb.exists()
    assert fb.stat().st_size < 200 * 1024


def test_clip_json_under_2_mb():
    assert (WEB / "clips" / "cafe_v3.json").stat().st_size < 2 * 1024 * 1024


_IMPORT = re.compile(r"""(?:\bfrom\s+|\bimport\s*\(?\s*)['"](\.{1,2}/[^'"]+)['"]""")
_MODULE_SCRIPT = re.compile(r'<script[^>]*type="module"[^>]*src="([^"]+)"')


def test_relative_imports_exist():
    files = sorted((WEB / "cafe").glob("*.js")) + sorted(WEB.glob("*.js"))
    assert files
    seen = 0
    for js in files:
        for rel in _IMPORT.findall(js.read_text(encoding="utf-8")):
            seen += 1
            assert (js.parent / rel).is_file(), f"{js.name} imports missing {rel}"
    assert seen > 5


def test_page_module_scripts_resolve_and_no_orphan_modules():
    """Every module script of index.html exists and its relative imports resolve; every web/*.js and
    web/cafe/*.js is reached from a page (directly or through imports)."""
    reached: set[Path] = set()

    def walk(js: Path) -> None:
        js = js.resolve()
        if js in reached:
            return
        assert js.is_file(), f"missing module {js}"
        reached.add(js)
        for rel in _IMPORT.findall(js.read_text(encoding="utf-8")):
            walk(js.parent / rel)

    for page in ("index.html",):
        scripts = _MODULE_SCRIPT.findall(_read(page))
        assert scripts, page
        for src in scripts:
            walk(WEB / src)
    # cafe.html (the capture page) loads cafe/cafe.js inline
    walk(WEB / "cafe" / "cafe.js")
    # The old viewer's scripts were deleted in story-walk-C33, so no module under web/ may be unreached.
    on_disk = {p.resolve() for p in [*WEB.glob("*.js"), *(WEB / "cafe").glob("*.js")]}
    unreached = {p.name for p in on_disk - reached}
    assert not unreached, sorted(unreached)


def test_the_old_viewer_scripts_are_gone():
    for name in ("problem", "advanced", "main", "scene", "perception", "timeline", "ui", "floor"):
        assert not (WEB / f"{name}.js").exists(), name
    assert (WEB / "scenes" / "coffee_shop_v5.json").is_file()


def test_the_cafe_clip_is_named_in_one_place():
    # web/cafe/clip.js names the clip; cafe.js builds its three file names from it and nothing else names a café clip
    src = (WEB / "cafe" / "clip.js").read_text(encoding="utf-8")
    style = re.search(r"export const STYLE = '(\w+)';", src).group(1)
    assert style in ("babble", "words")
    for f in (f"clips/cafe_v6_{style}.json", f"clips/cafe_v6_{style}.mp3", f"scenes/coffee_shop_v6_{style}.json"):
        assert (WEB / f).is_file(), f
    assert (WEB / "clips" / f"cafe_v6_{style}.json").stat().st_size < 2 * 1024 * 1024
    cafe = (WEB / "cafe" / "cafe.js").read_text(encoding="utf-8")
    for needle in ("fetch(`scenes/${SCENE}.json`)", "fetch(`clips/${CLIP}.json`)", "createAudio(`clips/${CLIP}.mp3`"):
        assert needle in cafe, needle
    for js in (WEB / "cafe").glob("*.js"):
        assert not re.search(r"['`](clips/cafe_v\d|scenes/coffee_shop_v\d)", js.read_text(encoding="utf-8")), js.name


def test_no_link_to_the_write_up_page_is_left():
    root = WEB.parent
    gone = "details" + ".html"
    assert not (WEB / gone).exists()
    files = [p for pat in ("*.html", "*.js", "*.css", "*.md") for p in WEB.rglob(pat)]
    files += [root / "README.md", *(p for p in (root / "scripts").rglob("*") if p.is_file()), *(p for p in (root / "tests").rglob("*.py"))]
    for p in files:
        if p.resolve() == Path(__file__).resolve() or not p.is_file() or "__pycache__" in p.parts:
            continue
        assert gone not in p.read_text(encoding="utf-8", errors="ignore"), f"{p} still mentions {gone}"


def test_the_walk_loads_behind_a_card_without_buttons():
    """While the page loads the visitor sees a loading card and no control (Johnny, 2026-12-11); the walk then plays by itself."""
    hero = _hero_section()
    card = re.search(r'<div class="story-load" id="story-load" role="status">(.*?)</div>', hero, re.DOTALL)
    assert card, "index.html has no loading card in the hero section"
    assert "<button" not in card.group(1) and "<a " not in card.group(1) and "<input" not in card.group(1)
    assert "<button" not in _read("index.html")
    # the card's two lines are the walk's title, as the script has it (cafe.js writes them again from the script)
    data = (WEB / "cafe" / "dialogue-data.js").read_text(encoding="utf-8")
    title, sub = re.search(r'story-load-title">([^<]+)<', card.group(1)).group(1), re.search(r'story-load-sub">([^<]+)<', card.group(1)).group(1)
    assert f"title(0, '{title}', '{sub}'" in data
    js = (WEB / "cafe" / "cafe.js").read_text(encoding="utf-8")
    assert "'story-mode', 'story-loading'" in js and "endLoading()" in js and "opts.loadCard" in js
    assert "loadCard" in (WEB / "cafe" / "site.js").read_text(encoding="utf-8")
    css = _read("style.css")
    for needle in (".story-load {", ".story-load.gone", ".story-loading .cafe-bottom", "html.js .cafe-hero > .story-load"):
        assert needle in css, needle
    # the street has its own clock in the walk: it never follows the audio, and it holds on Pause
    assert "getStreetT" in js and "if (running) tv = " in js
