objective: Build chunk story-walk-C30 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): Johnny's new words go into the walk's script, and the receipt at the counter goes (both numbers are shown only on the end card).

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push. Never run `python3`. Start no Chrome, no server, no pytest (they need a lease the First Mate holds). Find things by name, line numbers may have moved.

Other crew are editing other files in this same folder right now. Touch ONLY these six files: `web/cafe/dialogue-data.js`, `web/cafe/storyui.js`, `web/style.css`, `scripts/check_dialogue.mjs`, `scripts/check_story_input.mjs`, `tests/test_story_ui.py`. Anything else that seems to need a change: report it, do not edit it. Throwaway files go in `C:\Users\johnn\AppData\Local\Temp\claude\58d8f20992bec8f2\dc3413ac-394d-461f-b987-dd506e503f2b\scratchpad`, never in the repo.

Johnny, review of 2026-12-10, on the counter receipt: "No, this is all deferred to the end of the walk remember?"

## 1. `web/cafe/dialogue-data.js`

### 1a. A think line may carry its own hold
- `const think = (at, text, hold = HOLD_S) => ({ at, kind: 'think', who: 'Me', text, sub: null, hold });`
- `holdTime`: a `think` line returns `line.hold ?? HOLD_S`. Other kinds unchanged.
- Comment above `think`: a line's own hold (seconds it stays after its typing) is given where a beat is too short for the usual 4.5 s.

### 1b. The words (exact text, exact numbers)
```
'street': title(0, 'Second Ear', 'A walk to a café', null, 'sign'),   // unchanged
          think(3.2, "Hello! I'm Johnny and I was born deaf in my left ear.", 1.7),
          think(6.3, 'Come with me to learn about my experience as a half deaf person.', 2.0),
'sit-two': think(0.5, "Right now, what you're hearing is a person with two ears.", 1.9),
           think(4.0, 'I can distinguish direction easily.', 2.0),
'sit-mine': think(4, "I hear a voice, but I can't judge direction or make out any of the words."),
'coffee': think(0.5, "A noise behind me. Or beside me? I can't tell."),   // unchanged, now the beat's only line
'sit-again': think(0.2, 'With the right environment, I can hear everything,', 1.4),
             think(2.95, 'but I just struggle a lot more than others with direction/volume/recognition.', 1.5),
```
`wait`, `enter`, `switch`, `leave`, `end`: unchanged. `MAX_CHARS` stays 90, `TYPE_CPS` stays 38.

### 1c. The receipt line kind goes
- Delete the `receipt` factory, its two comment lines, `RECEIPT_HOLD_S`, the `receipt` branch of `holdTime`, and the `receipt(6.4)` line of `coffee`.
- `dialoguePress`: delete `waits` and the `anchored` rule; the line becomes `if (d.k < lines.length) return { d: { ...d, shown: { k: d.k, age: 0 } }, action: null };`. Bring the comment above the function back to: one press = one step; still typing: finish the typing; otherwise close the line and open the beat's next line at once; no line left: `action` is 'next'.
- `RECEIPT`: the comment says the words printed on the big receipt of the end card. Delete the keys only the small receipt used (`item`, `note`) after checking with grep that nothing else in `web/` reads `RECEIPT.item` or `RECEIPT.note`.
- Add: `export const resultText = (n) => \`Two ears ${n.two}%. One ear ${n.one}%.\`; // the two numbers as one sentence (the no-WebGL page); n = scriptNumbers(clip)`
- Header comment of the file and the comment above `SCRIPT`: no `receipt` kind any more; {two}/{one} are still filled by `fillScript` (keep `fillScript` and `scriptNumbers` as they are).

## 2. `web/cafe/storyui.js`
- The import from `dialogue-data.js`: add `resultText`.
- `slipHtml(n, big)`: only the big receipt is left. Make it `slipHtml(n)` returning exactly what `slipHtml(n, true)` returned before; update its one caller and its comment.
- Delete the counter receipt: the `<div class="story-receipt" ...>` element in the template, the `receipt` and `receiptSlip` constants, and the block in the render function that shows/hides and fills it (`receipt.hidden = ...` through the end of its `if`). If other lines in the file read `receipt` or `v.kind === 'receipt'`, remove those uses too and name them in the report.
- `createStorySteps`: in the `story-steps-end` block, before the links paragraph, when `clip` is given, add `<p class="story-steps-result">` holding `resultText(scriptNumbers(clip))`. Set it with `textContent` (build the element, do not put the sentence in `innerHTML`). Without a clip: no such paragraph. Update the comment above the function.
- No typed number may appear in this file (a test asserts `"68%" not in src` and `"RESULT_LINE" not in src`).

