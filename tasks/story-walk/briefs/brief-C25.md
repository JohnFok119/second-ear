objective: Build chunk story-walk-C25 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): bring the walk's inputs in line with the design's input map, make reduced motion show the goodbye, and prove the no-WebGL fallback lists the script lines.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push, do NOT touch `tasks/story-walk/PLAN.md` or `ARCHITECTURE.md`. Never run `python3` (use `uv run ...`). No long-lived server. Before adding a new function or const name to a file, grep that file for the name; if it exists, STOP and report. Find things by name, line numbers may have moved.

## The input map (the design, quoted from tasks/story-walk/ARCHITECTURE.md "### Input")
> Click or tap on empty stage, Space, Enter, Right arrow, wheel down (one step per 600 ms), swipe up: **press**.
> Left arrow, wheel up: the story's `prev` (lines replay). A drag that turns the head on a seated beat is not a press.
> The first press of a visit also starts the sound (`click`); until then the Sound chip reads "Turn sound on".

## Facts (how it is today)
- `web/cafe/storyui.js`, "inputs" block: `onDown` / `onUp` on the stage (a tap is movement under `TAP_PX` 10 px; a touch drag of `SWIPE_PX` 40 px or more with `ady > 2 * adx` is a swipe: up = `press()`, down = `prev`), `onWheel` (down = press, up = prev, one per `WHEEL_MS`), `onKey` on window (`ArrowRight`, Space = press; `ArrowLeft` = prev; skipped when `e.defaultPrevented`, a modifier is down, or the target is a control, see `own()`). Enter is not handled.
- On seated beats (`BEATS[i].cam === 'seat'`) `web/cafe/firstperson.js` turns the head on any pointer drag on the canvas, also a vertical touch drag. So today a vertical swipe on a seated beat turns the head AND presses.
- Reduced motion (`prefers-reduced-motion: reduce`): `cafe.js` starts the story paused; on walking beats the camera shows the beat's END pose (`cs = { ...story, local: BEAT_TIME[id] }` in `draw()`); `holdActs` is true there; lines show whole. On `leave` that end pose is outside on the street, so the friend's "Bye!" bubble (a `say` line, drawn over his head by `hearing.setSay`, hidden when he is off screen) is never seen.
- `web/cafe/acts.js` (pure): `friendByeAt(local, hold)` returns `{ s, hold: false, turn: 0, len, out: true }` in its window and null under hold; `handAt('leave', …, hold)` returns `none` under hold.
- No-WebGL (`?nowebgl=1` or no WebGL): `cafe.js` fallback shows the still image and `createStorySteps` (storyui.js): an ordered list `.story-steps-list` of every script line that is not a `title` (phone and say lines as `Name: text`), then `.story-steps-end`.
- `scripts/check_story_input.mjs` has numbered sections (1 opens on the street … 5 "keys, canvas not focused" … 9 sound in a real browser, with the drift assertion "café audio time tracks the story clip time within 0.3 s"). `scripts/record_story.mjs <desktop|phone> <out.mp4> [seconds]` records the untouched walk with one click at the door. Since story-walk-C23 the check has a helper `openLeaveLine(how)` (the `leave` beat has a line now, so the first press there opens it).

## Edits

### 1. `web/cafe/storyui.js` (inputs)
- `onKey`: `Enter` is a press, like Space (`e.key === 'Enter'`), with `preventDefault`. The existing guards stay (so Enter on a focused button still presses that button and nothing else).
- `onUp`, touch swipes: a swipe DOWN no longer calls `prev` (it is not in the map; it does nothing). A swipe UP is a press only when the current beat is not seated: `BEATS[getState().i].cam !== 'seat'`. On a seated beat a touch drag is the head turn and never a press. Taps are unchanged on every beat.
- Update the comments on the block and the header comment's input list (click, tap, Space, Enter, Right, wheel down, swipe up outside the seat).

