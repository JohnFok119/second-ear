objective: Build chunk story-walk-C33 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): the eight scripts of the earlier viewer, which no page loads any more, are deleted, with the scene files only they read.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push. Never run `python3`. Start no Chrome, no server, no pytest. Delete tracked files with `git rm` (they stay in git history). Find things by name, line numbers may have moved.

Other crew are editing other files in this same folder right now (`web/cafe/*`, `web/style.css`, `scripts/check_dialogue.mjs`, `scripts/check_story_input.mjs`, `scripts/check_hand.mjs`, `scripts/check_path.mjs`, `tests/test_story_ui.py`, `tests/test_hand.py`): do not touch those. You may touch only: the files you delete, `tests/test_pixel_cafe_site.py`, `web/README.md`, `README.md`, `web/CREDITS.md`, and a test file that tests only a deleted file. Ignore everything under `.claude/`, `docs/research/`, `.lavish/` and `tasks/`. Throwaway files go in `C:\Users\johnn\AppData\Local\Temp\claude\58d8f20992bec8f2\dc3413ac-394d-461f-b987-dd506e503f2b\scratchpad`, never in the repo.

Johnny, review of 2026-12-10, to "Delete them or keep them?": "Delete the old viewer's scripts".

## 1. The eight scripts
`web/problem.js`, `web/advanced.js`, `web/main.js`, `web/scene.js`, `web/perception.js`, `web/timeline.js`, `web/ui.js`, `web/floor.js`.
First prove they are unreachable: no `<script>` or `import` in `web/index.html`, `web/cafe.html` or any file under `web/cafe/` names one of them (they import each other: that does not count). Quote the grep. Any reachable one: STOP and report. Then `git rm` all eight.

## 2. Scene files
`web/scenes/` holds `coffee_shop.json`, `coffee_shop_v2.json`, `coffee_shop_v3.json`, `coffee_shop_v4.json`, `coffee_shop_v5.json`.
- `coffee_shop_v5.json` STAYS: `web/cafe/cafe.js` fetches it and three checks read it.
- For each of the other four: `git rm` it only if its file name appears in NO file under `web/` (after step 1), `scripts/`, `src/`, `tests/` and `.github/`. A name that still appears there (a script that writes it, a test that reads it): keep the file and list it in the report with the file and line that names it. Do not edit scripts or src to make a file deletable.
- Do not touch `web/clips/`.

## 3. `tests/test_pixel_cafe_site.py`
- `test_page_module_scripts_resolve_and_no_orphan_modules`: `kept_unreached` goes; the assertion becomes that no module under `web/` is unreached (`assert not unreached, sorted(unreached)`). Update its comment or docstring: the old viewer's scripts were deleted in story-walk-C33.
- Add `test_the_old_viewer_scripts_are_gone`: none of the eight files exists, and `web/scenes/coffee_shop_v5.json` exists.
- Any other assertion in this file that reads one of the deleted files: remove just that assertion and list it. Assertions that index.html does not load them (for example `'src="advanced.js"' not in html`) stay.

## 4. Other tests and docs
- `grep -rn "problem\.js\|advanced\.js\|perception\.js\|timeline\.js\|floor\.js\|main\.js\|scene\.js\|\bui\.js" tests scripts README.md web/README.md web/CREDITS.md .github`: for each hit decide by this rule. A test that reads or runs a deleted file: delete that test (the whole file with `git rm` if nothing else is in it) and list it. A doc sentence that says the scripts are kept or describes them as part of the site: reword it to say they were removed (still in git history) or delete the sentence. A hit in `scripts/` or `.github/`: do not edit, list it. Hits that are other files whose names merely end the same way (`storyui.js`, `capture_*.py` ...) are not hits.
- `web/README.md` has a sentence listing the earlier viewer's scripts as kept (near "The scripts of the earlier viewer"): replace it by one sentence: the earlier viewer's scripts were removed in story-walk-C33 and are in git history.

## verify (in this order; report each line)
1. `git status --short`: the deletions and edits are exactly those of this brief (other crew's files may show as modified: ignore them, do not stage anything). Quote your own lines.
2. `node scripts/check_hearing_data.mjs`, `node scripts/check_marks.mjs`, `node scripts/check_overview_markers.mjs`: exit 0, no FAIL.
3. A dry run of the orphan logic without pytest: write a throwaway script in the scratchpad that lists every `*.js` under `web/` and every module reachable from the `<script type="module">` tags of `web/index.html` and `web/cafe.html` through static `import ... from './x.js'` lines; print the unreached ones. Expected: none. Quote the output. (Read the test first and mirror its rule.)
4. `uv run ruff check tests`: clean.
5. `grep -rn "problem\.js\|advanced\.js\|perception\.js\|timeline\.js\|floor\.js" web README.md tests`: only the new test and the "not in html" assertions. Quote the output.
A failing check gets 3 attempts inside your files, then STOP and report.

expect-done: eight scripts deleted, zero to four scene files deleted, the site test edited with one new test, docs reworded; node checks green; the dry run prints no unreached module.

## Report back (short)
Each verify line with its quoted output; files deleted; scene files kept and why (file:line); tests removed or trimmed; doc sentences changed; hits listed but not edited. No time estimates.
