# Second Ear viewer

Static page, no build step. Three.js 0.186.1 is loaded from jsDelivr (needs internet).

Run locally from the repo root:

    uv run python -m http.server -d web 8000

then open http://localhost:8000 and use headphones. Do not open `index.html` as a `file://` URL
(the browser blocks loading the JSON files).

Data for the advanced (earlier) viewer:

- `scenes/coffee_shop.json`: room, furniture, listener, sources.
- `clips/coffee_shop_<both|left|right>.json`: model output per ear mode (format v1, see
  `src/secondear/export/viewer_json.py`). Until trained models exist these are previews (true
  positions shown as the prediction, `metrics.preview = true`); regenerate with
  `uv run python scripts/export_coffee_shop_preview.py`.
- `clips/coffee_shop.mp3`: 30 s binaural audio.

URL parameters of the advanced viewer (for screenshots and tests), all optional:
`?cam=orbit|chair&t=<seconds>&ears=both|left|right&play=0`. They set the state on load; the page
never autoplays (audio needs a click), so `play=0` is the default behaviour.

## Pages

| page | what it is |
|---|---|
| `index.html` | the story walk: one full-screen stage (`<section class="cafe-hero" id="showcase">` holding `<div id="cafe-root">`, 100vh then 100dvh, `html, body { overflow: hidden }` on this page only). It opens already walking, with no start screen. `cafe/site.js` mounts it with `mountCafe(root, { story: true })`. A `<noscript>` line says the walk needs JavaScript and links to the code. |
| `cafe.html` | the standalone dev and capture page for the same mount (see below) |

The walk ends on a receipt with both numbers, "walk in again" and "the code". The two numbers are shown nowhere before that (Johnny, 2026-12-10; the small receipt at the counter went in story-walk-C30).
The earlier viewer's scripts were removed in story-walk-C33 and are in git history.

## The story walk

