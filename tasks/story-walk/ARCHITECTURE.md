# Story walk: architecture

The second-ear site becomes one first-person walk through Johnny's story (Johnny, 2026-11-25). No scrolling
article. The visitor starts outside, walks into the café, sits and hears it with two ears, loses the left ear,
fetches a coffee, sits again, leaves. Reference for the idea "the room is the website": basement.studio (idea
only; no layout, branding or assets of theirs).

Builds on the pixel café (`tasks/pixel-cafe/`, `web/cafe/`, `web/README.md`). Everything there stays unless
listed under "Removed".

## Two clocks

- **Story clock `s`** (new): seconds since the walk began. Drives the beat, the camera, the ear mode, the story
  line. Runs on `performance.now`, pauses with Pause and with "Stay".
- **Clip clock `t`** (exists): time inside the 74 s café clip `cafe_v5` (`audio.time()`; Johnny 2026-11-25: nobody repeats), which runs
  straight through the walk from `enter` to `leave`. People, bubbles, bars
  and captions stay pure functions of `t`, unchanged.
- The story never bends `t` while a beat plays. On a jump to another beat the clip seeks to that beat's
  `clipStart` behind a 150 ms fade, so the same things happen in every visit.

## Beats (state machine)

One table in `web/cafe/story.js`, pure data plus pure functions (node-checkable, like `layout.js`).

| # | id | Default length | Camera | Ear | Sound | Story line (draft, Johnny edits) |
|---|---|---|---|---|---|---|
| 0 | `street` | 10 s, starts on load | down the street to the café door | two | street clip (a car passing, footsteps, the city) once the visitor has clicked; silent before that; no sound marks | "I'm deaf in my left ear. Come with me." |
| 1 | `wait` | no length: ends only on a press (Johnny 2026-11-28; it was 4 s then 6 s, moving on by itself) | standing at the door; a first-person right hand raises the phone for the friend's three messages, then scrolls its feed | two | street clip keeps looping (if clicked) | "Turn sound on" filled button until the first click; "Headphones help." |
| 2 | `enter` | 7 s | door to the seat; the friend waves, the visitor's hand waves back, sit | two | café clip from t = 0; sound marks begin | "A café is a lot of sound at once." |
| 3 | `sit-two` | 23 s (to t = 30) | seat, free look | two | t 7 to 30 | "With two ears you know where each sound is." |
| 4 | `switch` | 3 s | seat | two to mine | t 30 to 33 | "Now my ear." |
| 5 | `sit-mine` | 15 s | seat, free look | mine | t 33 to 48 | "I hear a voice. I can't make out the words." (from the clarity data) |
| 6 | `coffee` | 12 s | seat, counter, seat | mine | t 48 to 60 | "Someone calls my order. I don't know from where." |
| 7 | `sit-again` | 6.5 s (was 8 until story-walk-C23) | seat, free look | mine | t 60 to 66.5 | none |
| 8 | `leave` | 7.5 s (was 6 until story-walk-C23) | the goodbye at the seat (1.8 s), then seat to the door and back along the street we came (Johnny 2026-11-25) | mine, fading out | t 66.5 to 74, fades over the walk | none |
| 9 | `end` | waits | outside, walking away slowly | none | off | the big receipt (both numbers with bars), "walk in again", "the code" (since story-walk-C24) |

Untouched, the walk plays the 10 s walk-up and then stands at the door; from the press there the rest plays by itself, 74 s of café clip. With `cafe_v5` the left talker says one
sentence with two ears (t 12.3 to 18.7, beat 3) and a different sentence with my ear (t 36.2 to 42.5, beat 5); the
friend in front keeps talking with fresh lines and is quiet while the left talker speaks.

Transitions: `next` (click on empty space, wheel down, swipe up, Right or Space) jumps to the start of the next
beat; `prev` (wheel up, Left) to the start of the previous one; the beat dots jump anywhere. Wheel input is
debounced to one step per 600 ms. "Stay" holds a seated beat (3, 5, 7) for as long as the visitor likes while
the clip loops that beat's stretch. "Walk in again" restarts with the same walk-up along street A (Johnny, 2026-11-25:
leave the way we came).

Sound needs a user gesture, so the walk-up is silent until the visitor clicks anything; the page opens already walking (Johnny, 2026-11-25: no start screen), and at the door it stands with the phone until a press (Johnny, 2026-11-28: "Always stop at the door"; this undoes "the walk carries on without a click" of 2026-11-26 for this one beat). Until the first click the Sound button reads "Turn sound on". The press at the door walks in and starts the sound.
Direction words in the caption chip and the switch hint are computed from the live camera, so they change when the visitor turns their head (Johnny, 2026-11-26).
With `prefers-reduced-motion` nothing auto-plays and beats change by cut, not by glide.

## Outside (Johnny: "make the outside environment pretty")

The walk-up is the first thing every visitor sees, so the street and café front are built to be looked at, not
glimpsed through a window. Reuse `outdoor.js` and `web/assets/street/` (Kenney city kits, CC0). Wanted on screen:
a café façade with a sign and an awning, warm light in the windows, trees, planters, street lamps, parked cars,
a sky with soft clouds, late-afternoon light, and a little life (a passer-by, a bird). Same pixel pass and warm
palette as inside. The `design-kit` skill is read before this chunk. The wait at the door shows a first-person
hand holding a phone, thumb scrolling on a loop, original art in the same round style as the people.

