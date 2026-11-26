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
| 1 | `wait` | 4 s, then moves on by itself (Johnny 2026-11-26); "Continue" jumps at once | standing at the door; a first-person right hand scrolls a phone on a loop | two | street clip keeps looping (if clicked) | "Turn sound on" filled button until the first click; "Headphones help." |
| 2 | `enter` | 7 s | door to the seat; the friend waves, the visitor's hand waves back, sit | two | café clip from t = 0; sound marks begin | "A café is a lot of sound at once." |
| 3 | `sit-two` | 23 s (to t = 30) | seat, free look | two | t 7 to 30 | "With two ears you know where each sound is." |
| 4 | `switch` | 3 s | seat | two to mine | t 30 to 33 | "Now my ear." |
| 5 | `sit-mine` | 15 s | seat, free look | mine | t 33 to 48 | "I hear a voice. I can't make out the words." (from the clarity data) |
| 6 | `coffee` | 12 s | seat, counter, seat | mine | t 48 to 60 | "Someone calls my order. I don't know from where." |
| 7 | `sit-again` | 8 s | seat, free look | mine | t 60 to 68 | none |
| 8 | `leave` | 6 s | seat to the door, then back along the street we came (Johnny 2026-11-25) | mine, fading out | t 68 to 74, fades | none |
| 9 | `end` | waits | outside, walking away slowly | none | off | one result line, links, "Walk in again" |

Untouched, the whole walk takes 88 s: 10 s walk-up, 4 s at the door, 74 s of café clip (target 60 to 90 s). With `cafe_v5` the left talker says one
sentence with two ears (t 12.3 to 18.7, beat 3) and a different sentence with my ear (t 36.2 to 42.5, beat 5); the
friend in front keeps talking with fresh lines and is quiet while the left talker speaks.

Transitions: `next` (click on empty space, wheel down, swipe up, Right or Space) jumps to the start of the next
beat; `prev` (wheel up, Left) to the start of the previous one; the beat dots jump anywhere. Wheel input is
debounced to one step per 600 ms. "Stay" holds a seated beat (3, 5, 7) for as long as the visitor likes while
the clip loops that beat's stretch. "Walk in again" restarts with the same walk-up along street A (Johnny, 2026-11-25:
leave the way we came).

Sound needs a user gesture, so the walk-up is silent until the visitor clicks anything; the page opens already walking (Johnny, 2026-11-25: no start screen), and at the door it stands with the phone for 4 s and then walks in by itself (Johnny, 2026-11-26: the walk carries on without a click). Until the first click the Sound button reads "Turn sound on"; a visitor who never clicks sees the whole walk silent. "Continue" skips the wait and starts the sound.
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
