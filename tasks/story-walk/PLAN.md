# Story walk: plan

Design: `ARCHITECTURE.md` in this folder. Status: **approved by Johnny 2026-11-25 ("I approve the build"), to be
built unattended by a fresh session.** Review page (history of the questions): `.lavish/story-walk/index.html`.

## Start here after /clear (written 2026-11-26)
- **C18 is done** (dfa71d2; Johnny's OK in chat 2026-11-26: "OK, tick C18"). Thumb top 54% of the screen (was 83%), two
  fixed-length bones, stills in `docs/research/story-walk/c18/`. The plan page is at round 2; he ended that session, so
  the C19 look needs `--reopen` again.
- **C19 is built, not ticked** (2026-11-27). Johnny clicked through it on 2026-11-28 and came back with four notes (see
  "Fourth review" below) instead of an OK. Stills in `docs/research/story-walk/c19/`. Tick C19 only on his OK of the behaviour.
- **C20 is on hold and "Look A" no longer stands** (2026-11-28): he finds the boxes "AI generated" and wants other kinds of
  dialogue, brainstormed on a Lavish page step by step. Page: `.lavish/story-walk/look/index.html`, round 1 (three fix stills,
  six kinds of dialogue drawn over real stills, the ten steps with one choice each; the two open C19 questions, behaviour OK
  and the door stop, were moved there from the plan page). **Round 1 answered 2026-11-28** (see "His answers on the look
  page" below). **Round 2 is out** on the same page: the box three ways (crisp pixel, toy, in between) with two questions on
  the MySims Agents feeling, the ten steps redrawn with his choices, the click at the door, three endings. After his round 2
  answers: rewrite C20 to C23 from them (look, phone messages, chalk sign, tally + receipt, goodbye with the friend's cup,
  ending) and show him the chunk list in chat before building. Not built yet on purpose: "always stop at the door" (decided)
  waits for his answer on the door click, since both change `after()` in `story.js` and the same three checks.
- If a Lavish poll is killed (low memory), his answers can land in the session record without reaching the session: read
  `sessions.<id>.chat` in `~/.lavish-axi/state.json` (it happened on 2026-11-28).
- Fixed on 2026-11-28 from his notes (stills in `docs/research/story-walk/c19-fixes/`): the wave hand has nails and knuckles
  (it was the back of the hand already, but read as a palm); the visitor's seat has a chair; the café's neighbours are drawn
  in the walk (`buildOutdoor(..., { walk })`; they were overview-only, so the street was an empty lot on the way out).
- **Open question for Johnny (asked on the page, round 3):** `story.js` still skips the `wait` beat once the visitor has
  clicked (`after()`), so anyone who presses on the street never sees the phone or the door line. First Mate's pick:
  always stop at the door. His call; if yes, it is the first change of C20 (and `check_story.mjs`, `check_dialogue.mjs`,
  `check_story_input.mjs` expect the skip today).
- Left for C20 on purpose: the fact card can cover a speech bubble; Continue, the beat dots and the plain boxes stay
  until the look; on a phone the objective and fact card sit under the ear meters (76 px and 116 px from the top).
- After C19: C20 to C23 in order. Johnny approved the phases on the plan page on 2026-11-26
  ("Yes, go phase by phase in this order"; "write up the plan, I'll /clear then we'll go").
- Design for C18 to C23: `ARCHITECTURE.md`, section "Story-game text". Visual reference: the clickable mock-up
  `.lavish/story-walk/dialogue/index.html` ("Look A", pace "Wait a bit, then go").
- **Johnny is aboard for these chunks.** Each chunk ends with his look: update that Lavish page as the next round
  (`lavish-revise`), reopen it with `--reopen` (he asked for a look per phase), and wait for his OK before the next chunk.
- Still true: all commits are local. **No push and no pull request** until he answers Q1 in `BLOCKED.md`.
- Every headless Chrome run is muted and takes a GPU lease (`fleet\lease.mjs`). Free memory is short on this laptop:
  no long-lived preview server unless Johnny asks; show him stills, or start a no-store server on a fresh port
  when he wants the live page (a stale tab showed him the old hand on 2026-11-26).
- State at this note: HEAD has C1 to C9 and C13 to C19 built, `uv run pytest -q` 308 passed, 1 xfailed (about 6 min:
  `check_story_input.mjs` now plays the whole 90 s walk untouched). The final
  stills, both recordings and `.lavish/story-walk/final/` predate C16 and are stale; they are re-shot in C23.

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
- stop when: story-walk-C1 to C9, C12 and C18 to C23 ticked AND `uv run pytest -q` passes AND `docs/research/story-walk/`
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
- [ ] **story-walk-C19 Script engine (phase 1).** New pure `web/cafe/dialogue-data.js` (`SCRIPT`, `dialogueTick`,
  `dialoguePress`, `dialogueView`) per ARCHITECTURE "The script" and "How a line lives"; `wait` beat 4 s to 6 s in
  `story.js` (untouched walk 90 s; adjust `check_story.mjs` if its bound excludes 90); the old `line` field and the
  "Someone calls my order" line go; `storyui.js` renders the lines in plain unstyled boxes and presses go through
  `dialoguePress`; new `scripts/check_dialogue.mjs` + `tests/test_dialogue.py`. *Done when:* node checks + pytest pass;
  an untouched run in the real-browser check shows every line once and reaches the end; Johnny has clicked through it.
- [ ] **story-walk-C20 The look (phase 2).** Pixel box, name tab, move-on marker with the ring drawn from `ring`, fact
  card, chapter card, objective line, per ARCHITECTURE "Pieces on screen"; Pause / Stay / ear / Sound chips and the ear
  meters to the top right in the same look; caption chip above the box; hands raised clear of the box; font link;
  beat dots and Continue button removed. Read the `design-kit` skill first; phone lines from it go in the brief.
  *Done when:* a desktop and a 390 px still of every beat in `docs/research/story-walk/c20/`; no sideways scroll at
  390 px; the browser check finds no overlap between the box and the caption chip, the meters or the phone; Johnny's OK.
- [ ] **story-walk-C21 Input and stops (phase 3).** Input map per ARCHITECTURE "Input" (press on click, tap, Space,
  Enter, Right, wheel down, swipe up; `prev` on Left and wheel up; a head-turn drag is not a press; first press starts
  the sound); reduced motion gets whole lines and cuts; the no-WebGL fallback lists the script lines.
  `check_story_input.mjs` gains the press assertions and keeps the sound-drift one (under 0.3 s). *Done when:* checks +
  pytest pass; one muted screen recording of a full untouched run and one of a clicked-through run; Johnny's OK.
- [ ] **story-walk-C22 Results screen and notebook (phase 4).** Per ARCHITECTURE "Results screen and notebook": the end
  card becomes the results panel with the two bars read from `web/clips/cafe_v5.json`; the notebook overlay with about six
  cards drafted from `web/details.html` and the README (numbers only from JSON files); then `web/details.html`, its
  styles, `check_details_page.mjs`, `tests/test_details_page.py` and `--page details` are removed and every link to the
  write-up is updated (`README.md`, `web/README.md`). *Done when:* checks + pytest pass; stills of the results screen and
  each notebook card at both sizes; the card text sent to Johnny in chat; his OK.
- [ ] **story-walk-C23 Words and final media (phase 5).** Johnny edits every line and card (text in chat, his edits go into
  `SCRIPT`); `check_dialogue.mjs` still passes with his words; ARCHITECTURE beat table and `web/README.md` brought up to
  date; final desktop + 390 px stills of every beat, both walk recordings and `.lavish/story-walk/final/` re-shot.
  *Done when:* all checks + `uv run pytest -q` pass; Johnny's OK on the final page. Then story-walk-C12 (the pull
  request) on his answer to Q1.
- [ ] **story-walk-C10 (not in this run) Model on a street walk.** Needed only if marks are wanted on the street.
- [ ] **story-walk-C11 (not in this run) True sound at the door and the counter.**
- [ ] **story-walk-C12 Ship.** Recording, media-review page, README, pull request (no merge).
  *State 2026-11-25:* recording (`docs/research/story-walk/final/walk-*.mp4`), final stills, media-review page
  (`.lavish/story-walk/final/index.html`, Lavish session 0fdfc9cac4abe3bd) and README done; pytest 301 green.
  **Pull request parked** on BLOCKED.md Q1 (main unprotected): branch not pushed. Tick when the PR is open.