## Camera

- `web/cafe/path.js` (new, pure): named waypoints (street spawn, door outside, door inside, seat, counter,
  exit street) and `poseAt(beatId, u)` returning position and look-at for u in 0..1 (Catmull-Rom through the
  waypoints, eased, small head bob while walking). A node check proves no sample of any path is inside a wall,
  a table or a person, using `layout.js` (`clearAt`, `ROOM`, `DOOR_X`).
- `web/cafe/storycam.js` (new): applies `poseAt` to the camera on walking beats; on seated beats hands the
  camera to the existing `firstperson.js` look (360 degrees) and takes it back with a short blend.
- The seat stays the origin (`geo.js`); nothing about the audio geometry moves.

## Sound

- Café: the existing clip and `audio.js`. New in `audio.js`: a master fade, a second looping buffer for the
  street, and `setEar` driven by the story (the visitor can still flip it while seated).
- Street: a short two-ear clip authored like the café scene (events with known directions: a car passing,
  footsteps, a city bed), rendered with the head filters in `data/hrtf` from clips already on this PC
  (`data/fsd50k`, licences in `web/CREDITS.md`). No new downloads without Johnny's yes.
- **Honesty line.** The café sound is computed for the seat only. On the walk in and during `coffee` the same mix plays, turned
  down and labelled as approximate in `web/README.md`. True listening spots at the door and the counter are the
  optional chunk story-walk-C11.

## Sound marks

No clickable things (Johnny, 2026-11-25: "the walk is enough"). Instead every sound gets a **sound mark** from
the café door onward: a ripple at the place the sound comes from, or an arrow chip pinned to the screen edge
when it is beside or behind the camera (same edge logic as the bubbles in `hearing.js`). `web/cafe/marks.js`
(new) with a pure data half (node-checkable) like `hearing-data.js`.

Decided (Johnny, 2026-11-25): **option B**. For the record, the two options were:
- **A, truth then lost:** two ears = true source positions (`truth_frames`); my ear = a drawn "lost" state.
  No model on screen; the one-ear picture is an illustration.
- **B, what the model hears (chosen):** marks = `models.binaural.frames` with two ears and
  `models.right.frames` with my ear, steadied over about 0.3 s; true positions as faint rings. Real data, a
  fair model-against-model comparison. On the v5 café clip the two-ear model finds 68% of sound-moments and the
  one-ear model 11% (`web/clips/cafe_v5.json`, recall within 20°; v4 was 52% and 12%), so some two-ear marks will miss.

Model output exists for the seat only. While walking (door to seat, coffee) marks stay at their room positions,
which is an approximation, noted in `web/README.md`; true extra listening spots are story-walk-C11.

The street has sound but no marks, so the model is not needed outside. Marks on the street (with B) would need
the model run on the street clip first: story-walk-C10.

## Page

`index.html` becomes one full-screen stage with `overflow: hidden` on the body: the mount, the story line, the
beat dots, Pause, Stay, the ear chip, Sound. The end card carries the one result line and the links. The standalone `cafe.html` gains `?beat=<id>&u=<0..1>&still=1` for
screenshots.

Removed from the site (still in git history and on GitHub): the `#problem`, `#advanced-view` and `#how`
sections, `problem.js`, `advanced.js` and the earlier viewer modules (`main.js`, `scene.js`, `floor.js`,
`perception.js`, `timeline.js`, `ui.js`) with their data, once nothing imports them.

Fallbacks: no WebGL gives the still image, the story lines as steps and the audio with the ear switch.
Phone: tap to advance, no sideways scroll at 390 px, 14 px type floor.

## Checks

- Node: `scripts/check_story.mjs` (beat table: lengths, order, clip ranges, jumps), `scripts/check_path.mjs`
  (no path sample inside a wall, table or person; walking speed under 1.6 m/s).
- pytest wraps both (pattern: `tests/test_cafe_layout.py`), and `tests/test_pixel_cafe_site.py` is updated for
  the new page.
- Screenshots per beat with `scripts/capture_pixel_cafe.py` (new `--beat`), desktop and 390 px.

## Decided and defaulted

See `PLAN.md` ("Captain, 2026-11-25" and "First Mate defaults"). In short: marks are option B; no start screen;
the old sections move to `web/details.html`; no street model run and no extra listening spots in this run.

## Story-game text (story-walk-C18 to C27; Johnny, 2026-11-26 and 2026-11-28)

Johnny: "I want it to flow and interact like a video game", with popups "like in a story game where there's dialogue
or important information being displayed", while the visitor keeps "some agency in how fast they progress". He
answered the plan page `.lavish/story-walk/dialogue/index.html` (a clickable mock-up, kept as the visual reference).
**This section replaces** the story-line column of the beat table, the Continue button, the row of beat dots, the
end card and `web/details.html` described above. Everything else above stays.

### Changes decided 2026-11-28 (these win over the older text below)

Johnny clicked through story-walk-C19, found the plain boxes "AI generated", and answered two rounds on
`.lavish/story-walk/look/index.html` (mock-ups over real stills; the visual reference for C20 to C27).

