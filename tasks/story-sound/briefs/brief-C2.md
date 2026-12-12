objective: Build chunk story-sound-C2 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-sound`, checked out): the marimba tune `web/clips/tune.mp3` plays on the street and at the door of the story walk, fades out as the visitor walks in, and comes back quietly on the end card.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push. Never run `python3`. Find things by name, line numbers may have moved.

Touch ONLY these files: `web/cafe/storysound.js`, `web/cafe/cafe.js`, `scripts/check_story_sound.mjs`, `scripts/check_story_input.mjs` (section 9 only), `web/CREDITS.md`, `web/README.md`, `tests/test_tune.py` (new). `web/cafe/audio.js` only if section 2 says so. Do not touch `scripts/make_tune.py`, `web/clips/tune.mp3`, `web/clips/tune.json` (they exist, made by the First Mate), nor any Python under `src/`. Throwaway files go in `C:\Users\johnn\AppData\Local\Temp\claude\58d8f20992bec8f2\dc3413ac-394d-461f-b987-dd506e503f2b\scratchpad`, never in the repo.

Johnny, 2026-12-11: "can we add a little cutsey music during the intro before we get into the cafe?"; on the sound page: tune "B: bouncy marimba", and "yes, quietly on the end card".

Facts: `web/clips/tune.mp3` is a seamless loop of exactly 19.2 s (`web/clips/tune.json`: `duration_s` 19.2), mono, made by `scripts/make_tune.py`. The street ambience `clips/street.mp3` already plays through `createStreetAudio` in `cafe.js` (variable `streetAudio`); its level comes from `soundAt(state).street` in `storysound.js`, sent with `streetAudio.fadeTo(g.street, 120)` inside `storySync()`.

## 1. `web/cafe/storysound.js`
- Export two constants: `export const MUSIC_LEVEL = 0.5; // the tune on the street and at the door` and `export const MUSIC_END = 0.25; // the tune on the end card, quiet`.
- `soundAt(state)` returns `{ cafe, street, music, ear }`. `music`:
  - not clicked: `0` (the early return becomes `{ cafe: 0, street: 0, music: 0, ear }`);
  - `street`, `wait`: `MUSIC_LEVEL`;
  - `enter`: `lerp(MUSIC_LEVEL, 0, state.local / 2.5)` (gone 2.5 s after the door);
  - `end`: `lerp(0, MUSIC_END, state.local / 3)` (comes in over 3 s, then holds);
  - every other beat: `0`.
  The returned `music` is clamped like the others. `cafe`, `street` and `ear` do not change.
- Header comment: add `music` to the return shape and one line: the tune is the walk's score, not a sound of the world, so the ear switch does not touch it.

## 2. `web/cafe/cafe.js`
Mirror the `streetAudio` wiring with a third clip, `musicAudio` (find every `streetAudio` line; there are about nine):
- declare `let musicAudio = null; // the street tune, story walk only` next to `streetAudio`;
- create it where `streetAudio` is created: `musicAudio = storyOn && audio ? createStreetAudio('clips/tune.mp3', { ctx: audio.context(), gain: 0 }) : null;`. Read `createStreetAudio` in `web/cafe/audio.js` first: if it needs an option to loop exactly 19.2 s (the mp3 decodes a few milliseconds longer than the loop), pass the option it already has for that (the café clip uses `loopLen`). If `createStreetAudio` has no such option and loops the whole decoded buffer, leave it and say so in the report; do not edit `audio.js` unless the tune cannot loop at all without it (then make the smallest change and report it);
- `startSound()`: wait for `musicAudio.ready` in its own try/catch exactly like the street clip (a failure warns `cafe: tune not available` and the walk goes on without it), and `musicAudio.play()` in the same gesture as the other two;
- `silence()`, `pauseAll()`, `leaveStory()`: pause it (and null it in `leaveStory`) exactly where `streetAudio` is handled;
- `storySync()`: `if (musicAudio) musicAudio.fadeTo(g.music, 120);` next to the street line;
- the ear switch (`setEar`): do NOT add the tune there;
- `window.__cafe`: add `get music() { return musicAudio; },` next to `audio`.
Nothing else in `cafe.js` changes.