`cafe/cafe.js` runs the walk when it is mounted with `{ story: true }` (or `?story=1` on `cafe.html`, for stills):
the beat table in `story.js` (street, wait, enter, sit-two, switch, sit-mine, coffee, sit-again, leave, end) drives
the camera, the café and street sound, the marks and the screen layer. The words are a script in `dialogue-data.js`:
per beat an objective line and a list of lines (the inner voice in a talk box, chapter cards, the friend's messages
on the phone at the door, the friend's "Bye!" in a speech bubble over his head). A line opens at its time, an inner-voice line types out, it stays 4.5 s (or its own shorter hold where a beat is short) and moves on by
itself; a press (click or tap on empty stage, Space, Enter, Right, wheel down, swipe up outside the seat) only finishes the typing of the line on screen or closes it; it never moves the walk, and the next line opens by itself at its own time.
At the door a press is one step: it brings the next message, and with none left it walks in. With reduced motion, while the walk is paused (how that visitor starts), a press still steps through the lines and the beats. Left and wheel up go back a beat; a swipe down does nothing, and on a seated beat a touch drag turns the head and is never a press. Everyone stops at the door (`wait` has no
length): three messages arrive on the raised phone, it goes back to its feed, and the walk stands there until a press;
from that press the rest plays by itself, 74 s. The messages are DOM text laid over the 3D phone's screen
(`hand.js` `threadRect`, `storyui.js` `placeThread`), because the pixel pass cannot carry a sentence on a phone screen.
On the street the title card starts big in the centre, then flies to the chalk A-board on the sidewalk (`layout.js` `CHALK_SIGN`, built in `outdoor.js`; `signRect` gives its place on screen, `storyui.js` `placeSign` moves the card) and fades there.
The screen layer also carries Pause, Stay, the ear chip and Sound (no sideways scroll at 390 px, 14 px
minimum text; every control is at least 24 px, shows a focus ring and is reached by Tab). On the end beat the street
dims and a big receipt shows the numbers with bars: found (two ears 36%, one ear 10% on this clip) and guesses that were right
(two ears 23%, one ear 4%), read from the café clip's JSON, never typed. Café decoding was retuned on 20 practice
cafés (next-run-C2), so found fell and right rose. The card also has "walk in again" and one link, "the code".

Story modules in `cafe/` (all plain ES modules):

| file | job |
|---|---|
| `story.js` | the beat table and the pure state machine (clock, jump, Stay, click) |
| `dialogue-data.js` | the script (`SCRIPT`) and its pure state machine: `dialogueTick`, `dialoguePress`, `dialogueView`; the two percentages are read from the café clip's JSON |
| `clip.js` | the name of the café clip the site plays (`CLIP`, `SCENE`, `STYLE`): one line swaps the voice style; the node checks and the Python tests read it too |
| `path.js` | the camera path: named waypoints and `poseAt(beatId, u)` in room metres |
| `storycam.js` | puts the camera on the path for walking beats and hands seated beats to `firstperson.js` |
| `storysound.js` | the per-beat sound table: café and street levels and which ear |
| `marks-data.js` | the pure data of the sound marks: the model's guesses steadied over about 0.3 s, plus the true places |
| `marks.js` | draws the marks over the café: ripples, edge arrow chips, faint true rings |
| `storyui.js` | the screen layer and inputs: draws what `dialogueView` returns, sends presses through `dialoguePress`; also the no-WebGL numbered steps (`createStorySteps`) |
| `hand.js` | the first-person hand: phone, wave, cup |
| `acts.js` | the timed acts: the friend's wave, the wave back, the cup hand-over, the goodbye on `leave`, the friend's sips of coffee |

**No WebGL** (or `?nowebgl=1` on `index.html`, or a renderer error): the walk cannot run, so the page shows the
still image (`assets/cafe/fallback.jpg`), the script's lines as a numbered list of steps, then one sentence with both numbers
and the link to the code, and the café controls underneath (Play, time, Listen as with the ear switch, Sound), which keep
the audio working.

Honesty notes (computed from the model's output, which exists for the seat only):
- The café clip is `clips/cafe_v6_words` (since 2026-12-11): the friend says hello as you walk in ("Hey! Over here!",
  with his wave), the talk leaves gaps for your answers, he is quiet while you are at the counter, and after his "Bye!"
  (on the bubble, 0.4 s into the leave beat) he says nothing. The voices are cartoon voices that say real words (style `words`,
  Johnny's pick): a text-to-speech voice (Kokoro-82M) says each written line slowly, the melody of the line is made 1.8 times larger, and the recording is
  played 1.5 times faster, the old cartoon trick (Johnny's pick of six samples, 2026-12-15; `scripts/make_speech_v6.py`, needs the `tts` extra: `uv run --extra tts ...`). Each voice
  fits the character's look (the friend and the man behind masculine, the guest on the left feminine).
  The lines live in `src/secondear/scene/coffee_shop_v6.py` (`LINES`). A second style, `babble`, is built from the same
  lines with the same pipeline and is the one-line swap: every letter is one short voiced grain of a LibriSpeech reader,
  so the words cannot be understood by ear and only the bubbles show them (`clips/cafe_v6_babble`, 65% and 32%).
  Rebuild: `render_cafe_v6.py <style>`, `export_cafe_v6.py <style>` (both models, GPU), `add_words_cafe_v6.py <style>`,
  `clarity_cafe.py --clip ... --scene ...`, then `STYLE` in `cafe/clip.js`.
- The café sound is computed for the seat only. On the walk in and during the coffee beat the same mix plays,
  turned down, and it is approximate.
- Marks while walking stay at their room positions (door to seat, coffee), which is an approximation.
- The street has sound but no marks; the model was not run on the street clip.
- The marimba tune (`clips/tune.mp3`) plays on the street and at the door, fades out over the first 2.5 s of walking in, and returns at a quarter level on the end card. It is the walk's score, so the ear switch does not change it.

## Showcase: the pixel café

**Loading.** While the page loads the visitor sees one loading card (the walk's title and three dots, no buttons):
it is in `index.html`'s markup, and `cafe.js` removes it when the first frame is drawn; the walk then plays by itself.
In the walk the street has its own clock (`tv`, wall time, held on Pause); the café's time comes from the beat.

**Landing stage.** The café (the walk) is all of `index.html`. The plain café, without the story, is what
`mountCafe(root)` builds when no story option is given (this is `cafe.html` without `story=1`). Its title, caption,
controls (Play, scrubber, View, Listen as, Sound) are overlaid on the scene (dark palette, 14 px minimum, two rows
under 1000 px). It starts silent and alive on load, driven by a visual clock (`performance.now`, looping 0..30 s);
the first tap on Play or Sound starts the audio at the current time and from then `audio.time()` is the clock. The
audio loops seamlessly (`loop: true` in `createAudio`), so scene, bubbles and captions loop with it. With
`prefers-reduced-motion` nothing auto-runs: the still frame is shown with Play. The seat view turns a full 360
degrees (arrow keys too; pitch stays at 35 degrees); edge bubbles say "behind you" for a talker at your back.

`cafe.js` builds all its own DOM inside the root (every id and class starts with `cafe-`; styles are in
`style.css` under `.cafe-root`).

Modules in `cafe/` (plain ES modules, three.js from the importmap, no build step):

| file | job |
|---|---|
| `cafe.js` | `mountCafe(root, opts)`: DOM, data, renderer, loop, clock, controls, fallback, `window.__cafe` |
| `site.js` | mounts the walk on `index.html` (`{ story: true }`) |
| `world.js` | room and Kenney furniture from `assets/cafe/`, lights, door |
| `pixel.js` | low-res render target, nearest-neighbour upscale, Bayer dither + warm palette |
| `people.js` | round-head people at every source, pure function of the audio time |
| `audio.js` | one AudioBuffer and one clock; the ear switch ("My ear" plays the right channel on the right side only; the left side is silent) |
| `firstperson.js` | seat camera with drag, touch and arrow-key look |
| `overview.js`, `markers.js`, `geo.js` | orbit overview with truth rings and the two models' guess pucks; the 20 degree great-circle hit rule; shared geometry |

Data: `clips/cafe_v3.json` (sources, truth, both models' guesses, metrics; under 2 MB) and
`clips/cafe_v3.mp3` (30 s stereo), plus `scenes/coffee_shop_v3.json`. Regenerate with
`uv run python scripts/export_cafe_v3.py`. Audio credits are in `CREDITS.md`.

Assets: `assets/cafe/*.glb` are Kenney Furniture Kit pieces (CC0; folder under 8 MB, every file listed
in `assets/cafe/LICENSES.md`). `assets/cafe/fallback.jpg` is the still shown without WebGL.

Behaviour:
- No WebGL (or a renderer error): the still image replaces the canvas; Play/Pause, the slider, the ear
  switch and the caption keep working. The View switch is hidden.
- The render loop stops while the café is scrolled out of view or the tab is hidden, and resumes on return.
- Canvases under 600 px wide use the lower pixel target, pixel ratio 1, no shadows.
- `window.__cafe.fps()` is the average frame rate over the last 2 s of rendered frames; add `?fps=1` to the
  page URL to show it in the corner of the café.

`cafe.html` is the standalone dev page for the same mount. Only there, URL parameters are honoured (on `index.html` only `nowebgl=1` and `fps=1` are read):
`still=1` (draw one frame, set the title to `ready errors=N`), `t=<seconds>`, `cam=seat|top`, `yaw=<deg>`,
`ear=two|mine`, `mode=overview`, `nowebgl=1` (force the fallback) and `story=1&beat=<id>&u=<0..1>&side=arrive|exit` (one beat of the walk).

Scripts (need headless Chrome and the dev server on port 8777; they start one if it is down):
- `scripts/capture_pixel_cafe.py`: screenshot with an error check; `--page index` shoots the walk (`index.html`),
  `--nowebgl` the fallback, `--story --beat <id>` one beat. Output goes to `docs/research/pixel-cafe/` unless `--out` says otherwise.
- `scripts/record_pixel_cafe.py`: the 30 s walkthrough as `docs/research/pixel-cafe/recording.gif`.
- `scripts/check_overview_markers.mjs`: node check of the overview marker maths (`node scripts/check_overview_markers.mjs`).

Checks (node; the browser ones need Chrome, the rest only node):
- `scripts/check_story.mjs`: the beat table and state machine against the café clip (`cafe/clip.js`).
- `scripts/check_dialogue.mjs`: the script and its state machine: every line fits when nobody presses, untouched the walk stands at the door, one press there shows every line once and ends 74 s later, a press never skips a line, at most 90 characters a line.
- `scripts/check_path.mjs`: the camera path against the café layout, the street props and the walkers.
- `scripts/check_story_sound.mjs`: the per-beat sound table against the beat table.
- `scripts/check_marks.mjs`: the sound-marks data against the café clip (`cafe/clip.js`).
- `scripts/check_ring.mjs`: the seat-view ring data (`ringDots` in `cafe/marks-data.js`): screen angle = -(az - camera yaw) wrapped, truth only from `marksAt`, on the real café clip. The ring (`cafe/ring.js`, older café page only, seat view) shows where the active model thinks sounds are, and the "Show the answer" button adds the true directions as ticks outside it.
- `scripts/check_listener.mjs`: the moving-listener ground: `scenes/walk_path.json` (written by `node scripts/export_path.mjs`) and `markPosition` / `listenerAt` with a listener pose.
- `scripts/check_street_sync.mjs`: the street picture and the street sound agree: each moving car's direction from the listener matches the sound track's azimuth (10 degrees) and its closest approach the sound's (0.3 s); the street clock (intro once, then only the loop window); `clips/street.json` listener equals `scenes/street_path.json`.
- `scripts/check_story_input.mjs`: the walk in real headless Chrome (a press finishes or closes the line and never cuts the walk forward, except at the door; click, wheel, keys, Stay, Pause, swipe, end card; untouched the walk waits at the door with the messages on the phone, then one press there runs the 74 s to the end card with every line once; 390 px, 14 px floor, no console errors).