### 2. Reduced motion shows the goodbye
- `web/cafe/acts.js`: `friendByeAt(local, hold = false, bubble = false)`: under hold return `bubble ? { s: 0, hold: true, turn: 0, len: BYE.wave.len, out: true } : null` (`out: true` as the moving goodbye has since story-walk-C23: the arm tips away from the head) (a held raised arm while the "Bye!" bubble is up). Not under hold: as today.
- `web/cafe/cafe.js`, `draw()`: under reduced motion the `leave` beat keeps the seat pose until its lines are done. Where `cs` is built: `const byeFirst = reduced && !still && sb.id === 'leave' && !!storyUi && storyUi.linesLeft() > 0;` and use `local: byeFirst ? 0 : BEAT_TIME[...]` for the reduced-motion walking pose. Pass `friendByeAt(story.local, holdActs, !!dv && dv.kind === 'say')` on `leave` (`dv` is the view already read for `hearing.setSay`; move that read above the `people.update` call if needed).
- `web/cafe/storyui.js`: new method `linesLeft()` on the returned object: how many lines of the current beat have not closed yet (lines.length minus the dialogue's `k`, counting a shown line as left). Use the same `dlg`, `getState()` and script the file already has; keep it pure of DOM.
- Check in `scripts/check_dialogue.mjs` (pure part): `friendByeAt(1, true, true)` is a held wave (`hold === true`), `friendByeAt(1, true, false)` is null.

### 3. `scripts/check_story_input.mjs`
- Section 5 (keys): add Enter: with a line showing, Enter moves the script one step exactly like Space (same assertions the section makes for Space).
- New section "5b. touch": enable touch emulation over CDP (`Emulation.setTouchEmulationEnabled` with `enabled: true`) and send touches with `Input.dispatchTouchEvent` (`touchStart`, a few `touchMove` steps, `touchEnd`). Assert:
  a. on the door (`wait`, parked): a swipe up of 120 px is one press (the script moves one step: compare `window.__cafe.dialogueState` before and after);
  b. on the door: a swipe down of 120 px changes nothing (same beat, same dialogue state);
  c. on `sit-two` (parked, paused clock as the other sections do): a vertical swipe up of 120 px changes neither the beat nor the dialogue state, and a tap (touchStart + touchEnd at one point) is still one press;
  d. on `sit-two`: a sideways drag of 150 px changes neither.
  Turn touch emulation off again at the end of the section.
- New section "10. no WebGL": open `cafe.html?story=1&nowebgl=1` (fresh navigation, wait until the page marks itself ready the way the file's other navigations do; the fallback marks `data-cafe-fallback="1"`). Assert: `.story-steps-list li` texts equal, in order, every line of `SCRIPT` (filled from the clip, walking `BEAT_IDS`) whose kind is not `title`, as `text`, or `who: text` for `phone` and `say`; the still image `.cafe-fallback` is there; no console error or exception.
- Keep every existing section, above all the sound-drift assertion in section 9.

### 4. `scripts/record_story.mjs`
Optional third argument can also be the word `clicks`: a clicked-through run. After the screencast starts, click the empty stage (same point the script already uses) every 1.5 s until `.story-end` shows (give up after 120 s with an error), then hold 3 s as today. A number still means "record that many seconds". Update the usage line and header comment.

### 5. Tests and docs
- `tests/test_story_ui.py`: storyui needles get `"'Enter'"` and `"linesLeft"`.
- `web/README.md`: if it describes the controls of the walk, bring that list in line with the input map above; otherwise leave it.

## Headless Chrome and the GPU lease
Chrome jobs need the gpu lease, holder `story-walk-C25`, and other ships use it tonight. Round 1: do every edit and every node-only check and ruff, then STOP and report (do not request the lease, start no Chrome, run no pytest). The First Mate gets the lease and sends you a message for round 2: the steps marked (lease) and the outputs, one Chrome job at a time, generous timeouts (the laptop runs on limited power). Do not release the lease.

## Outputs
Folder `docs/research/story-walk/c25/`:
- `node scripts/record_story.mjs desktop docs/research/story-walk/c25/run-door-tap-desktop.mp4` (the untouched walk, one tap at the door).
- `node scripts/record_story.mjs desktop docs/research/story-walk/c25/run-clicked-desktop.mp4 clicks`.
- Two stills of the fallback: `uv run python scripts/capture_pixel_cafe.py --story --beat street --nowebgl --size desktop --out docs/research/story-walk/c25/nowebgl-desktop.png` and the same with `--size p390` and `nowebgl-p390.png` (if that flag combination does not produce the fallback page, STOP and report what it does produce).

## verify (in this order; report each line)
1. `node scripts/check_dialogue.mjs`, `check_story.mjs`, `check_hand.mjs`: exit 0, no FAIL.
2. `uv run ruff check .` clean.
3. (lease) `node scripts/check_story_input.mjs`: exit 0, no FAIL; quote the new section 5b and 10 lines and the sound-drift line.
4. (lease) `uv run pytest -q`: all pass; quote the last line.
5. (lease) the two recordings and two stills exist; say the length in seconds of each recording (`ffprobe -v error -show_entries format=duration -of csv=p=0 <file>`).
A failing check gets 3 attempts inside the files named, then STOP and report.

expect-done: storyui.js, acts.js, cafe.js, 3 scripts, 1 test file edited; node checks green; then browser check, pytest, 2 recordings, 2 stills under the lease.

## Report back (short)
Each verify line; files changed; anything that did not match the brief; what is left if you stopped for the lease. No time estimates.