## 3. `web/style.css`
- Delete every `.story-receipt` rule (the base rule, the `[hidden]` rule, the `.story-receipt { animation:none; }` part of the reduced-motion line: keep that line's `.story-end` part, and the rule inside `@media (max-width: 600px)`). If a `@keyframes` is used only by `.story-receipt`, delete it too. Keep every `.story-slip` and `.story-end` rule.
- The comment above the receipts block: one receipt now, the end card.
- `.cafe-stage .story-talk-text`: add `overflow-wrap:anywhere;` (the long token "direction/volume/recognition." must wrap inside the box at 390 px).
- If `.story-steps-end p` or similar already styles paragraphs in that block, nothing more; otherwise add `.story-steps-result { margin:0 0 6px; }`.

## 4. `scripts/check_dialogue.mjs`
Bring the check in line with the new script. Rules about anything else are not weakened. Exactly:
- The kinds list: `['think', 'phone', 'title', 'say']`.
- Replace the "closing line" report by: `sit-again` has exactly two lines with exactly the two texts of 1b.
- Add one report: the texts of `street` (lines 1 and 2), `sit-two` (both) and `sit-mine` are exactly those of 1b.
- The sit-two report: `freeFrom` is computed from the LAST line of `sit-two` (at + typeTime + holdTime) and must be `<= 7`; `script['sit-two'].lines.length === 2`; the rest of that report unchanged.
- Delete the two blocks "the receipt at the counter" and "the receipt waits for the cup". In their place one block with these reports: (a) `coffee` has exactly one line, a `think`, and it has closed (at + typeTime + holdTime) at or before `HANDOVER.give` (the talk box and the cup hand are never up together); (b) no line of any beat has kind `receipt` and none has an `anchored` field; `D.RECEIPT_HOLD_S === undefined`; (c) `Object.values(D.RECEIPT)` hold no `%` and no two-digit number (keep the existing rule, reworded if needed); (d) `D.resultText(D.scriptNumbers(clip)) === 'Two ears 68%. One ear 11%.'`.
- The message that says the numbers "come with the receipt of story-walk-C24": reword to "they are on the end card, from the clip".
- Add a block "holds": every `think` line has a numeric `hold` with `1.4 <= hold <= D.HOLD_S`; `holdTime(line) === line.hold`; and for every `think` line the reading rate `text.length / (typeTime(line) + line.hold)` is at most 23 letters per second. Print the fastest line and its rate in the message.
- Any other assertion that fails only because a beat now has a different number of lines (for example a press count on `coffee`, a "Stay on sit-two: its line shows once" message): adapt it to the new script without loosening what it proves, and list each one in your report with before and after.

## 5. `scripts/check_story_input.mjs` (you cannot run it: it starts Chrome. Edit with care; `node --check` it.)
- `DOM_BOX`: delete the `.story-receipt` line. `sameLine`: delete the `l.kind === 'receipt' ? true :` case.
- The overlap section: delete the two lines that read `.story-receipt` (`const slip = ...` and its `check('receipt', ...)`).
- Section 10 (no WebGL): `rsent` becomes `DLG.resultText(DLG.scriptNumbers(<the clip>))`. The clip JSON is read once at the top of the file inside the `SCRIPT` line: give it a name (`const CLIP = JSON.parse(...)`) and reuse it. The report stays: the sentence is printed exactly once on the page. Reword its message from "the receipt sentence" to "the result sentence".
- Section 11d (Pause stops timed content): keep the "Bye!" part. Delete the coffee/receipt part: from `await parkAt('coffee');` through the report "access: Play, the receipt goes away within 6 s". Keep whatever follows it (`await act({ type: 'pause' });` and the closing brace). The header comment of section 11 or of the file, if it says Pause holds the receipt: reword to the bubble only.
- Search the file for every other `receipt`, `RECEIPT_HOLD_S`, `anchored`, `6.4`, and for assertions that hard-code the old texts ("Come with me.", "Same café", "Two ears. I can tell") or a line count of a beat. Fix each to the new script (texts come from `SCRIPT`, numbers from `DLG`), and list them in the report. The end-card assertions (rows end with the clip numbers, one link) stay untouched.

## 6. `tests/test_story_ui.py`
- `test_storyui_has_the_story_strings`: remove `"story-receipt"` from the needles; add `"resultText"` and `"story-steps-result"`; add `assert "story-receipt" not in src`. The assertion `"Come with me." in dialogue-data.js` becomes `"Come with me to learn about my experience" in ...`; the matching `not in src` assertion follows it.
- `test_story_css_block_and_old_strings`: remove `".story-receipt"` from the needles; add `assert ".story-receipt" not in css`.
- Any other assertion in this file about the receipt at the counter or the old words: fix the same way and list it.

## verify (in this order; report each line)
1. `node scripts/check_dialogue.mjs`: exit 0, no FAIL. Quote the lines of the new reports (words, coffee, holds).
2. `node scripts/check_story.mjs`, `node scripts/check_story_sound.mjs`: exit 0, no FAIL (if one of them starts Chrome, do not run it and say so).
3. `node --check scripts/check_story_input.mjs` and `node --check web/cafe/storyui.js`: no error.
4. `grep -rn -i "receipt" web/cafe web/style.css scripts/check_dialogue.mjs scripts/check_story_input.mjs tests/test_story_ui.py`: every hit is about the end card (the big receipt, `RECEIPT` words, `.story-slip`), none about a counter receipt, a `receipt` line kind or `.story-receipt` (the two `not in` asserts of the test are fine). Quote the output.
5. `uv run ruff check tests/test_story_ui.py`: clean.
A failing check gets 3 attempts inside the six files, then STOP and report. A timing rule that fails with the numbers of 1b: STOP and report the numbers, do not change the words or the times.

expect-done: six files edited; check_dialogue green with the new reports; syntax checks clean; grep shows only end-card hits.

## Report back (short)
Each verify line with its quoted output; per file what changed; every adapted assertion (before, after); anything that did not match the brief; anything outside the six files that needs a change. No time estimates.