| Topic | Decided |
|---|---|
| Kinds of dialogue | A **pixel box** for his inner voice; **messages on the phone** at the door; **words on things in the scene** (a chalk sign, a receipt). No captions, comic or notebook-style boxes. "Look A" of 2026-11-26 no longer stands |
| Feeling | **MySims Agents**: a chunky, friendly toy world, which the café people already are. The feeling only; none of that game's art or characters |
| Box version | **B2, toy**: round corners, a thick outline with a solid drop under it, a soft round font ("Fredoka" in the mock-up), a round face, colours from the café (the cream of the bubbles, the teal of the awning) |
| One look for everything | The speech bubbles (words and bars), the edge arrows, the caption chip, the ear meters and the control chips use the same tokens as the talk box |
| Door | Everyone stops there. **The walk waits for a press** (this undoes "moves on by itself" of 2026-11-26 for this one beat); the press also starts the sound |
| No telling | No tip for the sound marks, no counter, no fact cards: the visitor sees the sound marks and looks around. The `info` kind has no lines left |
| Numbers | 68% and 11% appear only on the ending (Johnny, 2026-12-10: "this is all deferred to the end of the walk"; until story-walk-C30 a small receipt also came with the coffee) |
| Switch | Cinema bars, "Now my ear", two ear icons with a muted mark over the left one |
| Goodbye | The friend says "Bye!" and waves, the visitor's hand waves back; the friend has a cup and sips when idle |
| Ending | **E1**: the street dims, the receipt fills the screen: two bars, "walk in again", "the code" (the GitHub repo) |
| Static text | **None.** No notebook and no write-up page: the site is only the walk. `web/details.html` goes (story-walk-C26) |

The script after these changes, with Johnny's words of 2026-12-10 (story-walk-C30):

| Beat (length) | at | Kind | Words | Objective |
|---|---|---|---|---|
| `street` (10 s) | 0 | title | Second Ear / A walk to a café (centre of the screen, then it travels to the chalk sign) | none |
| | 3.2 | think (hold 1.7 s) | Hello! I'm Johnny and I was born deaf in my left ear. | |
| | 6.3 | think (hold 2.0 s) | Come with me to learn about my experience as a half deaf person. | |
| `wait` (no length: ends on a press) | 0.6 | phone, them | I'm inside, by the window | Go inside |
| | 2.4 | phone, me | one sec | |
| | 4.2 | phone, them | okay! No rush | |
| | after | | the phone goes back to its scrolling feed until the press | |
| `enter` (7 s) | none | | | Find your seat |
| `sit-two` (23 s) | 0.5 | think (hold 1.9 s) | Right now, what you're hearing is a person with two ears. | Sit and listen |
| | 4.0 | think (hold 2.0 s) | I can distinguish direction easily. | |
| `switch` (3 s) | 0 | title | Now my ear (two ear icons, the left one muted) | Sit and listen |
| `sit-mine` (15 s) | 4 | think | I hear a voice, but I can't judge direction or make out any of the words. | Sit and listen |
| `coffee` (12 s) | early | think | A noise behind me. Or beside me? I can't tell. | Get your coffee |
| `sit-again` (6.5 s) | 0.2 | think (hold 1.4 s) | With the right environment, I can hear everything, | Sit and listen |
| | 2.95 | think (hold 1.45 s) | but I just struggle a lot more than others with direction/volume/recognition. | |
| `leave` (7.5 s) | 0.4 | say, friend | Bye! | Head out |
| `end` | | the receipt (end card) | the ending E1 | none |

- **The friend on the phone is "Sam"** (a made-up name Johnny used in his answer; he can change it in C27).
- **Line kinds:** `title`, `think`, `phone` (`from: 'them' | 'me'`; the thread keeps every message shown so far; a
  message's hold is the gap to the next one), `say` (a speech
  bubble over a person, appears whole, short hold). A press still moves the script exactly one step in every kind.
  **Changed by story-sound-C1 (Johnny, 2026-12-11: "it just skips the dialogue"):** outside the door a press only
  finishes or closes the line on screen; it never opens the next line early and never moves to the next beat. The door
  keeps its press, and so does a paused walk with reduced motion. Where this file says a press "moves on", read it with
  this rule (`tasks/story-sound/ARCHITECTURE.md`, section 1). The café clip is now `cafe_v6_babble` (same file, section 3).
- **The door state:** `wait` has no end of its own. `tick` holds it; a press with no line left is the only way on.
  `after()` no longer skips it for visitors who clicked. Untouched, the walk stays at the door with the feed
  scrolling; after the press the rest plays by itself: 7 + 23 + 3 + 15 + 12 + 8 + 6 = 74 s, the café clip.
- **Timing rule for the receipt:** it opens when the cup is handed over and must fit, with the line before it, inside
  the 12 s of `coffee`; `check_dialogue.mjs` is the judge, so the `at` values in `coffee` are the builder's to set.
- **The chalk sign** is a real object in `outdoor.js` to the right of the door (as seen from the street), with its
  words on a canvas texture large enough to survive the pixel pass. The title overlay is placed by projecting the
  sign's position to the screen each frame, so it lands on the sign at every window size.
- **Reading through the pixel pass:** words on 3D things (the sign, the phone) must be checked in stills at 1280 and
  390 px. Where they cannot be read, the words are drawn as an overlay anchored to the object (the phone thread is
  the likely case).
- **The receipt and the ending** read both numbers from `web/clips/cafe_v5.json` (`fillScript`), as the fact cards did.
- The "Results screen" and "Notebook" rows of the table below, and the section "Results screen and notebook", no longer
  apply: the receipt is the ending and there is no notebook.

As built in story-walk-C20 (2026-11-28):

