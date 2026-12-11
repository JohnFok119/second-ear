objective: Build chunk story-walk-C26 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): the write-up page `web/details.html` goes, with its own styles, its check, its test and the `--page details` capture option, and no link to it is left.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push, do NOT touch `tasks/story-walk/PLAN.md`, `ARCHITECTURE.md` or anything else under `tasks/`. Never run `python3` (use `uv run ...`). No long-lived server. Delete files with `git rm` (they stay in git history). Find things by name, line numbers may have moved.

Johnny, 2026-11-28: "leave the notebook out, the idea at that time was to get rid of static text from the website and solely make it this video walk through".

## Scope decision (do not go beyond it)
Removed: `web/details.html`, `scripts/check_details_page.mjs`, `tests/test_details_page.py`, the `--page details` option, the CSS that only details.html used, every link and mention that points at the page.
NOT removed in this chunk: the JavaScript only details.html loaded (`web/problem.js`, `web/advanced.js`, `web/main.js`, `web/scene.js`, `web/perception.js`, `web/timeline.js`, `web/ui.js`, `web/floor.js`), `web/scenes/`, and any test of those files. They become unreachable from the site; whether they are deleted is Johnny's call. List them in your report under "orphaned, kept".

## Edits

### 1. Delete
`git rm web/details.html scripts/check_details_page.mjs tests/test_details_page.py`

### 2. `web/cafe/storyui.js`
Delete `WRITEUP_URL`. In `createStorySteps` the links paragraph keeps only the code link (`REPO_URL`, text from `RECEIPT.code` if chunk C24's `RECEIPT` export is imported there, else the existing "The code"). Update comments that mention the write-up or "the two links".

### 3. `web/index.html`
The comment that says the write-up lives in details.html: reword (the site is only the walk). The `<noscript>` line becomes: `<noscript><p>This walk needs JavaScript. <a href="https://github.com/JohnFok119/second-ear">The code</a></p></noscript>`.

### 4. `scripts/capture_pixel_cafe.py` and `scripts/cdp_shot.mjs`
- capture_pixel_cafe.py: remove `"details"` from the `--page` choices and help text, the `elif a.page == "details"` branch, the `if a.page == "details": …` early return, and the docstring line about `--page details`.
- cdp_shot.mjs: remove the special case `if (/\/details\.html/.test(url) && i >= 11) { … }` and the comments that name details.html.

### 5. `web/style.css`: only what nothing else uses
The old story-page block (from the "hero + nav" rules to the end of the "W3 two synced views" rules, roughly lines 34-218) was written for details.html. For EACH rule in that block: remove it only if none of its class or id selectors is used as a class token, id, `classList` argument or selector string in `web/index.html`, `web/cafe.html` or any file under `web/cafe/`. Those three places are the only users that count: the orphaned root scripts listed under "NOT removed" are unreachable and do not count.
Known shared, keep: `.bigbtn`, `.seg` (used by `web/cafe/cafe.js`), and the base rules at the top of the file (tokens, `*`, `html`, `body`, `a`, `h1`, `p`).
Write a small throwaway script in the scratchpad folder if it helps to test each selector; do not commit it. When unsure about a rule, keep it and list it in the report. After the edit `web/cafe.html?story=1`, `web/cafe.html` and `web/index.html` must look exactly as before (the stills below prove it).

### 6. Tests
- `tests/test_pixel_cafe_site.py`: remove or rewrite the assertions about details.html: the `'href="details.html"' in html` part of the noscript assertion (assert instead that `details.html` is NOT in `index.html` and that the noscript line links to the GitHub repository); delete `test_details_page_carries_the_write_up`; the assertion about `src="problem.js"` / `src="advanced.js"` in details (delete that assertion, keep the rest of its test if it checks other things); the loop `for page in ("index.html", "details.html")` becomes index.html only. Keep every assertion about index.html, cafe.html and the café.
- Add to that file: `test_no_link_to_the_write_up_page_is_left`: no file under `web/` (`*.html`, `*.js`, `*.css`, `*.md`, recursively), nor `README.md`, nor any file under `scripts/` or `tests/` except this test file itself, contains the string `details.html`; and `web/details.html` does not exist.
- `scripts/check_story_input.mjs`: if an assertion still expects a link to `details.html` (chunk C24 should already have removed it), remove that expectation and say so.

### 7. Docs
- `README.md`: the sentence "The write-up and the earlier viewer live on details.html, and the walk's last card links to both." goes; say instead that the site is the walk alone and that it ends on a receipt with a link to the code. Remove "the details page" from the list of checks.
- `web/README.md`: remove or reword every mention of `details.html`, `--page details`, `check_details_page.mjs` and "The write-up" link (about four places). Do not rewrite anything else.

## Headless Chrome and the GPU lease
Chrome jobs need the gpu lease, holder `story-walk-C26`, and other ships use it tonight. Round 1: do every edit and every node-only check and ruff, then STOP and report (do not request the lease, start no Chrome, run no pytest). The First Mate gets the lease and sends you a message for round 2: the steps marked (lease) and the outputs, one Chrome job at a time, generous timeouts (the laptop runs on limited power). Do not release the lease.

## Outputs: stills that prove nothing else changed
Folder `docs/research/story-walk/c26/`:
- `uv run python scripts/capture_pixel_cafe.py --story --beat street --u 0.08 --size desktop --out docs/research/story-walk/c26/street-desktop.png`, and `--size p390` to `street-p390.png`
- `--story --beat sit-two --u 0.5` desktop and p390 (`sit-two-desktop.png`, `sit-two-p390.png`)
- the plain café: `uv run python scripts/capture_pixel_cafe.py --t 12 --size desktop --out docs/research/story-walk/c26/cafe-plain-desktop.png` and `--size p390` to `cafe-plain-p390.png`
- the fallback: `--story --beat street --nowebgl --size desktop` to `nowebgl-desktop.png`
Each must print `errors=0`. Look at cafe-plain-desktop.png and nowebgl-desktop.png yourself: say whether the controls (Play, Listen as, Sound, the view buttons) are styled as buttons and nothing is unstyled or overlapping.

## verify (in this order; report each line)
1. `grep -rn "details.html" web scripts tests README.md` prints only lines inside `tests/test_pixel_cafe_site.py`'s new test. Quote the output.
2. `node scripts/check_dialogue.mjs`, `check_story.mjs`, `check_path.mjs`, `check_hand.mjs`: exit 0, no FAIL.
3. `uv run ruff check .` clean.
4. (lease) `node scripts/check_story_input.mjs`: exit 0, no FAIL.
5. (lease) `uv run pytest -q`: all pass; quote the last line (the count drops by the deleted tests: say by how many and which).
6. (lease) the 7 stills exist, each capture printed `errors=0`.
A failing check gets 3 attempts inside the files named, then STOP and report.

expect-done: 3 files deleted; storyui.js, index.html, style.css, 2 scripts, 1 test file, 2 READMEs edited; grep clean; node checks green; then browser check, pytest and 7 stills under the lease.

## Report back (short)
Each verify line; files changed and deleted; how many CSS rules went and which you kept because unsure; "orphaned, kept" list; anything that did not match the brief; what is left if you stopped for the lease. No time estimates.
