objective: Build chunk story-walk-C24 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): a paper receipt with both percentages comes up when the cup is handed over at the counter, and the end card becomes the same receipt, big, over a dimmed street.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push, do NOT touch `tasks/story-walk/PLAN.md` or `ARCHITECTURE.md`. Never run `python3` (use `uv run ...`). No long-lived server. Before adding a new function or const name to a file, grep that file for the name; if it exists, STOP and report. Line numbers below are from before chunk C23 landed: find things by name.

## Facts
- `web/cafe/dialogue-data.js`: `scriptNumbers(clip)` gives `{ two, one }` (68 and 11 with `web/clips/cafe_v5.json`); `fillScript(clip)` fills `{two}` and `{one}` in each line's `who`, `text`, `sub`. `SCRIPT.coffee.lines` is one `think` at 0.5 s; `SCRIPT.end.lines` is empty. Kinds today: `title`, `think`, `phone`, `say`.
- `web/cafe/acts.js`: `HANDOVER.give` is 6.3 (the cup reaches the visitor's hand on the 12 s `coffee` beat); `handAt('coffee', …)` is `cup` from then on.
- `web/cafe/storyui.js`: the end card is `.story-end` (markup with `.story-end-line`, `.story-end-links`, `button.story-again`), shown by `endShown = b.id === 'end' && (reducedMotion || state.local >= END_CARD_S)`; constants `RESULT_LINE` (a typed sentence with 68% and 11%), `REPO_URL`, `WRITEUP_URL`. `createStorySteps` (the no-WebGL fallback) prints `RESULT_LINE` and both links.
- `web/style.css`: `.story-end*`, `.story-again` rules (search "end card"), phone overrides inside `@media (max-width: 600px)`.
- `scripts/check_story_input.mjs` section "7b. end card" asserts `.story-end-line` matches `/68%/` and `/11%/` and that there are two links, the first to `details.html`. `scripts/record_story.mjs` waits for `.story-end`.
- Pages load fonts through ONE Google Fonts `<link>` each (`web/index.html`, `web/cafe.html`); `tests/test_story_ui.py::test_pages_load_the_toy_font_once` wants exactly one such line with "Fredoka" in it.

## The look (visual reference: the approved mock-up; these are its values)
Paper `#fdfbf5`, ink `#23201c`, font `"Courier Prime", "Courier New", monospace`, line height 1.45; shop name bold, centred, letter-spacing .1em; dashed rules (`border-top: 2px dashed #23201c`); rows are flex, label left and number right, bold; centred small lines; a zigzag torn bottom edge:
`clip-path: polygon(0 0, 100% 0, 100% 96%, 94% 100%, 88% 96%, 82% 100%, 76% 96%, 70% 100%, 64% 96%, 58% 100%, 52% 96%, 46% 100%, 40% 96%, 34% 100%, 28% 96%, 22% 100%, 16% 96%, 10% 100%, 4% 96%, 0 100%);`
shadow `0 10px 24px rgba(0,0,0,.5)` (on a wrapper, since clip-path cuts shadows: use `filter: drop-shadow(0 10px 18px rgba(0,0,0,.5))` on the wrapper). Small receipt tilted `rotate(4deg)`, big one `rotate(-2deg)`. Bars on the big one: track `#d9d2c4`, fill `#23201c`, 12 px high, width = the percentage. "walk in again" on the big one is a bordered block (`border: 3px solid #23201c`, bold, centred).

## Edits

### 1. `web/index.html` and `web/cafe.html`
The one Google Fonts link also loads Courier Prime: add `&family=Courier+Prime:wght@400;700` to the existing URL (keep one `<link>` line, keep Fredoka in it).

### 2. `web/cafe/dialogue-data.js`
- `export const RECEIPT_HOLD_S = 4.6; // a receipt stays this long unless a press puts it away`.
- The receipt's printed words, one place for both receipts (Johnny edits them in C27):
```js
// The words printed on the receipt (the small one at the counter, the big one at the end). The two numbers are never here: scriptNumbers(clip).
export const RECEIPT = { head: 'THE CAFÉ', item: '1 coffee', visit: '1 coffee · 1 visit', note: 'sounds found', two: 'two ears', one: 'one ear', foot: 'same café, same model', again: 'walk in again', code: 'the code' };
```
- Constructor: `const receipt = (at) => ({ at, kind: 'receipt', who: null, text: 'Two ears {two}%. One ear {one}%.', sub: null });` with a comment (a paper receipt on screen, appears whole, a press puts it away; `text` is what a screen reader and the no-WebGL list get).
- `SCRIPT.coffee.lines` gets a second line: `receipt(6.4)` (just after `HANDOVER.give`; write the 6.4 with a comment that names HANDOVER.give 6.3, do not import acts.js for it unless the file already does).
- `holdTime`: `if (line.kind === 'receipt') return RECEIPT_HOLD_S;`. Header comment: name the kind.

### 3. `web/cafe/storyui.js`
- Import `RECEIPT, scriptNumbers` from dialogue-data.js. Delete `RESULT_LINE` and its comment. Keep `REPO_URL`. Keep `WRITEUP_URL` only for `createStorySteps` (chunk C26 removes it).
- A helper that returns the inner HTML of a receipt: `slipHtml(n, big)` with `n = scriptNumbers(clip)`: `<b class="story-slip-head">`, `<em>` item (small) or visit (big), `<hr>`, small only: `<em>` note; row two (`<div class="story-slip-row"><span>label</span><span>NN%</span></div>`), big only: `<div class="story-slip-bar"><span style="width:NN%"></span></div>`; row one, big only its bar; `<hr>`; `<em>` foot. All words from `RECEIPT`, numbers from `n`. If `clip` is missing, `n` is null and both receipts stay hidden.
- The counter receipt: new element in the story layer, after `.story-talk`: `<div class="story-receipt" hidden aria-hidden="true"><div class="story-slip"></div></div>`. In `renderDialogue`: `receipt.hidden = v.kind !== 'receipt'`; fill `.story-slip` once (first time it shows) and set `data-line` on `.story-receipt` to `v.text` (the filled sentence). The aria-live line already says `v.text`.
- The end card becomes the big receipt. New markup, same outer class so the checks and the recorder find it:
```html
<div class="story-end" hidden>
  <div class="story-end-dim"></div>
  <div class="story-end-slip"><div class="story-slip big"> …slipHtml(n, true)… <button type="button" class="story-again">walk in again</button><p class="story-end-links"><a href="REPO_URL" target="_blank" rel="noopener">the code</a></p></div></div>
</div>
```
  "walk in again" and "the code" come from `RECEIPT.again` / `RECEIPT.code`. No write-up link here. The show/hide logic (`endShown`, the `.on` class, `againB`) stays as it is.
- `createStorySteps`: replace the `RESULT_LINE` paragraph with `<p class="story-end-line">` holding the filled receipt sentence (`fillScript(clip)` coffee receipt line's `text`); skip the paragraph when there is no clip. The receipt line itself is listed among the steps like any other line. The two links stay there for now.

### 4. `web/style.css`
- Replace the old `.story-end`, `.story-end-line`, `.story-end-links`, `.story-again` rules (and their phone overrides) with:
  - `.story-end { position:absolute; inset:0; opacity:0; transition:opacity .6s ease; }` `.story-end.on { opacity:1; }` `.story-end[hidden] { display:none; }` reduced motion: `transition:none`.
  - `.story-end-dim { position:absolute; inset:0; background:rgba(20,16,13,.55); }`
  - `.story-end-slip { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%) rotate(-2deg); width:min(420px, calc(100% - 48px)); filter:drop-shadow(0 10px 18px rgba(0,0,0,.5)); }`
  - `.story-slip` (the paper, per "The look"): padding `22px 20px 34px`, font-size 17px; `.story-slip.big` font-size `clamp(17px, 2.2vw, 21px)`; `.story-slip-head` 1.2em; `.story-slip-row` flex, bold, 1.25em; `.story-slip-bar` and its `span`; `.story-slip em` centred, not italic; `.story-slip hr`.
  - `.story-again`: the bordered block of the look, full width of the paper, `min-height:48px`, `font: 700 1em` the receipt font, background transparent, ink colour, `cursor:pointer`, margin-top 12px. `.story-end-links` centred, margin-top 10px; its link in ink colour, underlined, `padding:8px 4px`, font-size at least 16px.
  - `.story-receipt { position:absolute; left:6%; top:16%; width:min(280px, 30%); transform:rotate(4deg); transform-origin:50% 0; filter:drop-shadow(0 10px 18px rgba(0,0,0,.5)); pointer-events:none !important; }` `.story-receipt[hidden] { display:none !important; }` and a short entry: `@keyframes story-slip-in { from { transform:translateY(40px) rotate(8deg); opacity:0; } }` applied to `.story-receipt` for .35 s ease-out; none under `prefers-reduced-motion`.
  - Inside the existing `@media (max-width: 600px)` story block: `.story-receipt { left:50%; top:132px; width:min(240px, 64%); margin-left:calc(min(240px, 64%) / -2); }`, `.story-end-slip { width:calc(100% - 40px); }`.
- No text under 14 px anywhere on the receipts. Keep `.story-steps*` rules; `.story-steps-end .story-end-line` keeps a readable light colour on the dark fallback page (it used the stage text colour before: check it is still readable, 16px or more).

### 5. Checks
- `scripts/check_dialogue.mjs`: kinds allowlist gets `'receipt'`. New block "the receipt fits in the coffee beat": `SCRIPT.coffee.lines` is `think` then `receipt`; the receipt's `at` is at or after `HANDOVER.give` (import it from acts.js) and under `HANDOVER.give + 0.5`; the think line has closed before the receipt opens (`at + typeTime + holdTime <= receipt.at`); the receipt closes (`at + RECEIPT_HOLD_S`) at or before the beat's 12 s; untouched `dialogueAt` at coffee local 8 shows kind `receipt` with `text === 'Two ears 68%. One ear 11%.'` when the script is filled from the real clip, and a press there closes it without leaving the beat (`action === null` … then with no line left the next press gives `'next'`). `RECEIPT` has no digit and no `%` in any value. If the existing "SCRIPT holds no typed percentage and no number" assertion trips on `{two}`/`{one}`, it should not (they are tokens): if it does, STOP and report.
- `scripts/check_story_input.mjs`:
  - `box()` learns `receipt`: when `.story-receipt` is visible return `{ kind: 'receipt', text: <its data-line> }`; `sameLine` accepts `receipt` by kind and text.
  - Layout sweep: add `.story-receipt` and `.story-end-slip` to the first selector list (inside the window) and `.story-slip-row, .story-slip em, .story-slip-head` to the font-size list; add: the visible `.story-receipt` box does not overlap `.story-obj`, `.story-ctrls` or any visible `.cafe-em` (the ear meters) at 390 and 1280.
  - Section "7b. end card": instead of `.story-end-line` regexes: the two `.story-end .story-slip-row` texts end with `${n.two}%` and `${n.one}%` (`n = DLG.scriptNumbers(clip json)`); the two `.story-slip-bar > span` have inline widths `${n.two}%` and `${n.one}%`; exactly ONE link in `.story-end-links`, href `https://github.com/JohnFok119/second-ear`, target `_blank`, rel with `noopener`; no element in `.story-end` links to `details.html`; "walk in again" (`.story-again`) still restarts on the street and the card is gone.
- `scripts/cdp_shot.mjs` (and any check that waits for the font with `document.fonts.load`): also wait for `700 16px "Courier Prime"` so stills never show the fallback font. Find the existing Fredoka wait and add to it.
- If an existing assertion fails only because the end card's inner markup or the coffee line count changed, update it and list it. Any other failure: 3 attempts inside the files named, then STOP and report.

### 6. Tests and docs
- `tests/test_story_ui.py`: storyui needles get `"story-receipt"`, `"story-slip"`, `"scriptNumbers"`; add an assertion that `"RESULT_LINE"` and `"68%"` are NOT in storyui.js; CSS needles get `".story-slip"`, `".story-receipt"`; `test_pages_load_the_toy_font_once` also wants `"Courier+Prime"` in the one link.
- `web/README.md`: the sentence about the end card (search "The write-up") becomes: the walk ends on a receipt with both numbers, "walk in again" and "the code"; and one sentence on the counter receipt. Leave other `details.html` mentions for chunk C26.

## Headless Chrome and the GPU lease
Chrome jobs need the gpu lease, holder `story-walk-C24`, and other ships use it tonight. Round 1: do every edit and every node-only check and ruff, then STOP and report (do not request the lease, start no Chrome, run no pytest). The First Mate gets the lease and sends you a message for round 2: the steps marked (lease) and the outputs, one Chrome job at a time, generous timeouts (the laptop runs on limited power). Do not release the lease.

## Outputs: stills
Folder `docs/research/story-walk/c24/`, `uv run python scripts/capture_pixel_cafe.py --story --beat <id> --u <u> --size <desktop|p390> --out <file>` (must print `errors=0`), each `<stem>-desktop.png` and `<stem>-p390.png`:

| stem | beat | u | shows |
|---|---|---|---|
| coffee-talk | coffee | 0.3 | the think line, no receipt, no hand |
| coffee-receipt | coffee | 0.56 | receipt just in, cup in hand at the counter |
| coffee-receipt-walk | coffee | 0.8 | receipt still up on the walk back |
| coffee-after | coffee | 0.96 | receipt gone |
| end-receipt | end | 0.2 | the big receipt over the dimmed street |

Look at coffee-receipt-desktop, coffee-receipt-p390, end-receipt-desktop and end-receipt-p390 yourself and say plainly: is every word readable, is the font the receipt font (not a fallback serif), does the receipt overlap the cup hand, the chips, the objective or the ear meters, is anything cut off.

## verify (in this order; report each line)
1. `node scripts/check_dialogue.mjs`, `check_story.mjs`, `check_story_sound.mjs`, `check_path.mjs`, `check_hand.mjs`: exit 0, no FAIL.
2. `uv run ruff check .` clean.
3. (lease) `node scripts/check_story_input.mjs`: exit 0, no FAIL.
4. (lease) `uv run pytest -q`: all pass; quote the last line.
5. (lease) the 10 stills exist, each capture printed `errors=0`.

expect-done: 2 html files, dialogue-data.js, storyui.js, style.css, 3 scripts, 1 test file, README edited; node checks green; then browser check, pytest and 10 stills under the lease.

## Report back (short)
Each verify line; files changed; every expected value you updated in a check (old, new); what the four stills show; anything that did not match the brief; what is left if you stopped for the lease. No time estimates.