- **The thread is an overlay, not a texture.** The try with the words on the phone's screen texture failed at both
  sizes: the pixel pass leaves the raised screen about 67 pixels wide on a desktop and 42 at 390 px (stills
  `docs/research/story-walk/c20/try-texture-*.png`). So the words are a DOM thread laid over the 3D phone's screen.
- **The raise.** While the thread is up the phone glides (0.35 s) from its low scrolling pose to a pose in front of the
  face, squared to the view, sized so its screen is 42% of the view's height and at least about 165 px wide; its screen
  texture becomes a wordless chat screen (header, empty thread area, keyboard) and the thumb rests on the keyboard.
  `hand.js` `threadRect()` gives the screen's upper 60% in stage pixels every frame, `storyui.js` `placeThread()` puts
  the thread there; `check_hand.mjs` proves the resting thumb stays under it. Stills, reduced motion and a paused story
  skip the glide.
- **Timing.** Messages at 0.6, 2.4 and 4.2 s; a message holds until the next is due, the last one 3.3 s, so the feed is
  back at 7.5 s. A press brings the next message at once; the press with none left walks in. The thread stays up in
  the gap when a pressed message closes before the next one is due.
- **`prev` and "Walk in again"** also stop at the door (nobody skips it), and the thread plays again.
- **Still plain:** the "Continue" panel stays until C21 (it moved to the top of the view, clear of the raised phone);
  the `info` kind, its fact card and `untouchedLength()` are removed.

