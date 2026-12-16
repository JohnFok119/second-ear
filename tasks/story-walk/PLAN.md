# Story walk: plan

Design: `ARCHITECTURE.md` in this folder. Status: **approved by Johnny 2026-11-25 ("I approve the build"), to be
built unattended by a fresh session.** Review page (history of the questions): `.lavish/story-walk/index.html`.

## Start here after /clear (written 2026-12-11, after Johnny's first look at the live site)
- **Johnny on the live site, 2026-12-11 (chat).** Seven points. Three are built on the branch `story-fixes`
  (76d739e, 5880606, ec28813; chunks C35 to C37 below): a loading card with no buttons, a larger tap chip at the
  door, Pause holds the people outside in place. Checks: node checks green, browser check 281 PASS, pytest 311
  passed, 1 xfailed. Stills: `docs/research/story-walk/c35/`. **Merged and live, 2026-12-11:** Johnny in chat:
  "go"; `story-fixes` merged into `main` (585768d, no fast forward) and pushed; the `pages` and `ci` runs passed; the
  live site serves the loading card, the larger chip and the new street clock.
- **Open, his words:** "can we add a little cutsey music during the intro before we get into the cafe?"; "when i
  enter, theres no hello, sam just immediately start talking"; "the audio keeps going when we say bye and the
  conversation doesnt seem to flow like na actual conversation"; "can we add a little cutesey higher pitch so it
  doesnt sound like normal audio?". Cause of the three voice points: Sam's voice is an audiobook reader (LibriSpeech)
  mixed into the one clip `cafe_v5.mp3`, talking from 0.3 s to 71.2 s. They need a new clip (C38 below): his
  decisions first, then a plan page. **Built as its own task, `tasks/story-sound/` (chunks story-sound-C1 to C8),
  merged into `main` (e64d37d, no fast forward) and pushed on Johnny's "go", 2026-12-11.**

## Earlier start note (written 2026-12-11, after Johnny's review of the final page)
- **Johnny's review, 2026-12-10** (final page, Lavish session 0fdfc9cac4abe3bd, ended by him). Step 3 "keep", step 10
  "good". His changes: new words for street, sit-two, sit-mine, sit-again (in the chunk lines C30); no receipt at the
  counter ("this is all deferred to the end of the walk"); ball hands, no fingers, in all three hand modes; "my body
  clips right through some of the counter"; delete the old viewer's scripts; the branch: "B: merge to main, the site
  goes live".