## 3. `scripts/check_story_sound.mjs` (node only)
- The helper that compares levels (`is(id, local, cafe, street)`) keeps working for the existing reports. Add a helper for `music` and these reports: unclicked, the tune is 0 on every beat; `street@0`, `street@9`, `wait@0`, `wait@30` are `MUSIC_LEVEL`; `enter@0` is `MUSIC_LEVEL`, `enter@1.25` is half of it, `enter@2.5` and `enter@6` are 0; `sit-two@5`, `switch@1`, `sit-mine@5`, `coffee@5`, `sit-again@3`, `leave@1`, `leave@7` are 0; `end@0` is 0, `end@1.5` is half of `MUSIC_END`, `end@3` and `end@60` are `MUSIC_END`.
- The sweeps that check the range 0..1 and the largest jump between neighbouring steps: include `music` in both.
- Import the two constants from `storysound.js`; no typed 0.5 or 0.25 in the reports.

## 4. `scripts/check_story_input.mjs`, section 9 only ("sound in a real browser")
The report "index.html live: street and café audio files both loaded" becomes three files: also `clips/tune.mp3`. Add one report after the press at the door in that section: `window.__cafe.music` exists and `window.__cafe.music.playing()` is true once the café sound is running. Reword the messages. Nothing else in this file.
Lease: the First Mate holds a GPU grant for you: holder `story-sound`. Before the run: `node /c/Users/johnn/personal/fleet/lease.mjs status gpu` must show holder `story-sound`; if not, STOP and report. Do not request or release it. Run only `node scripts/check_story_input.mjs > <scratchpad>/c2-input.log 2>&1`, one run at a time, and read the FAIL lines with grep. Start no other Chrome, no server, no full pytest.

## 5. `web/CREDITS.md`, `web/README.md`, `tests/test_tune.py`
- CREDITS: next to the street clip's section add a short section for the tune: made by `scripts/make_tune.py`, notes and sound made by code, no samples, no third-party material.
- README: in the part that describes the walk's sound (search for `storysound.js` or "street"), two sentences: the tune plays on the street and at the door, fades over the first 2.5 s of walking in, returns at a quarter level on the end card; the ear switch does not change it.
- `tests/test_tune.py` (no browser, no ffmpeg): (a) `web/clips/tune.mp3` exists and is under 400 000 bytes; (b) `web/clips/tune.json` has `duration_s == 19.2`; (c) load `scripts/make_tune.py` with `importlib.util` (see how `scripts/export_cafe_v5.py` loads a sibling script), call `render()`: its length is `round(44100 * 19.2)`, its peak is 0.5 within 1e-6, and two calls give identical arrays; (d) `web/cafe/storysound.js` contains `MUSIC_LEVEL` and `MUSIC_END`, and `web/cafe/cafe.js` contains `clips/tune.mp3` and `musicAudio.fadeTo(g.music`.

## verify (in this order; report each line)
1. `node scripts/check_story_sound.mjs`: exit 0, no FAIL. Quote the new reports.
2. `node scripts/check_story.mjs`, `node scripts/check_dialogue.mjs`: exit 0, no FAIL.
3. `node --check web/cafe/cafe.js`, `node --check web/cafe/storysound.js`: no error.
4. `uv run ruff check tests` and `uv run pytest -q tests/test_tune.py tests/test_pixel_cafe_site.py`: clean, passing.
5. `node scripts/check_story_input.mjs` under the lease: exit 0, no FAIL. Quote the PASS count and the section 9 lines.
6. `grep -n "musicAudio" web/cafe/cafe.js`: quote the lines.
A failing check gets 3 attempts inside your files, then STOP and report the failing lines.

expect-done: `soundAt` returns `music`; `cafe.js` plays the third clip; both checks green with the new reports; the test file passes; credits and README worded.

## Report back (short)
Each verify line with its quoted output; per file what changed; what `createStreetAudio` does about the loop length; anything that did not match the brief; anything outside your files that needs a change. No time estimates.