As built in story-walk-C21 (2026-11-28; waits for Johnny's look):

- **One set of tokens**, declared on `.story-mode` in `web/style.css` (`--toy-font` Fredoka, `--toy-ink` #3a2618,
  `--toy-paper` #fff8ea, `--toy-teal` #1f6f66, `--toy-gold` #ffcf5a, `--toy-red` #b8431f, `--toy-line`, `--toy-drop`,
  `--toy-rad`, `--toy-gap`). Every overlay of the walk reads them: talk box, objective, chips, tap hint, chapter cards,
  phone thread, end card, speech bubbles and their bars, edge arrows, mark chips, caption chip, look-around hint, ear
  meters. `cafe.html` without `?story=1` keeps the old look. Font: one Google Fonts `<link>` in `index.html` and
  `cafe.html`; stills and the browser check wait for it (`document.fonts.load`).
- **Where things sit.** Talk box: bottom 5%, at most 940 px wide, with the round face, the "Me" tab and a teal move-on
  marker whose gold ring is the hold (`--hold`). `storyui.js` writes the box's height to `--talk-h`, so the caption chip
  and the look-around hint ride just above the box and drop to its line when it closes. Objective top left; chips top
  right; ear meters under the chips (at 390 px: chips row, then objective left and meters right).
- **Gone:** the Continue panel with "Headphones help." and the beat dots. At the door a small "tap" pill (not a button:
  a tap on it is a tap on the stage) sits under the top row for the whole `wait` beat.
- **Switch card:** a `title` line can carry `art`; `'ears'` draws cinema bars, "NOW MY EAR" and the two ear icons of the
  ear meters (`earSvg`, `CROSS_SVG` exported from `earmeter.js`), the left one dimmed under a red cross.
- **Hands and the box never share the screen** (`check_dialogue.mjs` proves it for normal and reduced motion): the
  `coffee` line opens at 0.5 s (was 3 s) and closes at 6.2 s, before the cup arrives at 6.3 s (First Mate's default;
  the footsteps it talks about start at 1.5 s); under reduced motion the held cup also shows only from 6.3 s.
- **Sound boxes:** a bubble takes its natural width (`width:max-content`), so one pinned to the right edge is no longer
  squeezed; bubbles pinned to the same side are stacked 8 px apart (`hearing.js`), and the browser check fails on any
  overlap between them.
- **Checks:** the layout sweep of `check_story_input.mjs` runs at 390 and 1280 px; 203 PASS lines.

As built in story-walk-C22 (2026-11-30; waits for Johnny's look):

- **Where the sign stands.** `CHALK_SIGN` in `layout.js` (pure, so `check_path.mjs` reads it): centre (-3.8, -4.95), on the
  sidewalk just past the door toward the kerb, 0.8 m wide and 1.25 m tall, faces along +X and -X. Near the wall it would
  hide behind the row of plants for most of the walk-up; here it is straight ahead of the visitor and grows as they come.
  Only the story walk has it (`opts.walk` and `opts.sign` of `buildOutdoor`).
- **The words are the script's.** `cafe.js` hands the street title's `text` and `sub` to `outdoor.js`, which draws them
  on a 512 x 840 canvas (Fredoka, chalk underline, the fascia's cup, deterministic grain). An edit in `SCRIPT` changes both.
- **The title lands.** A `title` line can carry `land` (`'sign'`). Such a card holds `TITLE_LAND_S` 3.0 s instead of 2.2:
  1.3 s big in the centre (`LAND_START_S`), then 1.7 s of travel to the box `outdoor.signRect()` gives every frame, shrinking
  to the sign's width while the dimming lifts, and fading over the last part. The inner voice opens at 3.2 s (was 2.6) and
  closes at 8.7 s. Reduced motion: no travel, the card cuts.
- **Phones get a crisp face.** Under 600 px the pixel pass leaves the sign about 36 blocks wide and the words cannot be
  read (stills `c22/street-sign-*-p390.png`). So, as on the phone at the door, the words are an overlay: the sign's own
  canvas as a DOM element mapped onto the face's four projected corners (`outdoor.signQuad`, `storyui.js` `quadMatrix`),
  on the `street` beat only, fading in as the face grows from 40 to 80 px wide and out in the beat's last 0.6 s
  (`acts.js` `signFaceAt`), before the door where the phone hand can stand in front of the sign. Desktop keeps the texture.
- **Checks:** `check_path.mjs` keeps every walking beat 0.6 m off the sign's centre, the footprint on the sidewalk, other
  props clear, and the passers-by lanes p3, p5, p6 at least 0.3 m away (nearest: p6, 0.35 m); `check_dialogue.mjs` covers
  `land`, the two holds, `signFaceAt` and `quadMatrix`. `record_story.mjs` takes an optional third argument, seconds.

As built in story-walk-C23 (2026-12-01, overnight run; waits for Johnny's look):

- **The time comes from `sit-again`.** The way out is 7.4 m and the walking limit is 1.6 m/s, so the goodbye cannot fit
  in the old 6 s. `sit-again` is 6.5 s (was 8) and `leave` 7.5 s (was 6, clip time 66.5 to 74); the clip stays 74 s. The
  `sit-again` line opens at 0.5 s so it still closes inside its beat. The walk starts at `BYE.walk` 1.8 s and peaks at
  1.54 m/s (`check_path.mjs`).
- **The goodbye** (`acts.js` `BYE`): the friend's "Bye!" at 0.4 s, his wave from 0.5 s for 1.4 s (`friendByeAt`, the same
  arm pose as his hello, no turn: he already faces the seat), the first-person hand waves back from 0.9 s for 1.5 s
  (`handAt`), then the visitor stands up. The café sound stays full during the goodbye and fades over the walk only.
- **`say` is a new line kind**: a line someone in the scene says out loud. It holds `SAY_HOLD_S` 1.8 s and carries `by`,
  the person's id. It is not drawn in the talk box: `hearing.setSay` puts one bubble of the look over that person's head
  (hidden when he is off screen, never pinned to an edge; his clarity bubble hides meanwhile). The no-WebGL list prints
  it as `Sam: Bye!`.
- **The friend's cup.** He holds a cup in his right hand and gestures with the left while he talks. A sip (`SIP`: 1.8 s,
  0.5 s of quiet on both sides, one every 5 s in a long gap) happens only in the gaps of his own speech (`talk_front` in
  the clip): four sips, near clip time 9.9, 14.9, 35.9 and 40.9 s, so one pair in `sit-two` and one in `sit-mine`.
- **Reduced motion:** the `leave` beat shows its end pose (outside), so the goodbye is not seen there yet; story-walk-C25
  fixes that.
- **Checks:** `check_dialogue.mjs` (the `say` rules, the goodbye order, four sips and none within the margin of his
  speech), `check_story_sound.mjs` (full sound until the walk starts), `check_story_input.mjs` reads the bubble as a line.

As built in story-walk-C24 (2026-12-02, overnight run; waits for Johnny's look):

- **`receipt` is a new line kind**: a paper receipt on screen. It appears whole (no typing), holds `RECEIPT_HOLD_S` 4.6 s,
  and its `text` ("Two ears 68%. One ear 11%.") is what the screen reader and the no-WebGL list get. The numbers come
  from `scriptNumbers(clip)`, never typed; the printed words are `RECEIPT` in `dialogue-data.js` (Johnny edits them in C27).
- **The counter receipt** opens at coffee 6.4 s, just after `HANDOVER.give` 6.3, top left on desktop (tilted 4 degrees),
  left-anchored under the ear meters on phones so the right edge keeps room for a pinned sound bubble (First Mate's fix
  after the first 390 px still, where it covered the "Behind you" bubble). It is the beat's last line, so a press on it
  closes it and moves on to `sit-again`, like any last line (First Mate's call; the brief had a press that only closes it).
- **The end card is ending E1**: the street dims, the big receipt (Courier Prime, two bars, "walk in again" as a bordered
  block, one link "the code" to the repo). No write-up link. Courier Prime rides in the same one Google Fonts `<link>`.
- **Checks:** `check_dialogue.mjs` (the receipt fits the beat and closes by 12 s; `RECEIPT` holds no `%` and no two-digit
  number: "1 coffee" stays), `check_story_input.mjs` (reads the receipt as a line; it overlaps no objective, controls, ear
  meters, pinned bubble or mark chip; the end card's rows, bar widths and its one link).

As built in story-walk-C25 (2026-12-02, overnight run; waits for Johnny's look):

- **The input map** (`storyui.js` inputs block): a press is a click or tap on the empty stage, Space, Enter, Right arrow,
  wheel down (one per 600 ms) or a touch swipe up; `prev` is Left arrow or wheel up. A touch swipe down does nothing now
  (it was `prev`). On seated beats a touch drag is the head turn and never a press, so a swipe up there does nothing; a
  tap still presses. `linesLeft()` tells how many lines a beat still has.
- **Reduced motion:** the `leave` beat holds the seat pose until its lines (the "Bye!") are done, and the friend holds his
  wave while his bubble is up (`friendByeAt(local, hold, bubble)`), so the goodbye is seen without motion.
- **No WebGL:** the steps list is every non-title script line in order, phone and say lines as "Name: text" (10 lines).
- **Checks:** `check_story_input.mjs` section 5 (Enter like Space), new 5b (touch swipes on the door and on a seat beat),
  new 10 (the no-WebGL list); section 8's phone swipes follow the new map; the sound drift stays under 0.3 s (0.231 s).
- **Media:** `docs/research/story-walk/c25/run-door-tap-desktop.mp4` (98 s, one tap at the door) and
  `run-clicked-desktop.mp4` (31 s, clicked through), scaled to 960 px wide for the repo, with contact sheets; the
  fallback at desktop and 390 px.

As built in story-walk-C26 (2026-12-02, overnight run; waits for Johnny's look):

- **Gone:** `web/details.html`, `scripts/check_details_page.mjs`, `tests/test_details_page.py`, the `--page details`
  capture option, about 185 lines of CSS only that page used (`.bigbtn` and `.seg` stay: the plain café uses them), and
  every link and mention (`WRITEUP_URL`, the no-WebGL list's write-up link, the noscript line now links to the code).
  `test_no_link_to_the_write_up_page_is_left` keeps it that way.
- **Nothing else moved on screen:** the street, the seat, the plain café (desktop and 390 px) are pixel-identical before
  and after; the no-WebGL page differs only in its links line. Stills in `docs/research/story-walk/c26/`.
- **Orphaned, kept (Johnny's call):** `web/problem.js`, `advanced.js`, `main.js`, `scene.js`, `perception.js`,
  `timeline.js`, `ui.js`, `floor.js` and `web/scenes/`. The no-orphan test lists exactly these as kept, so any new
  unreachable module still fails. Also left: the plain `cafe.html` cue "Scroll for how it works" points at `#problem`,
  an anchor no page has now (removed in story-walk-C28).

As built in story-walk-C28 (2026-12-02, beyond the plan; waits for Johnny's look):

- **Four accessibility rules are now checked in the browser** (`check_story_input.mjs`, section "11. access"; WCAG 2.2,
  sources in the brain's day log `12-02-2026.md`): every visible control is at least 24 by 24 px at 1280 and 390 px
  (smallest found: 50 by 44 on phones, 86 by 37 on the end card); Tab reaches every enabled control and each shows an
  outline of 2 px or more; no element holds focus over two Tab presses and Tab is never a press; with Pause on, the
  "Bye!" bubble and the counter receipt stay up past their hold times and go again on Play. Nothing in the page had to
  change for these.
- **The dead link is gone:** the plain café's footer line keeps "Computer-made café, not a recording." and loses
  "Scroll for how it works".

As built in story-walk-C29 (2026-12-02, beyond the plan; waits for Johnny's look):

A review crew read the code of C23 to C26 and found three defects; each is fixed and has a check.

- **The receipt waits for the cup.** Two quick presses at the start of `coffee` used to open the receipt about 5 s
  before the hand-over, because a press opens a beat's next line at once. The receipt line is now `anchored`: while the
  clock runs, a press before its time (6.4 s) closes the line on screen and does nothing more; the receipt opens with
  the cup and no press skips it ("every line shows once, none skipped" still holds over 200 random pressed runs).
  Paused, a press still steps to it, so reduced motion (which starts paused) is unchanged. A first try that let the
  press move on to the next beat was dropped: it skipped the receipt, against that rule.
- **The no-WebGL list prints the receipt sentence once** (it was a step of the list and again a line under it).
- **A held key is one press** (`e.repeat` is ignored): holding Space, Enter or Right no longer races through the walk.
- Also removed: two CSS rules nothing used (`.eyebrow`, `.story-end-line`).

### Decided by Johnny on the page (2026-11-26)

| Question | His answer |
|---|---|
| Look | **A, pixel box**: dark panel, cream pixel border, amber name tab, pixel font |
| Pace | **Wait a bit, then go**: a line types out, a ring fills for about 4.5 s, then it moves on by itself; a click moves on at once. No Auto switch. The typing effect stays. He left "keep the row of dots" unticked, so the dots go (First Mate's reading; he can overrule) |
| Who talks in the box | **His inner voice and the facts only.** Overheard speech stays in the floating bubbles, as today. No new sound |
| The write-up | **A results screen plus a notebook** of fact cards. No article page; `web/details.html` goes |
| Phone hand | **Shorten the thumb** so it reaches mid screen, then show him |
| Order | Phase by phase, each closed by his look |

Two facts found while planning: the café voices are LibriSpeech audiobook sentences, so no written dialogue with the
friend is possible without new speech; and no sound in `cafe_v5` calls a coffee order, so the old line "Someone calls
my order" is dropped.

### Pieces on screen

| Piece | Kind | Where | Behaviour |
|---|---|---|---|
| Talk box | `think` | bottom, 4% side gaps, 5% from the bottom | name tab "Me"; text types at 38 letters per second; a move-on marker (amber triangle in a ring) bottom right |
| Fact card | `info` | top centre, 9% from the top | amber title bar, appears whole with a short pop |
| Chapter card | `title` | whole stage, dark scrim | big title, small amber subtitle |
| Objective | per beat | top left | one short line, changes with the beat |
| Results screen | end beat | centre | two bars (two ears, one ear), "Walk in again", "Notebook", "The code" |
| Notebook | overlay | whole stage | the fact cards again, each with one picture and one more paragraph |

Pixel-box tokens (the mock-up's "Look A"): panel `#1b1613` at 95%; border 3 px `#f4e9d4`; outer ring 3 px `#1b1613`;
hard shadow `7px 7px 0` black at 50%; square corners; name tab `#ffb347` with `#1b1613` text and a 3 px `#1b1613`
border, sitting on the box's top-left edge; fact-card border and title bar `#ffb347`. Font: "Pixelify Sans" 400/600
through one Google Fonts `<link>` with `display=swap` (the site already loads three.js from a pinned CDN; no font
file is downloaded into the repo), fallback `ui-monospace, Menlo, Consolas, monospace`. Type floor 14 px; the box
holds two lines on desktop and up to four at 390 px; a line is at most 90 characters.

The bottom of the view is busy today. Everything there is re-seated so nothing sits under the box: the caption chip
moves to just above the box; the ear meters and the Pause / Stay / ear / Sound chips move to the top right and take
the pixel look; the first-person hands (phone, wave, cup in `hand.js`) are raised so the whole phone screen and the
cup stay above the box at both sizes. The fact card must not hide a speech bubble (it does in the mock-up's "Sound
marks" still): when a bubble sits under the top centre, the card slides to a free top corner.

Reference stills of the chosen look, taken from the mock-up: `docs/research/story-walk/c18-plan/look-a-talk-box.png`,
`look-a-fact-card.png`, `look-a-chapter-card.png`.

### The script

`web/cafe/dialogue-data.js` (new, pure, node-checkable) holds `SCRIPT`: per beat id an optional `obj` and a list of
lines `{ at, kind, who, text, sub }`. `at` is seconds inside the beat (the story clock's `local`) at which the line
appears when nobody clicks. Draft (Johnny edits the words in story-walk-C23):

| Beat (length) | at | Kind | Words | Objective |
|---|---|---|---|---|
| `street` (10 s) | 0 | title | Second Ear / A walk to a café | none |
| | 2.6 | think | I'm deaf in my left ear. Come with me. | |
| `wait` (6 s, was 4) | 0 | think | My friend's already inside. One second. | Go inside |
| `enter` (7 s) | 1 | info | Sound marks: Each ripple is a sound the computer found. The faint ring is where the sound really is. | Find your seat |
| `sit-two` (23 s) | 1 | think | Two ears. I can tell where every sound is coming from. | Sit and listen |
| | 16 | info | Two ears: The computer model found 68% of the sounds in this café. | |
| `switch` (3 s) | 0 | title | Now my ear / Left ear: off | Sit and listen |
| `sit-mine` (15 s) | 4 | think | I hear a voice. I can't make out the words. | Sit and listen |
| | 10 | info | One ear: Same café, same model, one ear. It found 11%. | |
| `coffee` (12 s) | 3 | think | A noise behind me. Or beside me? I can't tell. | Get your coffee |
| `sit-again` (8 s) | 1 | think | Same café. I just get half of it. | Sit and listen |
| `leave` (6 s) | none | | | Head out |
| `end` | results screen | | | none |

In `sit-two` the box is empty for most of the left talker's sentence (beat seconds 7 to 11.7), so the eye goes to the
bubbles. In `sit-mine` the inner-voice line is on screen while that voice speaks (beat seconds 3.2 to 9.5), on
purpose. The two percentages are read from `web/clips/cafe_v5.json` at load, never typed by hand. Untouched
walk: 10 + 6 + 74 = 90 s.

### How a line lives (pure state machine in `dialogue-data.js`)

State `{ beat, k, shown }`: `k` is the next line to show, `shown` is `null` or `{ k, age }` with `age` in seconds.

- `dialogueTick(d, story, dt)`: a new story beat (or restart) resets to `k = 0`. Paused: nothing moves. A shown line
  ages; when `age` reaches its typing time plus its hold (4.5 s; 2.2 s for a chapter card) it closes and `k` moves on.
  With nothing shown, line `k` opens once `story.local >= at`.
- `dialoguePress(d, story)` returns `{ d, action }`. Still typing: finish the typing. Otherwise close the line and
  open the next line of the beat at once; if the beat has no line left, `action` is the story's `next`. So every
  press moves the script exactly one step.
- `dialogueView(d, story)` gives the renderer `{ kind, who, text, sub, typed, done, ring, obj }`; `ring` is the
  0 to 1 fill of the hold and is drawn from this value, so Pause freezes it.
- Typing time is `text.length / 38` s for `think`, 0 for cards, and 0 for everyone with `prefers-reduced-motion`.
- Under "Stay" the beat loops but its lines do not replay.
- Node check (`scripts/check_dialogue.mjs`, pytest wrapper): every line fits before the next one and before its
  beat ends when untouched; an untouched run shows every line once and reaches the end in 90 s; a press never skips
  a line; text is at most 90 characters.

### Input

Click or tap on empty stage, Space, Enter, Right arrow, wheel down (one step per 600 ms), swipe up: **press**.
Left arrow, wheel up: the story's `prev` (lines replay). A drag that turns the head on a seated beat is not a press.
The first press of a visit also starts the sound (`click`); until then the Sound chip reads "Turn sound on".
Pause, Stay, the ear chip and Sound keep their jobs. The beat dots and the Continue button are removed.

### Results screen and notebook

The end card becomes a pixel panel "The café, counted" with the two bars, then "Walk in again", "Notebook" and
"The code" (GitHub). The notebook is an overlay inside the stage, not a page: about six cards (Sound marks; Two ears;
One ear; How the model listens; How the café sound was made; Why I built this), each a title, one picture and two
short paragraphs. The text is drafted from what `web/details.html` and the README already say; every number comes
from a results or clip JSON file. After that `web/details.html`, its styles, `scripts/check_details_page.mjs`,
`tests/test_details_page.py` and the `--page details` capture option are removed (they stay in git history), and
the no-WebGL fallback lists the script lines and the results instead of the old story lines.

### Checks added

- `scripts/check_dialogue.mjs` (above) and `scripts/check_hand.mjs` (thumb tip never past 55% of the phone screen's
  height; hands clear of the box).
- `scripts/check_story_input.mjs` (real browser): a press finishes typing, the next press opens the next line, a
  press on a beat with no line left moves to the next beat, an untouched run reaches the results screen, the box
  never overlaps the caption chip, the ear meters or the phone, at 1280 and 390 px wide.
- Stills per beat at desktop and 390 px in `docs/research/story-walk/c<chunk>/`.

As built in story-walk-C30 to C33 (2026-12-11, from Johnny's review of the final page on 2026-12-10):

- **C30, his words.** The lines of `street`, `sit-two`, `sit-mine` and `sit-again` are his (the script table above). Two
  of them are longer than the 90 letters a box holds, so each is two boxes, cut at a sentence end or a comma; nothing
  was shortened. A `think` line may carry its own `hold` (seconds it stays after its typing), because three beats are
  too short for two lines at the usual 4.5 s: `street` 1.7 and 2.0 s, `sit-two` 1.9 and 2.0 s (the box is empty again
  by 6.92 s, before the left talker), `sit-again` 1.4 and 1.45 s. `check_dialogue.mjs` holds every line to at most 23
  letters per second (typing time plus hold); the fastest is the second `sit-again` line, 22.4. That line carries an
  unseen break point (U+200B) after each slash so a narrow box wraps there and not inside "recognition".
- **C30, no receipt at the counter.** The `receipt` line kind, `RECEIPT_HOLD_S`, the `anchored` rule of story-walk-C29
  and the `.story-receipt` element and styles are gone. Both numbers are seen only on the end card. The no-WebGL page
  prints them as one sentence under its steps list (`resultText`, class `story-steps-result`).
- **C31, ball hand.** The first-person hand is one skin ball (`HAND_R` 0.05 m) on a sleeve arm in all three modes, like
  the café people: behind the phone, showing past its right and bottom edges; against the right side of the cup; on
  the raised arm for the wave. No fingers, thumb, palm, wrist, nails or knuckles. The phone's feed still moves by
  itself every 2.4 s (`feedPhase`). `check_hand.mjs` proves the ball touches the phone and the cup from outside.
- **C32, the counter.** Cause of "my body clips right through the counter": `world.js` places each counter piece with
  its centre on z 3.49, so the bar's front is z 3.228 and the deeper cabinet piece (x 1.943 to 2.946) comes out to
  z 2.965; the `coffee` path went through that cabinet at (2.35, 3.1) and `check_path.mjs` measured the counter from
  its centre line. Now the path turns in at (2.4, 2.4) and stands at (3.2, 2.72), 0.51 m in front of the bar; the
  stools are two (x 3.7 and 4.3; the one at 2.9 went); the barista faces `WAYPOINTS.counter`; `check_path.mjs` reads
  the six pieces from their GLB files, mirrors the placement and keeps a 0.3 m body radius off every piece.
- **C33, the old viewer's scripts.** `problem.js`, `advanced.js`, `main.js`, `scene.js`, `perception.js`,
  `timeline.js`, `ui.js`, `floor.js` are deleted; the site test allows no unreached module. The older scene files in
  `web/scenes/` stay: scripts and tests under `src/`, `scripts/` and `tests/` still write or read them, and
  `coffee_shop_v5.json` is the café's own data.

As built in story-walk-C35 to C37 (2026-12-11, from Johnny's first look at the live site):

- **C35, loading.** From the first paint to the first drawn frame the visitor sees one card: the walk's title, its
  sub-title and three dots, no control. The card is in `index.html`'s own markup (`#story-load`, shown only where
  scripts run: `html.js`), so it is up before `cafe.js` and three.js have loaded; `site.js` hands it to
  `mountCafe(root, { story: true, loadCard })`. `cafe.js` writes the two lines again from the script's title line,
  puts `.story-mode` and `.story-loading` on the root at once (the plain café's title box, slider and rows are never
  seen; `.story-loading` also hides the bottom row, the ear meters and the story's screen layer), and `endLoading()`
  fades the card out when the page is marked ready, on the fallback page and on a failure. A page without the card
  in its markup (`cafe.html?story=1`) gets one from `cafe.js`. The no-WebGL steps page takes `.story-mode` off again,
  since its plain controls carry the audio.
- **C36, the tap chip.** `.story-tap`: letters `clamp(26px, 2.8vw, 34px)`, mark `clamp(42px, 4.4vw, 54px)`.
- **C37, two clocks in the walk.** `t` is the café's clip time and comes from the beat (`clipTimeAt`); `tv` is the
  street's clock (passers-by, cars) and runs on the wall clock while the walk runs. `tv` never follows the audio: the
  café clip is seeked by the beats and restarted on Play, which used to move everyone outside. On Pause `tv` holds;
  `restartVisual()` restarts it from where it stands (also when sound starts). `window.__cafe.getStreetT()` reads it.
