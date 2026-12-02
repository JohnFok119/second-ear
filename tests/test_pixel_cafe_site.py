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
    assert "mountCafe(root, { story: true })" in _read("cafe/site.js")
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
    web/cafe/*.js is reached from a page (directly or through imports, including the lazy import of main.js)."""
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
    # The old viewer's scripts were loaded only by the write-up page, removed in story-walk-C26. They stay on disk
    # until Johnny decides whether they go; this list is exact, so any new unreachable module still fails.
    kept_unreached = {"problem.js", "advanced.js", "main.js", "scene.js", "perception.js", "timeline.js", "ui.js", "floor.js"}
    on_disk = {p.resolve() for p in [*WEB.glob("*.js"), *(WEB / "cafe").glob("*.js")]}
    unreached = {p.name for p in on_disk - reached}
    assert unreached <= kept_unreached, sorted(unreached - kept_unreached)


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
