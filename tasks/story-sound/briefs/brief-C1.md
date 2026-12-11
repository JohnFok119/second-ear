objective: Build chunk story-sound-C1 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-sound`, checked out): outside the door, a press (tap, click, Space, Enter, Right, wheel down, swipe up) never moves the walk to the next beat; it only finishes the typing of the line on screen, or closes that line.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push. Never run `python3`. Find things by name, line numbers may have moved.

Touch ONLY these files: `web/cafe/dialogue-data.js`, `web/cafe/storyui.js` (comments only, unless section 2 says otherwise), `scripts/check_dialogue.mjs`, `scripts/check_story_input.mjs`, `tests/test_story_ui.py` (only if an assertion there contradicts the new rule), `web/README.md` (only the sentences that describe a press). Anything else that seems to need a change: report it, do not edit it. Throwaway files go in `C:\Users\johnn\AppData\Local\Temp\claude\58d8f20992bec8f2\dc3413ac-394d-461f-b987-dd506e503f2b\scratchpad`, never in the repo.

Johnny, 2026-12-11: "If the user taps while we're walking to the station, I don't want it to cut forward. ... If the user, at any point during the conversation, taps, then ... it basically just skips whatever dialogue but it doesn't skip forward in the whole animation and the scenery. It just skips the dialogue." And on the door: "Keep the tap at the door".

## 1. `web/cafe/dialogue-data.js`: `dialoguePress`
Today (every beat): still typing: finish the typing; otherwise close the line and open the beat's next line at once; no line left: `action: 'next'`.

New rule:
- **On the `wait` beat (the door): unchanged**, exactly today's behaviour (each press brings the next phone message at once; with no line left the action is `'next'`, which `story.act` turns into the walk through the door).
- **On every other beat:**
  - a line is on screen and still typing: finish the typing (as today), `action: null`;
  - a line is on screen and fully typed: close it (`k` becomes `shown.k + 1`, `shown: null`), `action: null`. The next line is NOT opened by the press: it opens by itself when the beat's clock reaches its own `at` (the existing rule in the tick/sync code: `story.local >= lines[d.k].at`). If that time has already passed, it opens on the next tick, as the existing code does.
  - no line on screen: the press changes nothing: return `{ d, action: null }`.
- The beat is identified the way the file already does it (`d.beat` / the story state's beat id; find how `linesOf(script, d.beat)` gets its id and compare with the id `'wait'`). Do not hard-code an index.
- Rewrite the comment above `dialoguePress` to state the new rule in two or three lines (door: one press = one step and then the walk goes in; elsewhere: a press only finishes or closes the line on screen, it never moves the walk).
- Nothing else in this file changes (`dialogueTick`, `dialogueView`, the script, the holds).

## 2. `web/cafe/storyui.js`
`press()` already calls `act({ type: r.action })` only when `r.action` is set: no logic change is expected. Update the comments that say a press moves the story on (the header lines around "A press (click, tap, Space, ...) moves the script one step through", the comment above `press()`, the comment near "press: click or tap on empty stage ..."), so they state the new rule. `prev` (Left key, wheel up) stays as it is. If you find logic in this file that advances the beat on a press by another path than `dialoguePress`'s action, STOP and report it.

## 3. `scripts/check_dialogue.mjs` (node only; you run it)
Bring the check in line with the rule. Nothing about the door is weakened.
- The sweep near "press with no line left on ... did not ask for next": on the `wait` beat it stays; on every other beat a press with no line on screen must return `action === null` and leave `d` unchanged (same `k`, `shown === null`), and the story state passed in is not changed by the press.
- "a press on the finished last line of a beat closes it and asks for the story's next": becomes: it closes the line (`shown === null`, `k` one further) and `action === null`; a second press then changes nothing.
- The reduced-motion report ("one press closes the first line and opens the second, the next press asks for next"): becomes: the press closes the first line and does not open the second (`shown === null`, `action === null`); after ticking the dialogue to the second line's `at` it opens by itself; no press on that beat ever returns `'next'`. Use the file's own tick helper for the time step; if the beat used there is `wait`, keep the old expectations for it and add the new report on a timed beat with two lines (`street` or `sit-two`).
- Add one block "a press never moves the walk (outside the door)": for every beat id except `wait`, and for clock values every 0.25 s from 0 to the beat's length (use the lengths the file already imports; `end` may use 0 to 10 s), build the dialogue state by ticking to that time, then press up to six times: no press returns an action other than `null`. Print the number of presses tried.
- Add one report "a closed line does not come back, the next one comes at its own time": on `street`, tick to the first `think` line, press until it is closed, tick forward in 0.1 s steps: nothing is shown until the second `think` line's `at`, and then that line is shown from age 0.
- Any other report that fails only because of the new rule: adapt it without loosening what it proves about the door, typing, holds or texts, and list each one in your report (before, after).

## 4. `scripts/check_story_input.mjs` (starts headless Chrome; you run it under the lease named below)
This check drives the real page. Many of its sections used a press to step from one beat to the next. Rules for the rework:
- Navigation between beats that the test needs for its own purposes goes through the test hooks that exist: `act({ type: 'jump', id })`, `parkAt(id)`, `act({ type: 'next' })` (the story action, not a press), `walkIn()` at the door.
- Every assertion that says a press, click, key, wheel step or swipe moves to the next beat on a beat other than `wait` is turned round: after that input the beat is the same and `local` has not jumped (it may have advanced by the time that passed, at most 1 s); the line on screen was finished or closed as section 1 says. Keep one such assertion per input kind: click on empty stage, Space, Enter, Right, wheel down, swipe up on `street`, tap on a seated beat.
- The door (`wait`) keeps all its assertions: presses bring the three messages, the next press walks in.
- `prev` (Left, wheel up) keeps its assertions.
- The end card, Stay, Pause, phone, look-around, sound, no-WebGL, access, sections 12 and 13: keep; adapt only lines that stepped beats with a press.
- Add a section "14. a tap never cuts the walk forward": on each of `street`, `enter`, `sit-two`, `sit-mine`, `coffee`, `sit-again`, `leave`: jump there with the clock running, wait 0.3 s, send five real clicks on empty stage 120 ms apart; the beat id is unchanged and `local` went on by less than 1.5 s. On `sit-two`: wait until the first line is on screen, one click finishes its typing, the next click closes it (`box().kind === null` or the talk box hidden), and the second line of the script appears only once `local` has reached its `at` (poll; assert it is not on screen 0.3 s after the closing click when its `at` is more than 0.6 s away).
- The file header comment: state the new rule.
Lease: the First Mate holds a GPU grant for you: holder `story-sound`. Before each run: `node /c/Users/johnn/personal/fleet/lease.mjs status gpu` must show holder `story-sound`; if it does not, STOP and report. Do not request or release the lease yourself. Run only this one Chrome script, one run at a time: `node scripts/check_story_input.mjs > <scratchpad>/c1-input.log 2>&1` and read the FAIL lines with grep. Start no other Chrome, no pytest, no server.

## 5. `tests/test_story_ui.py`, `web/README.md`
- Test: only if an assertion contradicts the new rule (grep for `next` and `press`); list what you changed.
- README: the sentences that say a press steps to the next beat when no line is left: reword to the new rule (door excepted). Nothing else.

## verify (in this order; report each line)
1. `node scripts/check_dialogue.mjs`: exit 0, no FAIL. Quote the new reports.
2. `node scripts/check_story.mjs`, `node scripts/check_story_sound.mjs`: exit 0, no FAIL (these are not edited).
3. `node --check web/cafe/dialogue-data.js web/cafe/storyui.js` (one file per call if needed): no error.
4. `node scripts/check_story_input.mjs` under the lease: exit 0, no FAIL. Quote the PASS count and every line of section 14.
5. `uv run ruff check tests` and `uv run pytest -q tests/test_story_ui.py`: clean, passing (this pytest file starts no Chrome; if it does, do not run it and say so).
A failing check gets 3 attempts inside your files, then STOP and report the failing lines.

expect-done: `dialoguePress` changed for non-door beats; both checks reworked and green; section 14 added; comments and README reworded.

## Report back (short)
Each verify line with its quoted output; per file what changed; every adapted assertion (before, after); anything that did not match the brief; anything outside your files that needs a change. No time estimates.
