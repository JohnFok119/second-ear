"""Headless screenshot of the pixel café page (web/cafe.html) with an error check.

Needs the dev server on http://127.0.0.1:8777/ (serves web/); starts one if it is down.
Runs Chrome once with --dump-dom to read the page title (ready errors=N), then once for the PNG.
--size p390 is a true 390x844 CSS layout (scripts/cdp_shot.mjs, DevTools device metrics): headless --window-size will not lay out narrower than 500 px.
Usage: uv run python scripts/capture_pixel_cafe.py --size desktop --cam seat --out docs/research/pixel-cafe/x.png
       --page index shoots index.html (the story walk, opens on the street beat; no capture params; reads data-cafe-errors from the mount);
       --page details shoots the top of details.html (the write-up; errors are checked by scripts/check_details_page.mjs).
       --nowebgl forces the still-image fallback path (cafe.html, or index.html with --page index: the walk's steps + audio fallback).
       --story --beat <id> --u <0..1> shoots one beat of the story walk (cafe.html?story=1&beat=..&u=..); --side exit arrives from street B.
"""
import argparse
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PORT = 8777
SIZES = {"desktop": (1280, 800), "phone": (400, 860), "p390": (390, 844)}
FLAGS = ["--headless=new", "--hide-scrollbars", "--use-angle=swiftshader",
         "--enable-unsafe-swiftshader", "--virtual-time-budget=15000"]


def server_up() -> bool:
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{PORT}/cafe.html", timeout=2)
        return True
    except OSError:
        return False


def ensure_server() -> subprocess.Popen | None:
    if server_up():
        return None
    py = ROOT / ".venv" / "Scripts" / "python.exe"
    proc = subprocess.Popen(
        [str(py), "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "-d", str(ROOT / "web")],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    for _ in range(50):
        if server_up():
            break
        time.sleep(0.2)
    return proc


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--t", type=float, default=0.0)
    ap.add_argument("--mode", default=None, help="passed through as ?mode=")
    ap.add_argument("--cam", default="seat", choices=["seat", "top", "free"])
    ap.add_argument("--pos", default=None, help="with --cam free: camera x,y,z")
    ap.add_argument("--look", default=None, help="with --cam free: look-at x,y,z")
    ap.add_argument("--fov", type=float, default=None, help="with --cam free: field of view")
    ap.add_argument("--noroof", action="store_true", help="with --cam free: hide the ceiling")
    ap.add_argument("--yaw", type=float, default=0.0, help="seat camera yaw in degrees, + = turn left")
    ap.add_argument("--ear", default=None, choices=["two", "mine"], help="passed through as ?ear= (Listen as)")
    ap.add_argument("--page", default="cafe", choices=["cafe", "index", "details"], help="cafe.html (default), index.html (the walk) or details.html (the write-up)")
    ap.add_argument("--story", action="store_true", help="the story walk (cafe.html only); needs --beat")
    ap.add_argument("--beat", default=None, help="with --story: the beat id (street, wait, enter, sit-two, ...)")
    ap.add_argument("--u", type=float, default=0.0, help="with --story: how far through the beat, 0..1")
    ap.add_argument("--side", default=None, choices=["arrive", "exit"], help="with --story: arrive from street A (default) or street B")
    ap.add_argument("--nowebgl", action="store_true", help="force the no-WebGL fallback (cafe.html or --page index)")
    ap.add_argument("--stats", action="store_true", help="print draw calls, triangles and ms per frame (no screenshot)")
    ap.add_argument("--size", default="desktop", choices=list(SIZES))
    ap.add_argument("--out", default=str(ROOT / "docs" / "research" / "pixel-cafe" / "shot.png"))
    a = ap.parse_args()

    w, h = SIZES[a.size]
    if a.page == "index":
        url = f"http://127.0.0.1:{PORT}/index.html" + ("?nowebgl=1" if a.nowebgl else "")
    elif a.page == "details":
        url = f"http://127.0.0.1:{PORT}/details.html"
    else:
        query = (f"still=1&t={a.t}&cam={a.cam}" + (f"&mode={a.mode}" if a.mode else "")
                 + (f"&yaw={a.yaw}" if a.yaw else "") + (f"&ear={a.ear}" if a.ear else "") + ("&nowebgl=1" if a.nowebgl else "")
                 + ("&stats=1" if a.stats else "")
                 + (f"&pos={a.pos}" if a.pos else "") + (f"&look={a.look}" if a.look else "")
                 + (f"&fov={a.fov}" if a.fov else "") + ("&roof=0" if a.noroof else ""))
        if a.story:
            if not a.beat:
                ap.error("--story needs --beat")
            query += f"&story=1&beat={a.beat}&u={a.u}" + (f"&side={a.side}" if a.side else "")
        url = f"http://127.0.0.1:{PORT}/cafe.html?{query}"
    out = Path(a.out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)

    server = ensure_server()
    try:
        if (a.size == "p390" or a.page != "cafe") and not a.stats:
            node = shutil.which("node")
            if node is None:
                print("p390 needs node (scripts/cdp_shot.mjs)")
                return 1
            r = subprocess.run([node, str(ROOT / "scripts" / "cdp_shot.mjs"), url, str(out), str(w), str(h), *(["desktop"] if a.size != "p390" else [])],
                               check=False, capture_output=True, text=True, timeout=240, cwd=ROOT)
            sys.stdout.write(r.stdout)
            if a.page == "details":
                print(f"wrote {out} (details.html: console errors are checked by scripts/check_details_page.mjs)")
                return 0 if r.returncode == 0 else 1
            m = re.search(r"ready errors=(\d+)", r.stdout)
            if r.returncode != 0 or not m:
                sys.stderr.write(r.stderr)
                print("not ready")
                return 1
            n = int(m.group(1))
            print(f"errors={n}")
            print(f"wrote {out}")
            return 1 if n > 0 else 0
        # a fresh profile every run, so a cached copy of an edited module is never served
        prof = tempfile.mkdtemp(prefix="cafe-cap-")
        FL = [*FLAGS, f"--user-data-dir={prof}"]
        dom = subprocess.run([CHROME, *FL, f"--window-size={w},{h}", "--dump-dom", url],
                             check=False, capture_output=True, text=True, timeout=180)
        m = re.search(r"<title>([^<]*)</title>", dom.stdout)
        title = m.group(1) if m else ""
        if a.page == "index":
            found = (re.search(r'data-cafe-errors="(\d+)"', dom.stdout)
                     if 'data-cafe-ready="1"' in dom.stdout else None)
            print("fallback active" if 'data-cafe-fallback="1"' in dom.stdout else "webgl active")
        else:
            found = re.search(r"ready errors=(\d+)", title)
            print(f"title: {title!r}")
        if not found:
            print("not ready")
            return 1
        n = int(found.group(1))
        if a.stats:
            sm = re.search(r'data-cafe-stats="([^"]*)"', dom.stdout)
            print("stats:", sm.group(1).replace("&quot;", '"') if sm else "none")
            return 0
        print(f"errors={n}")
        subprocess.run([CHROME, *FL, f"--window-size={w},{h}", f"--screenshot={out}", url],
                       check=True, capture_output=True, timeout=180)
        print(f"wrote {out}")
        return 1 if n > 0 else 0
    finally:
        if server:
            server.terminate()


if __name__ == "__main__":
    sys.exit(main())