- **Done 2026-12-11:** story-walk-C30 to C33 built by Sonnet crew, checked and committed (f325859, d08ffc2, cae0a5b,
  cd25dff); C34: docs, final stills, sheets and both recordings re-shot. Checks: node checks green, browser check
  273 PASS, pytest 310 passed, 1 xfailed. C22 to C29 are ticked on his review (C24's counter receipt went in C30).
  As built: `ARCHITECTURE.md`, "As built in story-walk-C30 to C33". Stills of the changes: `docs/research/story-walk/c30/`.
- **Merged and live, 2026-12-11.** Johnny in chat: "go merge". `story-walk` merged into `main` (51343c2, no fast
  forward) and pushed; the `pages` and `ci` runs passed; https://johnfok119.github.io/second-ear/ serves the new
  words and the ball hand, and `main.js` answers 404. The task is finished; what follows is the note as it stood
  before the merge.
- **Before the merge: his go in chat for the merge to `main` and the push** (the page answer "B" came through a tool, not
  first-hand; a push to `main` that touches `web/` puts the site live through `pages.yml`). Open for him: the second
  `sit-again` line reads at 22.4 letters per second (fast); a shorter line would fix it. story-walk-C12 (the pull
  request) is replaced by the merge once he says go.
- **How a chunk is run** (unchanged): Sonnet crew through `crew-dispatch`; crew does edits and node-only checks; Chrome
  jobs only under the gpu lease (`fleet\lease.mjs`, release at once); the First Mate looks at the stills and runs
  `uv run pytest -q` before the commit.

## Older start note (written 2026-12-02, midday, after the extra work and the final media)
- **Where it stands:** C22 to C26, C28 and C29 are built and committed on `story-walk`, none ticked, nothing pushed.
  The final media of C27 is re-shot (`docs/research/story-walk/final/`: 20 stills, 2 sheets, 2 recordings) and the
  final page is rebuilt (`.lavish/story-walk/final/index.html`, Lavish session 0fdfc9cac4abe3bd, link
  `http://localhost:4387/session/0fdfc9cac4abe3bd`; no poll is running: poll when he says he has looked).
- **Next: Johnny’s review** (his word, 2026-12-02: "I will review later"). On the page he can comment on each beat and
  answer three things that are his: the word edits (C27), the old viewer’s scripts (delete or keep), where the branch
  goes (Q1 in `BLOCKED.md`; C12’s pull request stays parked until then).
- **Then:** his word edits go into `SCRIPT` and `RECEIPT` (`web/cafe/dialogue-data.js`), `check_dialogue.mjs` must still
  pass, and the stills that show a changed line are re-shot (commands: the *Built* line under C27). On his OK: tick C22
  to C29 and C27.
- **How a chunk was run** (keep doing it): Sonnet crew through `crew-dispatch`; the crew does edits and node-only checks,
  Chrome jobs only under the gpu lease (`fleetlease.mjs`, release at once); the First Mate looks at the stills and runs
  `uv run pytest -q` before the commit.
- **Also waiting: Johnny's look at story-walk-C22** (the chalk sign and the title): built 2026-11-30, checks and pytest green
  (310 passed, 1 xfailed), not ticked. Sheets: `docs/research/story-walk/c22/sheet-desktop.png` and `sheet-p390.png`
  (top row the pixel-only sign, bottom row the crisp face on phones). As built: `ARCHITECTURE.md`, "As built in
  story-walk-C22". On his OK: tick C22, then build story-walk-C23. Still open, Johnny's call: where the branch goes
  (A push + PR, B merge to main = site goes live, C stay local).
- **From C21 on the build goes to Sonnet crew** through the `crew-dispatch` gate; the First Mate decides, briefs,
  verifies and keeps the looks (the Admiral, 2026-11-28: C20 was edited by the First Mate itself, against `plan-build`).
- C21 to C27 in order, each closed by Johnny's look.
  His go for the build: 2026-11-28 ("now that we have the whole plan /clear then begin").
- **Read first:** `ARCHITECTURE.md`, section "Story-game text", subsection "Changes decided 2026-11-28" (it wins over the
  older text below it). Visual reference: `.lavish/story-walk/look/index.html`, round 2, sections 2 and 3; the mock-up
  CSS of the chosen box is in that page (`[data-look="toy"]` rules).
- **Decided** (his words are under "Captain" below): the box is **B2, toy**; messages on the phone at the door; words on
  things (chalk sign, receipt); the door waits for a press; no tip, no counter, no fact cards; **no notebook** (the site
  is only the walk); ending E1 (the receipt fills the screen). "Look A" of 2026-11-26 no longer stands.
- **Done:** C18 and C19 ticked. Three scene fixes on 2026-11-28 (decbc86; stills in `docs/research/story-walk/c19-fixes/`):
  the wave hand has nails and knuckles, the visitor's seat has a chair, the café's neighbours are drawn in the walk.
- **The code as C23 finds it:** everything on screen reads the `--toy-*` tokens on `.story-mode` (`web/style.css`);
  a `title` line can carry `art` (`'ears'` on the switch) or `land` (`'sign'`: the street title flies to the chalk sign,
  `storyui.js` `placeSign`); the sign is `CHALK_SIGN` in `layout.js`, built in `outdoor.js` for the walk only, with a crisp
  DOM copy of its face under 600 px (`placeSignFace`); `capture_pixel_cafe.py --story` shoots stills,
  `record_story.mjs <desktop|phone> <out> [seconds]` records. The end card is the old one in the toy skin (C24).
- **Johnny is aboard.** Each chunk ends with his look: stills in chat, or a Lavish page when he needs to compare or
  choose; wait for his OK before the next chunk. He finds long review pages hard to scroll (finished rounds do not
  fold; relayed to the Admiral on 2026-11-28): keep a page short and fold answered parts by hand.
- If a Lavish poll is killed (low memory), his answers can land in the session record without reaching the session: read
  `sessions.<id>.chat` in `~/.lavish-axi/state.json` (it happened on 2026-11-28).
- All commits are local. **No push and no pull request** until he answers Q1 in `BLOCKED.md`.
- Every headless Chrome run is muted and takes a GPU lease (`fleet\lease.mjs`). Free memory is short on this laptop:
  background jobs (a preview server, a Lavish poll) get stopped when the session sits idle, and are restarted only
  when he asks. Show him stills; start a no-store server on a fresh port when he wants the live page.
- State at this note: HEAD has C1 to C9 and C13 to C20 built, `uv run pytest -q` 308 passed, 1 xfailed (about 7 min; the 14 story, hand and dialogue tests were run again after the review fixes).
  The final stills, both recordings and `.lavish/story-walk/final/` predate C16 and are stale; they are re-shot in C27.

## Autonomy
- scope: `personal\second-ear` only; branch `story-walk` off `cafe-clarity`; never main
- standing go: commit after each verified chunk, push the branch, open a PR; no merge, no deploy
- models: First Mate = the model the ship is launched with (Johnny's call at launch); crew Sonnet, Haiku for
  mechanical work; Fable for crew: never. (First Mate's assumption, copied from the pixel-cafe contract; Johnny
  has not restated it for this run.)
- downloads: CC0 3D model packs from kenney.nl, quaternius.com, poly.pizza only (licence checked per file,
  standing decision 2026-11-15); sound only from clips already in `data/fsd50k`; nothing else
- cloud: not for this run; no Colab. GPU: headless Chrome rendering for captures (Johnny via the Admiral, 2026-11-25) and
  inference of the two existing models on the new longer café clip (Johnny, 2026-11-25, story-walk-C13); no training; lease per PROTOCOL.md
- stop when: story-walk-C1 to C9, C12 and C18 to C27 ticked AND `uv run pytest -q` passes AND `docs/research/story-walk/`
  holds a desktop and a 390 px still of every beat
- fonts (added 2026-11-26, First Mate's default, Johnny can overrule): "Pixelify Sans" through one Google Fonts `<link>`;
  no font file is downloaded into the repo
- caps: 3 attempts per failing check, then park it in `BLOCKED.md` (this folder) and move on; lookout burn limit applies
- ping me for: done; blocked with no other work left; the Checkpoint A page (a milestone, not a stop)
- milestones: Checkpoint A media-review page after C6; stills + one screen recording in `docs/research/story-walk/`

## Captain, 2026-11-25
- The site is one walk through the café story, seen through Johnny's eyes. No scrolling text. Reference for
  the idea: basement.studio.
- Starts outside, walks in, sits with two ears, switches to one, coffee, sits again, leaves. Plays by itself;
  click or scroll moves it on; the visitor can stay seated. About 60 to 90 s untouched.
- After leaving: walk off along the other street, not the one you arrived on; "Walk in again" brings the visitor
  back in from that side (confirmed on the Lavish page).
- No clickable things; the walk is enough. The result line and links go on the end card.
- Hear the street on the way; sound marks (where each sound comes from) from the café door onward; wave hello to
  the friend, sit, talk; very simple text on screen; switch to one ear; coffee; back.
- **Intro (last word, chat):** the page opens already walking to the coffee shop, no start screen. If the visitor
  has not clicked "Continue" by the time we reach the door, we stand outside the café and scroll on our phone
  (a first-person hand holding a phone) until they do.
- **Sound marks: option B.** Marks are the model's guesses (two-ear model with two ears, right-ear model with my
  ear), true places as faint rings.
- **"Make sure you make the outside environment pretty."** The street and café front are a first-class part of
  the build, not a backdrop (story-walk-C3).
- Build approved; Johnny is away; fresh context.

## Captain, 2026-11-25 (aboard)
- Mute every headless Chrome run (`--mute-audio`): he was hearing the café through his speakers while listening to music.

- Feedback on the build (aboard, 2026-11-25): "looks pretty good right now". (1) The first-person hand clips through the phone and
  the coffee cup. (2) At the switch to my ear he cannot tell what changes in what we hear; the visual indicator says too little.
  (3) The person in front repeats their audio (the 30 s clip loops); wants something better. (4) Leaving snaps to the sidewalk
  and street B is not built: **go back the way we came** (street A). This replaces "walk off along the other street".

- Answers (aboard, 2026-11-25): (2) ear meters + before/after on the voice: words he cannot hear are scribbled/blurred,
  and the sound boxes darken/blur with my ear. He asked whether it works dynamically while walking in the café and outside.
  (3) a longer café clip (about 75 s) so nobody repeats; both models re-run on it.

- Second review (aboard, 2026-11-26, after walking the landing page on localhost; he set the session to Fable himself with /model,
  which answers Q2: First Mate model is his call; crew stay Sonnet/Haiku): (1) phone hand makes no sense: four fingers on the
  right of the phone, reads as two hands; (2) the text prompts are too plain: he wants the gallery reference sites pulled up
  to review; (3) "write up is dogshit" (details.html); (4) the hand holding the coffee is backwards; (5) the walk must carry
  on without a click too (this replaces "wait at the door until Continue"), and the sound boxes still say left/right the same
  when he turns his head: check and fix; (6) he will find better UI/UX references himself for the text box and for how the
  project is presented. **Text box and write-up redesign wait for his references.**
- Third review (aboard, 2026-11-26): (1) "We still haven't fixed the finger holding the phone issue", screenshot in his Slack
  self-DM. Finding: the screenshot is the pre-C16 drawing (mirror of the current build; his tab was never reloaded, the
  preview server had been stopped for low memory). Open: he confirms the current hand or says what is still wrong; First
  Mate's view: thumb too long. (2) The text prompts: "I want it to flow and interact like a video game", popups "like in a
  story game where there's dialogue or important information being displayed", and the visitor keeps "some agency in how
  fast they progress". He wants the plan fully discussed on a Lavish page, broken down, then built phase by phase.
  Page: `.lavish/story-walk/dialogue/index.html` (round 1, session e912445120ac0561). Nothing of C18 is built until he answers there.
- His answers on that page (2026-11-26, then he ended the session): look **A, pixel box**; pace **"Wait a bit, then go"**
  (no Auto switch ticked, typing effect kept, "keep the row of dots" left unticked); the box carries **his inner voice and
  the facts only**, overheard speech stays in the floating bubbles; the write-up becomes **a results screen plus a
  notebook**; phone hand: **"Shorten the thumb to mid screen, then show me"**; phases: **"Yes, go phase by phase in this
  order"**, with the note "write up the plan, I'll /clear then we'll go". He did not ask for free walking as a later phase.

- Fourth review (aboard, 2026-11-28, after clicking through C19 on localhost): (1) "The waving hand is backwards (my palm is
  facing me)"; (2) "The chair im sitting on doesnt exist"; (3) walking out of the café "theres no evironment besides the
  cafe, its just empty"; (4) "The prompt boxes to click look so AI generated, can we try to get some other types of dialogue?
  I want to change the theme of the old dialoge boxes and whatnot. We'll need a lavish page ot brainstorm each step in this".
- His answers on the look page, round 1 (2026-11-28): the three fixes OK. Behaviour: a tap completes the line, the next tap
  skips on (as built); **"Always stop at the door"**; "when we're waiting outside and on our phone, the user MUST click it"
  (two readings, asked again in round 2; it would undo his 2026-11-26 "must carry on without a click"). Kinds: **pixel box,
  messages on the phone, words on things in the scene: yes**; captions, comic, notebook: no. Feeling to follow: **MySims
  Agents** ("the environment and how it felt"), not its comic text boxes; the sound-cue boxes follow the same theme. Steps:
  title in the centre, then it settles on a chalk sign in front of the café; the friend's message on the phone at the door;
  a subtle counter at the table that matches the receipt; cinema bars at the switch, then the sound boxes blur; no 11% card
  at the table; the receipt with both numbers comes with the coffee; the closing line stays; at the end the friend says
  "Bye" and both wave, and the friend has a coffee cup to sip when idle; the ending is the receipt, to be visualised.
- His answers on the look page, round 2 (2026-11-28): the chalk sign is a static 3D object **right of the café door** and
  the title goes straight to it; **the door waits for a tap** ("We say 'one sec' then sam will type 'okay! No rush' then
  we'll wait there scrolling through the 'social media pages' until the user clicks in"); **no tip** for the sound marks
  ("the main interactive for them is to literally SEE the audio cues, rather than be told that") and his worry is that
  "the actual audio boxes that show the sound bars and text dont follow the theme"; the counter is "unnecessary"; the
  switch card shows two ear icons with a muted mark over the left ear instead of "Left ear: off"; closing line "Same
  cafe. I just struggle a lot more than others"; goodbye: yes; **ending E1** (the receipt fills the screen), E2 and E3
  no; "what is the notebook? And the code part should direct us to the repo". Then in chat: "I selected B2 toy" and
  "i think we leave the notebook out, the idea at that time was to get rid of static text from the wbesite and solely make
  it this video walk through".

## Captain, 2026-12-01 (overnight run)
- Johnny, in chat, after the C22 sheets were sent: "go overnight and inform the admiral". It answers the First Mate's
  offer: build story-walk-C23, C24, C25 and C26 in order while he sleeps, with the rule "wait for his OK before the next
  chunk" lifted for this night only.
- For this night: one local commit per chunk on `story-walk`, no push, no pull request, no tick (a tick still needs his
  look; C22 is also still unticked). Sonnet crew through `crew-dispatch`; the First Mate checks the stills and runs the
  full pytest before each commit. A check that fails three times is parked in `BLOCKED.md` and the run moves on.
- Stop when: C23 to C26 are each committed or parked AND `uv run pytest -q` passes at the last commit. Then one short
  morning page (a sheet per chunk, the First Mate's decisions) and the ping `[second-ear-story] done`.
- Not tonight: C27 (his words), C12 (Q1 in `BLOCKED.md`), any change to the chalk sign.

## Captain, 2026-12-02 (after the morning page)
- Johnny, in chat: "i reviewed the morning page, can we do the extra work and finsih the builds? I will review later".
- Read as: the "beyond the plan" work the night did not start (C28), and the rest of the build that does not need his
  words or his answers: a fresh-eyes review of the night's code with its fixes (C29), then the final media of C27.
  Local commits only, no tick: every chunk from C22 on still waits for his look.
- Not inferred, still his: the word edits of C27, the old viewer's JavaScript (delete or keep), where the branch goes
  (Q1), so C12's pull request stays parked.

## First Mate defaults for the questions Johnny left unanswered (he can overrule any of them)
- Story lines: the drafts in `ARCHITECTURE.md` stand until he edits them.
- Model on a street walk (C10): not in this run. The street has sound and no marks, so it is not needed.
- True sound at the door and counter (C11): not in this run; the seat's sound is used and noted as approximate.
- Old text sections and the earlier viewer: **moved, not deleted**. They go to `web/details.html`, linked from
  the end card as "the write-up". Deleting them is Johnny's call.
- The `cafe-clarity` pull request: not opened by this run. `story-walk` branches off `cafe-clarity`, so one PR
  at the end carries both.
- Checkpoint A does not stop the run (he approved the whole build while away). The page is built and pinged.

## Chunks
- [x] **story-walk-C1 Beat table.** `web/cafe/story.js` (pure) + `scripts/check_story.mjs` + pytest wrapper.
  *Done when:* check passes; untouched length is 60 to 90 s; every jump lands on a beat start.
- [x] **story-walk-C2 Camera path.** `path.js` (pure) + `scripts/check_path.mjs`, `storycam.js`, wired on
  `cafe.html?story=1` with `?beat=&u=&still=1`. *Done when:* no path sample inside a wall, table or person;
  one screenshot per beat, no console errors.
- [x] **story-walk-C3 Pretty outside + the wait at the door.** Read the `design-kit` skill first. The walk-up
  view of the street and the café front: façade with a sign and an awning, warm light in the windows, door,
  trees, planters, street lamps, parked cars, a sky with soft clouds and late-afternoon light, a little life
  (a passer-by, a bird). Reuse `web/assets/street/` and `outdoor.js`; add CC0 pieces only where needed. Then the
  wait: at the door, a first-person hand scrolls a phone on a loop until "Continue". Frame cost noted (seat view
  and street view, desktop and phone settings). *Done when:* screenshots of the walk-up (3 points along the
  street), the wait at the door and the end, desktop and 390 px; no console errors; frame time within 1.5x of
  today's overview.
- [x] **story-walk-C4 Sound.** "Continue" or any click starts the sound (browsers block it before a click, so the
  walk-up is silent until then); street clip (two-ear render from clips on disk, credits), fades, story-driven
  ear switch, seek on jumps. *Done when:* tests pass; ear and gain at each beat checked in a node test.
- [x] **story-walk-C5 Sound marks (option B).** `marks.js` + data half + node check; marks from
  `models.binaural.frames` / `models.right.frames`, steadied about 0.3 s; true places as faint rings; edge arrows
  off screen. *Done when:* screenshots, two ears and my ear, at the left talker.
- [x] **story-walk-C6 Story lines + controls.** One short line per beat, beat dots, Pause, Stay, Continue,
  click / wheel / keys / swipe, no page scroll, reduced motion, phone. *Done when:* stills of all beats, desktop
  and 390 px.
- [x] **Checkpoint A (milestone, not a stop).** Media-review page with the stills of every beat; ping Johnny. Page: `.lavish/story-walk/checkpoint-a/index.html` (Lavish session 7f4e6818a5aa54cd), pinged 2026-11-25.
- [x] **story-walk-C7 Wave + coffee.** Friend waves, first-person hand waves back, sit; later stand, counter,
  barista hands over a cup, back. *Done when:* screenshots of the wave and at the counter; path check passes.
- [x] **story-walk-C8 Ending.** Walk off along the other street, end card (result line, links), "Walk in again".
  *Done when:* screenshots; restart lands on the walk-in beat.
- [x] **story-walk-C9 The page is the walk.** `index.html` is the stage only; old sections and the earlier viewer
  move to `web/details.html` (linked from the end card); tests, fallback and `web/README.md` updated.
  *Done when:* pytest green, no dead imports, `details.html` loads with no console errors.
- [x] **story-walk-C13 Longer café clip.** About 75 s, fresh LibriSpeech speech (on disk), nobody repeats; both models
  re-run (inference only); words + clarity; story clip times run straight through (no seek). *Done when:* checks green,
  stills of the left talker in both ear modes.
- [x] **story-walk-C14 Hear the switch.** Ear meters (left/right bars, left goes flat with a cross in my ear); words he cannot
  hear scribbled/blurred; sound boxes darken/blur in my ear. *Done when:* stills two ears vs my ear at the left talker.
- [x] **story-walk-C15 Fixes 2026-11-25.** Hand no longer clips the phone or cup; leave goes back along street A, no snap.
- [x] **story-walk-C16 Hands, right way round.** One right hand holds the phone (fingertips on the left edge, thumb from the
  right scrolls); cup and wave hands are right hands seen by their owner; handedness in `check_hand.mjs`; close-up stills.
- [x] **story-walk-C17 Plays on its own + head-relative labels.** `wait` moves on by itself after a few seconds (silent until a
  click, clear "turn sound on"); every direction word (bubbles, mark chips, captions) follows the head; browser assertions.
- [x] **story-walk-C18 Phone thumb (phase 0).** In `web/cafe/hand.js` shorten and slim the phone hand's thumb so its tip
  never passes 55% of the phone screen's height at any point of the scroll loop; nothing else about the hands changes.
  `scripts/check_hand.mjs` asserts it. *Done when:* check + pytest pass; close-up stills rest / mid / top in
  `docs/research/story-walk/c18/`; Johnny has seen them and said OK.
- [x] **story-walk-C19 Script engine (phase 1).** New pure `web/cafe/dialogue-data.js` (`SCRIPT`, `dialogueTick`,
  `dialoguePress`, `dialogueView`); `wait` beat 6 s; the old `line` field and the "Someone calls my order" line gone;
  `storyui.js` renders the lines in plain boxes and presses go through `dialoguePress`; `scripts/check_dialogue.mjs` +
  `tests/test_dialogue.py`. *Done:* 343c027; Johnny clicked through it on 2026-11-28 and accepted the behaviour (a tap
  completes the line, the next tap moves on); his one change, the door, is story-walk-C20.

Chunks C20 to C27 were rewritten on 2026-11-28 from Johnny's answers on the look page (rounds 1 and 2). Design:
`ARCHITECTURE.md`, "Story-game text", subsection "Changes decided 2026-11-28" (it wins over the older text there).
- [x] **story-walk-C20 The door waits, with Sam's messages.** `story.js`: `wait` has no length and ends only on a press;
  the skip for visitors who already clicked goes from `after()` (everyone stops at the door). `dialogue-data.js`: new line
  kind `phone` (`from: 'them' | 'me'`), the three door messages, then the feed scrolls until the press; the three `info`
  lines go (no tip, no numbers at the table); `sit-again` line becomes "Same café. I just struggle a lot more than
  others." The thread must be readable at 1280 and 390 px: first try the 3D phone raised toward the camera with the
  thread drawn on its screen texture; if it cannot be read through the pixel pass, draw the thread as a phone-shaped
  overlay anchored to the 3D phone. Plain look for now. `check_story.mjs`, `check_dialogue.mjs`, `check_story_input.mjs`
  follow: untouched the walk stops at the door; one press there and it runs to the end by itself (74 s); a visitor who
  clicked on the street also stops. *Done when:* node checks + pytest pass; stills of the door (each message, the feed)
  at desktop and 390 px in `docs/research/story-walk/c20/`; Johnny's look.
  *Done:* 48dab66; Johnny's OK on the stills, 2026-11-28 ("ok looks good"). The thread is a DOM overlay (the texture try failed).
- [x] **story-walk-C21 The look.** The box is **B2, toy** (Johnny, 2026-11-28: round corners, a thick outline with a
  solid drop under it, a soft round font, a round face; mock-ups on the look page, section 2). One set of tokens, used by everything on screen: talk box (name tab,
  face, move-on marker), objective line, the door thread if it is an overlay, **the sound boxes** (speech bubbles with
  their words and bars, the edge arrows, the caption chip, the ear meters) and the Pause / Stay / ear / Sound chips.
  The switch card is cinema bars with "Now my ear" and two ear icons, a muted mark over the left one (no "Left ear:
  off" text). Continue button and beat dots removed; a small "tap" hint at the door. Font through one Google Fonts
  `<link>`. Hands stay clear of the box. Read the `design-kit` skill first; its phone lines go in the brief.
  *Done when:* a desktop and a 390 px still of every beat in `docs/research/story-walk/c21/`; no sideways scroll at
  390 px; the browser check finds no overlap between the box, the bubbles' chips, the meters and the phone; Johnny's OK.
  *Done:* e8d6f68; Johnny's OK on the two sheets, 2026-11-30 ("looks good"). "Headphones help." went with the Continue
  panel; the `coffee` line opens at 0.5 s; the hint says only "tap".
- [x] **story-walk-C22 The chalk sign and the title.** A static 3D A-board to the right of the café door with "Second
  Ear, a walk to a café" in chalk (canvas texture), readable through the pixel pass on the walk-up. The title shows big
  in the centre of the screen, then travels to the sign's place on screen and fades as the real sign takes over.
  `check_path.mjs` knows the sign (no path sample inside it). *Done when:* checks + pytest pass; stills at three points
  of the street beat, desktop and 390 px; one short muted recording of the title landing; Johnny's OK.
- [x] **story-walk-C23 The goodbye and the friend's cup.** The friend has a coffee cup and takes a sip when nobody at the
  table is talking (never during their own speech in `cafe_v5.json`). At the start of `leave` the friend says "Bye!"
  (a `say` line in a speech bubble of the look) and waves; the first-person hand waves back (back of the hand, as fixed
  on 2026-11-28); then stand up and walk out. The clip stays 74 s: if the goodbye needs more time than `leave` has,
  `sit-again` gives it up. *Done when:* checks + pytest pass; stills of the sip, the "Bye!" and both waves, desktop and
  390 px; Johnny's OK.
  *Built* 2026-12-01 (overnight run), waits for Johnny's look, not ticked: `sit-again` 6.5 s, `leave` 7.5 s with the
  goodbye in its first 1.8 s; four sips in the gaps of the friend's speech. Sheets:
  `docs/research/story-walk/c23/sheet-desktop.png` and `sheet-p390.png`. As built: `ARCHITECTURE.md`, "As built in
  story-walk-C23".
- [x] **story-walk-C24 The receipt.** At the counter the receipt comes with the cup: both percentages for the first time,
  read from `web/clips/cafe_v5.json`, never typed; a press puts it away. The end card becomes ending E1 of the look
  page: the street dims, the receipt fills the screen with two bars, "walk in again" and "the code" (the GitHub repo,
  `REPO_URL` in `storyui.js`); no notebook link. `check_dialogue.mjs` proves the receipt fits in the `coffee` beat.
  *Done when:* checks + pytest pass; stills of both receipts at desktop and 390 px; Johnny's OK.
  *Built* 2026-12-02 (overnight run), waits for Johnny's look, not ticked: the receipt at coffee 6.4 s for 4.6 s, the end
  card is the big receipt; pytest 310 passed, 1 xfailed. Stills: `docs/research/story-walk/c24/`. As built:
  `ARCHITECTURE.md`, "As built in story-walk-C24".
- [x] **story-walk-C25 Input and stops.** Input map per ARCHITECTURE "Input" (press on click, tap, Space, Enter, Right,
  wheel down, swipe up; `prev` on Left and wheel up; a head-turn drag is not a press; the press at the door starts the
  sound); reduced motion gets whole lines and cuts; the no-WebGL fallback lists the script lines.
  `check_story_input.mjs` keeps the sound-drift assertion (under 0.3 s). *Done when:* checks + pytest pass; one muted
  recording of a run with only the door tap and one of a clicked-through run; Johnny's OK.
  *Built* 2026-12-02 (overnight run), waits for Johnny's look, not ticked: Enter is a press, swipe down is nothing, a
  swipe on a seat beat is only the head turn; reduced motion shows the goodbye; pytest 310 passed, 1 xfailed. Media:
  `docs/research/story-walk/c25/`. As built: `ARCHITECTURE.md`, "As built in story-walk-C25".
- [x] **story-walk-C26 The write-up page goes.** No notebook (Johnny, 2026-11-28: "leave the notebook out, the idea at that
  time was to get rid of static text from the website and solely make it this video walk through"). `web/details.html`,
  its styles, `check_details_page.mjs`, `tests/test_details_page.py` and `--page details` are removed (they stay in
  git history) and every link to the write-up is updated (`README.md`, `web/README.md`, the no-WebGL fallback).
  *Done when:* checks + pytest pass; no link to `details.html` is left in `web/` or the READMEs; Johnny's OK.
  *Built* 2026-12-02 (overnight run), waits for Johnny's look, not ticked: the write-up page, its check, test, styles
  and links are gone; the old viewer's scripts stay unreachable for his call; pytest 309 passed, 1 xfailed. Stills:
  `docs/research/story-walk/c26/`. As built: `ARCHITECTURE.md`, "As built in story-walk-C26".
- [x] **story-walk-C27 Words and final media.** Johnny edits every line, message and receipt word (text in chat, his edits
  go into `SCRIPT`); `check_dialogue.mjs` still passes; ARCHITECTURE beat table and `web/README.md` brought up to date;
  final desktop + 390 px stills of every beat, both walk recordings and `.lavish/story-walk/final/` re-shot.
  *Done when:* all checks + `uv run pytest -q` pass; Johnny's OK on the final page. Then story-walk-C12 (the pull
  request) on his answer to Q1.
  *Built in part* 2026-12-02, waits for Johnny: the beat table and `web/README.md` are up to date; the final stills
  (`capture_pixel_cafe.py --story --beat <id> --u <u>`, u per beat: street 0.45, wait 0.5, enter 0.55, sit-two 0.167,
  switch 0.5, sit-mine 0.4, coffee 0.56, sit-again 0.4, leave 0.187, end 0.2), both recordings (`record_story.mjs`,
  desktop shrunk to 960 px wide, 99 s each) and the final page are re-shot with the words as they stand. Open: his
  word edits, then a re-shoot of the stills they touch.
- [x] **story-walk-C28 (beyond the plan) Access checks.** The rows of the WCAG 2.2 table the night left unchecked
  (brain, day log `12-02-2026.md`): tap targets at least 24 by 24 px, a visible focus ring on every control, Tab never
  trapped, Pause freezes the "Bye!" bubble and the receipt. New section in `check_story_input.mjs`; small fixes where a
  check fails. Also the dead "Scroll for how it works" link on the plain `cafe.html`. *Done when:* checks + pytest pass.
  *Built* 2026-12-02, waits for Johnny's look, not ticked: section "11. access" (22 lines) passes with no change to the
  page; browser check 248 PASS, pytest 309 passed, 1 xfailed. As built: `ARCHITECTURE.md`, "As built in story-walk-C28".
- [x] **story-walk-C29 (beyond the plan) Fresh-eyes review of C23 to C26.** A review crew reads the night's code; real
  bugs are fixed, each proven by a check. *Done when:* the findings are fixed or written down as his call; pytest passes.
  *Built* 2026-12-02, waits for Johnny's look, not ticked: three defects fixed (the receipt waits for the cup and is
  never skipped, the no-WebGL list prints it once, a held key is one press); browser check 252 PASS, pytest 309 passed,
  1 xfailed. As built: `ARCHITECTURE.md`, "As built in story-walk-C29".
- [x] **story-walk-C30 Johnny's words; no receipt at the counter.** (Johnny, review 2026-12-10.) Street: "Hello! I'm
  Johnny and I was born deaf in my left ear." then "Come with me to learn about my experience as a half deaf person.";
  sit-two: "Right now, what you're hearing is a person with two ears." then "I can distinguish direction easily.";
  sit-mine: "I hear a voice, but I can't judge direction or make out any of the words."; sit-again: "With the right
  environment, I can hear everything," then "but I just struggle a lot more than others with
  direction/volume/recognition." A think line may carry its own hold. The `receipt` line kind, the counter receipt and
  the `anchored` rule go; both numbers are seen only on the end card. Brief: `briefs/brief-C30.md`.
  *Done when:* checks + pytest pass; stills of the changed beats at desktop and 390 px.
- [x] **story-walk-C31 Ball hand.** (Johnny: "get rid of all of the fingers and just go with the balls for hands like all
  the other characters".) Phone, cup and wave: one skin ball on a sleeve arm. Brief: `briefs/brief-C31.md`.
  *Done when:* `check_hand.mjs` + pytest pass; stills of wait, enter (wave), coffee (cup), leave (wave).
- [x] **story-walk-C32 The counter.** (Johnny: "My body clips right through some of the counter in the replay".) Cause:
  the coffee path ran through the cabinet piece of the counter (front at z 2.965, x 1.94 to 2.95) and `check_path.mjs`
  measured the counter from its centre line (3.49), not its front (3.23). The path stands in front of the bar, one
  stool goes, the check measures the real pieces. Brief: `briefs/brief-C32.md`.
  *Done when:* `check_path.mjs` + pytest pass; stills along the coffee beat.
- [x] **story-walk-C33 The old viewer's scripts go.** (Johnny: "Delete the old viewer's scripts".) Eight scripts; the scene
  files only they read. `web/scenes/coffee_shop_v5.json` stays (the café loads it). Brief: `briefs/brief-C33.md`.
  *Done when:* the no-orphan test allows no unreached module; pytest passes.
- [x] **story-walk-C34 Final media again, docs, ticks.** ARCHITECTURE "As built" for C30 to C33, beat table,
  `web/README.md`; final stills and both recordings re-shot; C22 to C29 ticked (reviewed 2026-12-10).
- [x] **story-walk-C35 Loading card, no buttons.** (Johnny, live site 2026-12-11: "there should be no option to pause
  or play it should just start playing, if it needs to load then there should be a loading screen, no buttons".) Cause:
  the plain café's page (title box, Play, slider, View, Listen as, Sound) stood on a black stage until the first frame;
  `.story-mode` came on only with the story's own screen layer. Now `index.html` carries a loading card in its markup
  (title, sub-title, three dots), `.story-mode` and `.story-loading` are on from the moment the page is built, and
  the card fades when the first frame is drawn. The walk's own chips (Pause, ear, Sound) stay.
  *Done when:* the browser check watches a slow load of `index.html`: the card is up at every look and no café
  control or button is visible; the walk runs by itself right after.
- [x] **story-walk-C36 Larger tap chip at the door.** (Johnny: "the Tap to continue icon is too small".) Letters 26 to
  34 px (were 16), mark 42 to 54 px (was 26). *Done when:* the check holds the size and the chip touches nothing at
  1280 and 390 px.
- [x] **story-walk-C37 Pause holds the street in place.** (Johnny: "characters disappear whenever i click pause, it
  should pause them in place".) Cause: the street's clock `tv` took the café audio's time whenever sound was on, and
  the beat's clip time on Pause; so Pause, Play and the first tap threw everyone outside back to their start. Now `tv`
  runs on the wall clock while the walk runs and holds on Pause. *Done when:* the check reads the clock through
  `getStreetT`: it stops where it was, holds, and carries on from there on Play.
- [x] **story-walk-C38 A new café clip: hello, a real conversation, quiet at the goodbye, cute
  voices; music on the street.** His four sound points of 2026-12-11. Needs his decisions (who voices Sam, what is
  said, how high, which tune), then a plan page, then: new speech, new render, both models run again (the two
  numbers of the end card and every sound mark come from them), words, marks, the timing checks.
  *Done* 2026-12-11 as the task `tasks/story-sound/` (its `PLAN.md` holds the chunks); merged as e64d37d.
- [x] **story-walk-C39 A held cup stands beside the ball hand.** (Johnny, 2026-12-15: "all the character's hands
  have a little stub on them".) The stub was the cup: it sat on the arm's own axis, through the ball, and only its
  foot showed. Now one takeaway cup (band and lid, as in the first-person hand) stands beside the ball, upright
  whatever the arm does: the friend, the two companions, the second walker, the barista's hand-over
  (`web/cafe/people.js`: `CUP_OFF`, `cupHold`). Branch `hand-cup`, local only. Waits for: his go to merge and push.
- [x] **story-walk-C40 "My ear" plays in the right earpiece only.** (Johnny, 2026-12-15: "The left ear does not work
  at all. It should not be receiving any audio"; his pick: "Right earpiece only".) The right channel used to go to
  both sides; now the left side is silent (`web/cafe/audio.js`: `earGains`, the crossing gain is gone). Checked in
  `scripts/check_story_sound.mjs` and measured in Chrome (left output 0, right 0.064). Branch `hand-cup`, local
  only. Waits for: his go to merge and push.
- [ ] **story-walk-C10 (not in this run) Model on a street walk.** Needed only if marks are wanted on the street.
- [ ] **story-walk-C11 (not in this run) True sound at the door and the counter.**
- [x] **story-walk-C12 Ship.** Recording, media-review page, README, pull request (no merge).
  *Done* 2026-12-11 as a direct merge on Johnny's word ("go merge"), no pull request: 51343c2 on `main`, site live.
  *State 2026-11-25:* recording (`docs/research/story-walk/final/walk-*.mp4`), final stills, media-review page
  (`.lavish/story-walk/final/index.html`, Lavish session 0fdfc9cac4abe3bd) and README done; pytest 301 green.
  **Pull request parked** on BLOCKED.md Q1 (main unprotected): branch not pushed. Tick when the PR is open.
