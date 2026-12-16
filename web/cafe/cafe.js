// Pixel café entry: builds its own DOM inside `root`, then wires room + pixel pass + seat camera +
// audio clock + controls. Every id/class it uses starts with `cafe-` so it can live on index.html.
// Capture params (t, still, cam, yaw, ear, mode, nowebgl, story, beat, u) are read only when opts.capture is true (cafe.html).
// mountCafe(root, { story: true }) (index.html) runs the story walk (story.js beats, storycam.js camera on path.js); ?story=1 does the same in capture mode;
// without either the page is the plain café. In the walk, ?nowebgl=1 also forces the fallback (still image + numbered story lines + audio).
// No WebGL (or a renderer error): a still image replaces the canvas; audio, slider, ear switch, caption keep working.
import { createPixelPass } from './pixel.js';
import { buildPeople } from './people.js';
import { activeAt } from './geo.js';
import { createAudio, createStreetAudio } from './audio.js';
import { createHearing } from './hearing.js';
import { wordsLost, NOTE_TEXT, LOOK_LEFT_TEXT, liveDir, captionLabel } from './hearing-data.js';
import { markPosition } from './marks-data.js';
import { createFirstPerson } from './firstperson.js';
import { BEATS, initialState, tick as storyTick, act as storyAct, clipTimeAt, beatIndex, earAt } from './story.js';
import { soundAt, FADE_MS, TUNE_LOOP_S } from './storysound.js';
import { CLIP, SCENE } from './clip.js';
import { createMarks } from './marks.js';
import { createRing } from './ring.js';
import { createEarMeter } from './earmeter.js';
import { createStoryCam } from './storycam.js';
import { createPhoneHand } from './hand.js';
import { friendWaveAt, friendByeAt, baristaAt, handAt, signFaceAt } from './acts.js';
import { createStoryUI, createStorySteps } from './storyui.js';
import { BEAT_TIME } from './path.js';
import { SCRIPT } from './dialogue-data.js';
import { streetClockFromWall } from './street-data.js';

const FALLBACK_SRC = 'assets/cafe/fallback.jpg';
const FALLBACK_ALT = "A pixel-art café seen from Johnny's seat: a friend sits across a small round table, with the door on the left and the counter behind.";

const TEMPLATE = `
<div class="cafe-stage" role="group" aria-label="A warm pixel-art café seen from Johnny's seat">
  <div class="cafe-fps" hidden></div>
  <div class="cafe-top">
    <div class="cafe-intro">
      <p class="cafe-title">Second Ear</p>
      <p class="cafe-tag">I'm deaf in my left ear. Sit in my seat.</p>
    </div>
    <div class="cafe-legend" hidden>
      <p class="cafe-live" aria-live="polite"></p>
      <details class="cafe-keybox">
        <summary>What the markers mean</summary>
        <ul class="cafe-key">
          <li><i class="cafe-sw cafe-sw-two"></i> Teal: two ears</li>
          <li><i class="cafe-sw cafe-sw-one"></i> Pink: one ear (right)</li>
          <li><i class="cafe-sw cafe-sw-truth"></i> Yellow ring: where the sound really was</li>
          <li><i class="cafe-sw cafe-sw-fill"></i> Filled: within 20&deg; of a real sound. Hollow with an x: a miss</li>
        </ul>
        <p class="cafe-clipline"></p>
      </details>
    </div>
  </div>
  <div class="cafe-bottom">
    <div class="cafe-hint">Drag to look around, all the way round</div>
    <p class="cafe-caption" aria-live="polite">Quiet café</p>
    <div class="cafe-bar">
      <div class="cafe-controls cafe-row1">
        <button id="cafe-play" class="bigbtn" type="button">&#9654; Play</button>
        <input id="cafe-time" class="cafe-time" type="range" min="0" max="74" step="0.05" value="0" aria-label="Time in the clip">
        <output id="cafe-time-out" class="cafe-time-out" for="cafe-time">0.0 / 74.0 s</output>
      </div>
      <div class="cafe-controls cafe-row2">
        <span class="cafe-view-row">
          <span class="cafe-lbl" id="cafe-mode-lbl">View:</span>
          <span class="seg" role="group" aria-labelledby="cafe-mode-lbl">
            <button type="button" id="cafe-mode-seat" aria-pressed="true">Sit in my seat</button>
            <button type="button" id="cafe-mode-over" aria-pressed="false">See from above</button>
          </span>
        </span>
        <span class="cafe-ear-row">
          <span class="cafe-lbl" id="cafe-listen-lbl">Listen as:</span>
          <span class="seg" role="group" aria-labelledby="cafe-listen-lbl">
            <button type="button" id="cafe-ear-two" aria-pressed="true">Two ears</button>
            <button type="button" id="cafe-ear-mine" aria-pressed="false">My ear</button>
          </span>
        </span>
        <button type="button" id="cafe-sound" class="cafe-sound" aria-pressed="false">Sound: off</button>
      </div>
      <p class="cafe-ear-status" aria-live="polite">Two ears: both sides play normally. Headphones work best.</p>
    </div>
    <p class="cafe-cue"><span>Computer-made café, not a recording.</span></p>
  </div>
</div>
`;

// The words of the chalk sign are the street title's, from the script (never typed a second time); null when no line lands there.
function signWords() {
  const line = SCRIPT.street.lines.find((l) => l.land === 'sign');
  return line ? { title: line.text, sub: line.sub } : null;
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    return true;
  } catch (e) {
    return false;
  }
}

export async function mountCafe(root, opts = {}) {
  const capture = !!opts.capture;
  // error counter for ?still=1 (window errors + console.error calls since load)
  let errors = 0;
  window.addEventListener('error', () => { errors++; });
  window.addEventListener('unhandledrejection', () => { errors++; });
  const origError = console.error;
  console.error = (...a) => { errors++; origError.apply(console, a); };

  const q = new URLSearchParams(capture ? location.search : '');
  const still = q.get('still') === '1';
  const camMode = q.get('cam') || 'seat'; // legacy static top camera (captures); 'free' = pos/look/fov params
  const fixedCam = camMode === 'top' || camMode === 'free';
  const startMode = q.get('mode') === 'overview' ? 'overview' : 'seat';
  const yawDeg = parseFloat(q.get('yaw') || '0') || 0; // seat camera yaw, + = turn left
  const earParam = q.get('ear') === 'mine' ? 'mine' : 'two';
  const forceNoGl = q.get('nowebgl') === '1' || (!!opts.story && new URLSearchParams(location.search).get('nowebgl') === '1');
  const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const showFps = new URLSearchParams(location.search).get('fps') === '1';
  let DUR = 74; // set from the clip's duration_s as soon as it has loaded (below), before anything uses it
  let earNow = earParam; // 'two' | 'mine', follows the Listen as toggle (also in ?still=1 captures, where there is no audio)
  let t = Math.min(DUR, Math.max(0, parseFloat(q.get('t') || '0') || 0));
  // ?story=1: the story clock drives the beat; t is the café clip time (held at 0 on the street), tv the visual clock for the street
  let storyOn = !!opts.story || q.get('story') === '1';
  let story = storyOn ? initialState() : null;
  let tv = t;
  let storyDt = 0; // seconds since the last drawn frame, for the camera blend (0 on redraws)
  if (storyOn && still && q.get('beat')) { // ?story=1&beat=<id>&u=<0..1>&still=1: that beat, u of the way through it
    const i = beatIndex(q.get('beat'));
    const b = BEATS[i];
    const u = Math.min(1, Math.max(0, parseFloat(q.get('u') || '0') || 0));
    story = { ...initialState(), i, clicked: b.id !== 'wait', local: u * (b.len ?? (b.id === 'end' ? BEAT_TIME.end : 10)) };
  }
  if (storyOn && reduced && !still) story = { ...story, paused: true }; // reduced motion: the story waits for the visitor
  const storyClip = () => (story ? clipTimeAt(story) ?? 0 : null); // café clip time of the story's beat (0 when it has none)

  // ---------- DOM (all inside root) ----------
  root.classList.add('cafe-root');
  root.innerHTML = TEMPLATE;
  const $ = (sel) => root.querySelector(sel);
  const stage = $('.cafe-stage');
  // The walk: while the page loads there is only a loading card, no café control and no button (Johnny, 2026-12-11).
  // .story-mode is on from here (it hides the plain café's title box, slider and rows); the card goes when the first frame is up.
  // index.html has the card in its own markup, so it is on screen before any script has loaded (opts.loadCard); other pages get one here.
  let loadCard = null;
  if (storyOn && !still) {
    const head = SCRIPT.street.lines[0]; // the walk's title: the card shows the same two lines, from the script
    root.classList.add('story-mode', 'story-loading');
    loadCard = opts.loadCard || null;
    if (!loadCard) {
      loadCard = document.createElement('div');
      loadCard.className = 'story-load';
      loadCard.setAttribute('role', 'status');
      loadCard.innerHTML = '<b class="story-load-title"></b><span class="story-load-sub"></span><span class="story-load-dots" role="img" aria-label="Loading"><i></i><i></i><i></i></span>';
      stage.appendChild(loadCard);
    }
    const put = (sel, text) => { const e = loadCard.querySelector(sel); if (e) e.textContent = text; };
    put('.story-load-title', head.text);
    put('.story-load-sub', head.sub || '');
  }
  const endLoading = () => {
    root.classList.remove('story-loading');
    if (!loadCard) return;
    const card = loadCard;
    loadCard = null;
    card.classList.add('gone'); // fades out (style.css), then leaves the page
    setTimeout(() => card.remove(), 450);
  };
  const slider = $('#cafe-time');
  const out = $('#cafe-time-out');
  const playBtn = $('#cafe-play');
  const earTwo = $('#cafe-ear-two');
  const earMine = $('#cafe-ear-mine');
  const earStatus = $('.cafe-ear-status');
  const caption = $('.cafe-caption');
  const hint = $('.cafe-hint');
  const soundBtn = $('#cafe-sound');
  const keybox = $('.cafe-keybox');
  const modeSeat = $('#cafe-mode-seat');
  const modeOver = $('#cafe-mode-over');
  const modeRow = $('.cafe-view-row');
  const legend = $('.cafe-legend');
  const liveLine = $('.cafe-live');
  const clipLine = $('.cafe-clipline');
  const fpsBox = $('.cafe-fps');

  // 3D state; null while in (or after switching to) the no-WebGL fallback
  let gl3 = null;
  let mode = 'seat';
  let fellBack = false;
  let storyUi = null;     // story screen layer (storyui.js), null outside the walk and after a fallback
  let streetAudio = null; // the street loop, story walk only
  let streetJson = null;  // clips/street.json (story walk): the moving cars and the loop window [loopStart, loopEnd] of the street sound
  let lastBeatI = 0;      // the story beat of the last frame (to see a jump back to the street)
  let sw = 0;             // story: seconds the street clip has run on the wall clock (0 at the street beat, held on Pause); used while no street sound plays
  let musicAudio = null; // the street tune, story walk only

  function enterFallback(reason) {
    if (fellBack) return;
    fellBack = true;
    console.warn('cafe: using the still-image fallback:', reason && reason.message ? reason.message : reason);
    if (gl3) {
      try { gl3.renderer.dispose(); } catch (e) { /* ignore */ }
      gl3.renderer.domElement.remove();
    }
    gl3 = null;
    const img = document.createElement('img');
    img.className = 'cafe-fallback';
    img.src = FALLBACK_SRC;
    img.alt = FALLBACK_ALT;
    stage.insertBefore(img, stage.firstChild);
    stage.setAttribute('role', 'group');
    stage.removeAttribute('aria-label');
    stage.classList.add('cafe-stage-still');
    if (hint) hint.hidden = true;
    if (modeRow) modeRow.hidden = true;
    if (legend) legend.hidden = true;
    root.dataset.cafeFallback = '1';
    endLoading();
  }

  // No 3D: the walk cannot run, so the story lines become numbered steps under the still image (storyui.js); the plain café
  // controls (Play, time, Listen as, Sound) carry the audio and the ear switch.
  function leaveStory() {
    if (!storyOn) return;
    storyOn = false; story = null;
    root.classList.remove('story-mode'); // on since the page was built: the steps page shows the plain café controls
    if (storyUi) { storyUi.destroy(); storyUi = null; }
    if (streetAudio) { if (streetAudio.playing()) streetAudio.pause(); streetAudio = null; }
    if (musicAudio) { if (musicAudio.playing()) musicAudio.pause(); musicAudio = null; }
    createStorySteps(root, stage, clip);
  }

  // ---------- data ----------
  const [sceneData, clip] = await Promise.all([
    fetch(`scenes/${SCENE}.json`).then((r) => r.json()),
    fetch(`clips/${CLIP}.json`).then((r) => r.json()),
  ]);
  DUR = clip.duration_s;
  t = Math.min(DUR, t);
  if (slider) { slider.max = String(DUR); slider.setAttribute('max', String(DUR)); }
  if (out) out.textContent = `${t.toFixed(1)} / ${DUR.toFixed(1)} s`;

  try {
    // ---------- 3D (any failure here drops to the fallback) ----------
    try {
      if (forceNoGl) throw new Error('forced by ?nowebgl=1');
      if (!webglAvailable()) throw new Error('no WebGL context available');
      const [THREE, { buildWorld }, { createOverview }, { buildOutdoor }] = await Promise.all([
        import('three'), import('./world.js'), import('./overview.js'), import('./outdoor.js'),
      ]);
      const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: still });
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = false;
      renderer.setClearColor(0x14100d);
      stage.insertBefore(renderer.domElement, stage.firstChild);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x14100d);
      const world = await buildWorld(THREE, scene, sceneData);
      if (storyOn) { try { streetJson = await fetch('clips/street.json').then((r) => r.json()); } catch (e) { console.warn('cafe: street.json not available', e); } }
      const outdoor = await buildOutdoor(THREE, scene, { light: stage.clientWidth < 600, walk: storyOn, sign: storyOn ? signWords() : null, street: streetJson }); // the street, seen through the openings
      const people = buildPeople(THREE, scene, clip);
      scene.add(people.group);
      const pass = createPixelPass(THREE, renderer, { height: 320 });
      const camera = new THREE.PerspectiveCamera(70, 1.6, 0.1, 400);
      const hearing = createHearing(THREE, root, scene, camera, clip, sceneData, people); // word bubbles + floor bars
      const marks = storyOn ? createMarks(THREE, root, camera, clip, sceneData) : null; // story sound marks (marks.js)
      const meter = storyOn ? createEarMeter(root, clip, { reducedMotion: reduced }) : null; // story ear meters (earmeter.js)
      const firstPerson = createFirstPerson(camera, renderer.domElement);
      const ring = storyOn ? null : createRing(root, clip, sceneData, () => firstPerson.getYaw()); // older page only: the seat-view ring (ring.js)
      const storycam = storyOn ? createStoryCam(camera, firstPerson, world) : null;
      // parts that block the view from above: ceiling, beams, outside, back-wall upper cabinets
      const upperCabinets = world.group.children.filter((o) => o.position.y === 1.5 && o.position.z > 4);
      const setRoofHidden = (hide) => {
        world.anchors.ceiling.visible = !hide;
        world.anchors.ceilingBeams.forEach((b) => { b.visible = !hide; });
        outdoor.setOverview(hide); // low neighbours and back yards only show in the overview
        upperCabinets.forEach((o) => { o.visible = !hide; });
      };
      const overview = createOverview(THREE, camera, renderer.domElement, clip, sceneData);
      scene.add(overview.group);
      gl3 = { THREE, renderer, scene, camera, world, outdoor, people, hearing, pass, firstPerson, overview, setRoofHidden, storycam, marks, meter, ring };
      if (storyOn) { scene.add(camera); gl3.hand = createPhoneHand(THREE, camera); if (still && q.get('handclock')) gl3.hand.setClock(parseFloat(q.get('handclock')) || 0); } // first-person hand and phone, shown on the wait beat (hand.js)
      renderer.domElement.setAttribute('aria-hidden', 'true');
      if (camMode === 'free' && startMode !== 'overview') {
        const nums = (k, d) => (q.get(k) ? q.get(k).split(',').map(Number) : d);
        const [px, py, pz] = nums('pos', [0, 1.15, 0]), [lx, ly, lz] = nums('look', [0, 1.15, -5]);
        camera.fov = parseFloat(q.get('fov') || '70');
        camera.position.set(px, py, pz);
        camera.lookAt(lx, ly, lz);
        if (q.get('roof') === '0') setRoofHidden(true);
      } else if (camMode === 'top' && startMode !== 'overview') {
        setRoofHidden(true);
        camera.fov = 45;
        camera.position.set(0.9, 7.6, 8.2);
        camera.lookAt(0.9, 0.3, 0.7);
      } else if (startMode === 'overview') {
        mode = 'overview';
        setRoofHidden(true);
        overview.enable();
        camera.fov = stage.clientWidth / Math.max(1, stage.clientHeight) < 1 ? 62 : 45;
        camera.updateProjectionMatrix();
      } else {
        firstPerson.enable();
        if (yawDeg) firstPerson.setYaw(yawDeg);
      }
    } catch (e) {
      enterFallback(e);
    }
    if (fellBack) leaveStory(); // the walk was asked for but the 3D failed

    // never touch audio in still (capture) mode
    const audio = still ? null : createAudio(`clips/${CLIP}.mp3`, { loop: true, loopLen: DUR });
    // story sound: the street loop shares the café AudioContext and starts silent (storysound.js sets its level)
    streetAudio = storyOn && audio ? createStreetAudio('clips/street.mp3', { ctx: audio.context(), gain: 0, ...streetLoop() }) : null;
    musicAudio = storyOn && audio ? createStreetAudio('clips/tune.mp3', { ctx: audio.context(), gain: 0, loopLen: TUNE_LOOP_S }) : null;

    function resize() {
      if (!gl3) return;
      const { renderer, pass, camera } = gl3;
      const w = Math.max(2, stage.clientWidth), h = Math.max(2, stage.clientHeight);
      renderer.setSize(w, h, false); // pixel ratio stays 1; pixel.js picks the lower target below 600 px wide
      pass.setSize(w, h);
      camera.aspect = w / h;
      if (mode === 'overview') camera.fov = w / h < 1 ? 62 : 45;
      else if (!fixedCam) camera.fov = w / h < 1 ? 80 : 70;
      camera.updateProjectionMatrix();
    }
    function draw() {
      if (!gl3) return;
      try {
        const { world, outdoor, people, hearing, overview, firstPerson, pass, scene, camera, storycam, marks } = gl3;
        world.update(t);
        if (storyOn) outdoor.update(tv, streetClock()); // the street keeps the visual clock; its cars follow the street sound's clock
        else outdoor.update(t);
        // story hand acts (acts.js): pure functions of the beat's local time; reduced motion holds the raised hand and the cup
        const sb = storyOn ? BEATS[story.i] : null;
        const withTarget = (w, pos) => (w ? { ...w, target: { x: pos.x, z: pos.z } } : w); // where the visitor is on the enter path
        const holdActs = !!sb && reduced && !still && sb.cam === 'walk';
        const dv = storyOn && storyUi ? storyUi.view() : null;
        people.update(t, camera, sb ? { friendWave: sb.id === 'enter' ? withTarget(friendWaveAt(story.local, holdActs), storycam.pathPose(story).pos) : sb.id === 'leave' ? friendByeAt(story.local, holdActs, !!dv && dv.kind === 'say') : null, barista: sb.id === 'coffee' && !holdActs ? baristaAt(story.local) : null } : null);
        if (storyOn) {
          hearing.setVisible(BEATS[story.i].marks); // sound marks only from the café door onward
          hearing.setSay(dv && dv.kind === 'say' ? { by: dv.by, text: dv.text } : null);
          if (clipTimeAt(story) === null) { // street and door: the walkers would stand outside, so they stay out of the shot
            for (const id of ['walker1', 'walker2']) { people.byId[id].root.visible = false; people.byId[id].ind.g.visible = false; }
          }
        }
        if (mode === 'overview') { overview.update(t); outdoor.updateView(camera); syncLive(); }
        else if (storyOn && storycam) {
          // reduced motion: walking beats show their end pose, so beats change by cut
          // (the leave beat keeps the seat pose until its lines are done, so the friend's "Bye!" bubble is seen)
          const byeFirst = reduced && !still && sb.id === 'leave' && !!storyUi && storyUi.linesLeft() > 0;
          const cs = reduced && !still && BEATS[story.i].cam === 'walk' ? { ...story, local: byeFirst ? 0 : BEAT_TIME[BEATS[story.i].id] } : story;
          if (gl3.hand) {
            const h = handAt(sb.id, story.local, holdActs);
            gl3.hand.setMode(h.mode, h.s, h.hold);
            // the door: while the script's message thread is up, the phone is raised and storyui draws the words over its screen
            const threadOn = h.mode === 'phone' && !!storyUi && storyUi.view().thread.length > 0;
            gl3.hand.setThread(threadOn, still || reduced || story.paused);
            gl3.hand.update(storyDt, stage.clientHeight);
            if (storyUi) storyUi.placeThread(threadOn ? gl3.hand.threadRect(stage.clientWidth, stage.clientHeight) : null);
          }
          storycam.update(cs, storyDt); storyDt = 0;
          if (storyUi) storyUi.placeSign(storyUi.view().land === 'sign' ? outdoor.signRect(camera, stage.clientWidth, stage.clientHeight) : null);
          // narrow screens (the pixel pass's low target, pixel.js phoneWidth 600): the sign's words are laid over its face, crisp, on the walk-up
          if (storyUi) {
            const fa = stage.clientWidth < 600 ? signFaceAt(sb.id, story.local, BEAT_TIME.street) : 0;
            storyUi.placeSignFace(fa > 0 ? outdoor.signQuad(camera, stage.clientWidth, stage.clientHeight) : null, fa, outdoor.signCanvas);
          }
          if (still && yawDeg && BEATS[story.i].cam === 'seat') firstPerson.setYaw(yawDeg); // ?yaw= also turns the seated story still
        }
        else if (!fixedCam) firstPerson.update();
        hearing.update(t, earNow);
        if (gl3.meter) { // C14: ear meters, and the switch-beat hint bubble (crisp in two ears, scribble in my ear)
          gl3.meter.update(t, earNow, BEATS[story.i].marks);
          hearing.setHint(BEATS[story.i].id === 'switch' && story.local >= 0.3 && story.local < 2.7, earNow, t);
        }
        if (marks) marks.update(t, earNow, mode !== 'overview' && BEATS[story.i].marks && earAt(story) !== 'none'); // story sound marks
        if (gl3.ring) { gl3.ring.setVisible(mode === 'seat' && !fixedCam); gl3.ring.update(t, earNow); } // older page: ring in the seat view only
        updateLook();
        syncCaption(); // the direction words follow the head, so the caption is re-checked every frame (cheap: it only writes when the text changes)
        pass.render(scene, camera);
      } catch (e) {
        console.error(e);
        enterFallback(e);
        leaveStory();
      }
    }
    resize();
    if (gl3) new ResizeObserver(() => { resize(); draw(); }).observe(stage);

    const pct = (m) => Math.round(100 * (clip.models[m].metrics.recall20 || 0));
    const hitDeg = clip.hit_deg || 20;
    if (clipLine) {
      clipLine.textContent = `Over the whole clip: with two ears the model placed ${pct('binaural')}% of sound-moments within ${hitDeg}°; with my ear, ${pct('right')}%. A sound-moment is one sound during one tenth of a second.`;
    }
    let lastLive = null;
    function syncLive() {
      if (!liveLine || !gl3) return;
      const m = gl3.overview.markersAt(t);
      const n = m.truth.length;
      const a = m.truth.filter((s) => s.foundBinaural).length, b = m.truth.filter((s) => s.foundRight).length;
      const txt = n === 0 ? 'This moment: no sound playing'
        : `This moment: two ears found ${a} of ${n} sounds, one ear found ${b} of ${n}`;
      if (txt !== lastLive) { lastLive = txt; liveLine.textContent = txt; }
    }
    const wide = () => stage.clientWidth / Math.max(1, stage.clientHeight) >= 1;
    const setMode = (m) => {
      if (!gl3) return;
      const { camera, overview, firstPerson, setRoofHidden } = gl3;
      mode = m;
      const over = m === 'overview';
      if (modeSeat) modeSeat.setAttribute('aria-pressed', String(!over));
      if (modeOver) modeOver.setAttribute('aria-pressed', String(over));
      if (legend) legend.hidden = !over;
      if (over && keybox) keybox.open = stage.clientWidth >= 700; // phone: the key starts folded
      setRoofHidden(over);
      if (over) { firstPerson.disable(); overview.enable(); camera.fov = wide() ? 45 : 62; camera.updateProjectionMatrix(); syncLive(); }
      else { overview.disable(); camera.fov = wide() ? 70 : 80; camera.updateProjectionMatrix(); firstPerson.enable(); }
      if (hint) hint.textContent = over ? 'Drag to orbit, pinch to zoom' : 'Drag to look around, all the way round';
      stage.setAttribute('aria-label', over ? 'The café seen from above, with sound markers' : "A warm pixel-art café seen from Johnny's seat");
      if (!still) draw();
    };
    if (gl3 && gl3.ring && soundBtn) { // "show the answer": adds the true directions to the ring (same pill style as the Sound button)
      const ansBtn = document.createElement('button');
      ansBtn.type = 'button'; ansBtn.id = 'cafe-ring-answer'; ansBtn.className = 'cafe-sound';
      ansBtn.setAttribute('aria-pressed', 'false');
      ansBtn.textContent = 'Show the answer';
      soundBtn.after(ansBtn);
      ansBtn.addEventListener('click', () => {
        const on = ansBtn.getAttribute('aria-pressed') !== 'true';
        ansBtn.setAttribute('aria-pressed', String(on));
        gl3.ring.setAnswer(on);
        if (!still) draw();
      });    }
    if (modeSeat) modeSeat.addEventListener('click', () => setMode('seat'));
    if (modeOver) modeOver.addEventListener('click', () => setMode('overview'));
    if (gl3 && mode === 'overview') {
      if (modeSeat) modeSeat.setAttribute('aria-pressed', 'false');
      if (modeOver) modeOver.setAttribute('aria-pressed', 'true');
      if (legend) legend.hidden = false;
      if (keybox) keybox.open = stage.clientWidth >= 700;
      if (hint) hint.textContent = 'Drag to orbit, pinch to zoom';
    }

    const sync = () => {
      if (slider) slider.value = String(t);
      if (out) out.textContent = `${t.toFixed(1)} / ${DUR.toFixed(1)} s`;
    };
    let lastCaptionKey = null;
    // "(look left)": added while the left talker talks and the view does not show them; once they have
    // been on screen it stays off until they stop and start again
    let lookHint = false, lookSeen = false;
    function updateLook() {
      const talking = activeAt(sceneData.sources, t).some((s) => s.id === 'talk_left');
      const off = talking && gl3 && gl3.hearing.offscreen('talk_left');
      if (!talking) lookSeen = false;
      else if (!off) lookSeen = true;
      const next = !!off && !lookSeen;
      if (next !== lookHint) { lookHint = next; lastCaptionKey = null; syncCaption(); }
    }
    // C17: the direction word in a source label ("Talking, on my left" is written for a head facing straight ahead) follows
    // the live head: camera space of the source's room position. Not in the overview or a fixed camera, nor without 3D: labels as written.
    const liveCamera = () => (gl3 && !fellBack && mode === 'seat' && !fixedCam ? gl3.camera : null);
    function camSpaceOf(cam, s) {
      const p = markPosition(s.az_deg, s.el_deg || 0, s.dist_m);
      const l = cam.worldToLocal(cam.position.clone().set(p.x, p.y, p.z));
      return { lx: l.x, lz: l.z };
    }
    const syncCaption = () => {
      const cam = liveCamera();
      if (cam) cam.updateMatrixWorld();
      // a voice whose words are lost for My ear gets a note after its label (clarity from the clip)
      const labels = [...new Set(activeAt(sceneData.sources, t).map((s) => {
        const c = cam ? camSpaceOf(cam, s) : null;
        const base = c ? captionLabel(s.label, c.lx, c.lz) : s.label;
        let l = s.kind === 'voice' && wordsLost(clip, s.id, earNow, t) ? base + NOTE_TEXT : base;
        // "(look left)" only while that talker really is on the head's left; any other side is already in the phrase
        if (s.id === 'talk_left' && lookHint && (!c || liveDir(c.lx, c.lz) === 'on your left')) l += LOOK_LEFT_TEXT;
        return l;
      }))];
      const key = labels.join('|');
      if (key === lastCaptionKey) return;
      lastCaptionKey = key;
      if (caption) caption.textContent = labels.length ? labels.join(' · ') : 'Quiet café';
    };
    // ---------- clock ----------
    // Two clocks, one scene. Silent: t runs from performance.now (vBase + elapsed, wrapped to 0..DUR).
    // After the first Play / Sound tap the audio is the clock (audio.time(), which loops by itself).
    // People, door, walkers and bubbles are pure functions of t, so they follow either clock.
    let running = false;            // the scene is advancing (silent or with sound)
    let vBase = t, vStart = 0;      // silent clock: t at vStart (a performance.now stamp)
    let soundOn = false;            // the visitor wants sound
    let soundTouched = false;       // the visitor has used Play / Sound at least once
    // story: the beat decides the café time (t), and the street has its own clock (tv). tv runs on the wall clock while the walk
    // runs and holds on Pause; it never follows the audio, whose clip is restarted and seeked by the beats (that moved everyone
    // outside back to their start on Pause, on Play and at the first tap)
    // The street clip's clock (the cars): with the street sound playing, the sound's own buffer position (street.mp3: the
    // intro once, then only its loop window); otherwise the wall clock since the street beat started (sw), through the same mapping.
    function streetLoopOf() { return streetJson && Array.isArray(streetJson.loop) ? streetJson.loop : [10, 30]; } // street.json "loop" (seconds)
    function streetLoop() { const [loopStart, loopEnd] = streetLoopOf(); return { loopStart, loopEnd }; }
    function streetClock() {
      if (streetAudio && streetAudio.playing()) return streetAudio.time();
      return streetClockFromWall(sw, streetLoopOf());
    }
    function holdStreetClock() { if (storyOn && streetAudio && streetAudio.playing()) sw = streetAudio.time(); } // sound off or Pause: the picture stays where the sound was
    const restartVisual = () => { vBase = storyOn ? tv : t; vStart = performance.now(); };
    function tick() {
      if (storyOn) {
        if (running) tv = (vBase + (performance.now() - vStart) / 1000) % DUR;
        t = storyClip();
        return;
      }
      if (audio && audio.playing()) t = audio.time();
      else if (running) t = (vBase + (performance.now() - vStart) / 1000) % DUR;
    }
    const setLabels = () => {
      if (playBtn) playBtn.textContent = running ? '⏸ Pause' : '▶ Play';
      if (soundBtn) {
        soundBtn.textContent = soundOn ? 'Sound: on' : 'Sound: off';
        soundBtn.setAttribute('aria-pressed', String(soundOn));
      }
    };
    async function startSound() {
      if (!audio) return;
      try { await audio.ready; } catch (e) { console.error(e); return; }
      let streetOk = !!streetAudio;
      if (streetAudio) { try { await streetAudio.ready; } catch (e) { streetOk = false; console.warn('cafe: street clip not available', e); } }
      let musicOk = !!musicAudio;
      if (musicAudio) { try { await musicAudio.ready; } catch (e) { musicOk = false; console.warn('cafe: tune not available', e); } }
      tick();
      if (storyOn) restartVisual(); // the street clock carries on from where it stands (it stood still if the walk was paused)
      audio.seek(t);
      audio.play(); // resumes the AudioContext; this runs inside the tap that called us
      if (streetOk) streetAudio.play(); // story: all clips start in the same gesture, levels come from storySync()
      if (musicOk) musicAudio.play();
      soundOn = true; soundTouched = true; running = true;
      setLabels(); kick();
      window.dispatchEvent(new CustomEvent('secondear:play', { detail: 'cafe' }));
    }
    function silence() { // sound off, the scene keeps going on the silent clock
      tick();
      holdStreetClock();
      if (audio && audio.playing()) audio.pause();
      if (streetAudio && streetAudio.playing()) streetAudio.pause();
      if (musicAudio && musicAudio.playing()) musicAudio.pause();
      soundOn = false;
      restartVisual();
      setLabels();
    }
    function pauseAll() {
      tick();
      holdStreetClock();
      if (audio && audio.playing()) audio.pause();
      if (streetAudio && streetAudio.playing()) streetAudio.pause();
      if (musicAudio && musicAudio.playing()) musicAudio.pause();
      running = false;
      setLabels();
    }
    function resumeAll() {
      if (audio && (soundOn || !soundTouched)) { startSound(); return; }
      running = true; restartVisual(); setLabels(); kick();
    }
    const setEar = (m) => {
      const mine = m === 'mine';
      earNow = mine ? 'mine' : 'two';
      lastCaptionKey = null;
      if (earTwo) earTwo.setAttribute('aria-pressed', String(!mine));
      if (earMine) earMine.setAttribute('aria-pressed', String(mine));
      if (earStatus) {
        earStatus.textContent = mine
          ? 'My ear: only the right side plays. The left side is silent, like Johnny hears.'
          : 'Two ears: both sides play normally. Headphones work best.';
      }
      if (audio) audio.setEar(mine ? 'mine' : 'two');
      if (streetAudio) streetAudio.setEar(mine ? 'mine' : 'two');
    };
    setEar(earParam);
    const onEar = (m) => { setEar(m); syncCaption(); if (!still) draw(); };

    // ---------- story sound (?story=1): levels, ear and clip seeks follow the beat (storysound.js) ----------
    let lastStoryEar = null, seekHold = false;
    const clipDrift = (want) => { const d = Math.abs(audio.time() - want) % DUR; return Math.min(d, DUR - d); };
    function storySync() {
      if (!storyOn) return;
      const g = soundAt(story);
      if (g.ear !== lastStoryEar) { // a story-driven change (beat change, the switch beat); a visitor flip in between is left alone
        lastStoryEar = g.ear;
        if (g.ear !== 'none' && g.ear !== earNow) { setEar(g.ear); syncCaption(); }
      }
      if (!audio) return;
      if (streetAudio) streetAudio.fadeTo(g.street, 120);
      if (musicAudio) musicAudio.fadeTo(g.music, 120);
      const want = clipTimeAt(story);
      // a café beat whose clip time the audio is not at (beat change, or Stay wrapping the beat but not the clip): seek behind a fade
      if (audio.playing() && want !== null && !seekHold && clipDrift(want) > 0.25) {
        seekHold = true;
        audio.fadeTo(0, FADE_MS);
        setTimeout(() => {
          const c = clipTimeAt(story);
          if (c !== null && audio.playing()) audio.seek(c);
          seekHold = false;
        }, FADE_MS);
      }
      if (!seekHold) audio.fadeTo(g.cafe, 120);
    }
    // story screen layer (storyui.js): its buttons and inputs act on the story here; pause and play also stop and start the sound
    if (storyOn) {
      const uiAct = (a) => {
        if (a.type === 'pause') { story = storyAct(story, a); pauseAll(); }
        else if (a.type === 'resume') { story = storyAct(story, a); resumeAll(); }
        else {
          story = storyAct(story, a);
          if ((a.type === 'continue' || a.type === 'jump' || a.type === 'restart') && audio && !soundTouched && !story.paused) startSound(); // a button press is the gesture
        }
        storyUi.update(story);
      };
      storyUi = createStoryUI(root, {
        act: uiAct, getState: () => story, getEar: () => earNow, setEar: onEar, reducedMotion: reduced, clip, still,
        toggleSound: audio ? () => { if (soundOn) silence(); else startSound(); } : null,
        isSoundOn: () => soundOn,
      });
    }
    if (storyOn && audio) { // any click, tap or key on the stage is the gesture that starts both clips
      const gesture = (e) => {
        if (!storyOn) return;
        if (e.target && e.target.closest && e.target.closest('button, input, a, summary')) return; // those have their own handlers
        if (!story.clicked) story = storyAct(story, { type: 'click' });
        if (!soundTouched && !story.paused) startSound();
      };
      stage.addEventListener('pointerdown', gesture);
      window.addEventListener('keydown', gesture);
    }

    if (slider) {
      slider.addEventListener('input', () => {
        t = parseFloat(slider.value) || 0;
        if (audio && audio.playing()) audio.seek(t);
        restartVisual();
        sync(); syncCaption();
        if (!still) draw();
      });
    }
    if (audio) {
      if (playBtn) playBtn.addEventListener('click', () => { if (running) pauseAll(); else resumeAll(); });
      if (soundBtn) soundBtn.addEventListener('click', () => { if (soundOn) silence(); else startSound(); });
      // Another player on the page (section 1) started: silence the café so sounds never overlap.
      window.addEventListener('secondear:play', (e) => { if (e.detail !== 'cafe' && soundOn) silence(); });
    } else {
      if (playBtn) playBtn.hidden = true;
      if (soundBtn) soundBtn.hidden = true;
    }
    if (earTwo) earTwo.addEventListener('click', () => onEar('two'));
    if (earMine) earMine.addEventListener('click', () => onEar('mine'));
    if (hint && gl3) {
      const hide = () => { hint.classList.add('gone'); };
      gl3.renderer.domElement.addEventListener('pointermove', (e) => { if (e.buttons) hide(); });
      gl3.renderer.domElement.addEventListener('keydown', hide);
    }
    if (storyOn) { tv = t; t = storyClip(); }
    storySync(); // story: the beat's ear (a still of sit-mine hears as my ear)
    if (storyUi) storyUi.update(story);
    sync(); syncCaption(); setLabels();
    draw();

    // ---------- frame-rate counter: rendered frames of the last 2 s ----------
    const stamps = [];
    const fps = () => {
      if (stamps.length < 2) return 0;
      const last = stamps[stamps.length - 1];
      let i = 0;
      while (i < stamps.length - 2 && last - stamps[i] > 2000) i++;
      const span = (last - stamps[i]) / 1000;
      return span > 0 ? (stamps.length - 1 - i) / span : 0;
    };
    let fpsShown = 0;
    function recordFrame(now) {
      stamps.push(now);
      while (stamps.length > 2 && now - stamps[0] > 2000) stamps.shift();
      if (showFps && fpsBox && now - fpsShown > 500) {
        fpsShown = now;
        fpsBox.hidden = false;
        fpsBox.textContent = `${fps().toFixed(0)} fps`;
      }
    }

    // ---------- loop: runs only while the café is on screen and the tab is visible ----------
    let onScreen = true;
    let rafId = 0;
    const shouldRun = () => onScreen && !document.hidden;
    let lastFrameAt = null;
    function frame(now) {
      rafId = 0;
      if (!shouldRun()) return;
      if (storyOn) {
        const dt = lastFrameAt === null ? 0 : Math.min(0.1, (now - lastFrameAt) / 1000);
        if (running) { story = storyTick(story, dt); storyDt += dt; sw += dt; }
        if (story.i === 0 && lastBeatI !== 0) { sw = 0; if (streetAudio && streetAudio.playing()) streetAudio.seek(0); } // back to the street beat: the street clip starts over
        lastBeatI = story.i;
        storySync();
        if (storyUi) storyUi.update(story, running ? dt : 0); // the script's lines age on the same clock (dialogue-data.js)
      }
      lastFrameAt = now;
      tick(); sync(); syncCaption();
      if (gl3) { draw(); if (gl3) recordFrame(now); }
      rafId = requestAnimationFrame(frame);
    }
    function kick() {
      if (still || rafId || !shouldRun()) return;
      rafId = requestAnimationFrame(frame);
    }

    const markReady = () => {
      root.dataset.cafeErrors = String(errors);
      root.dataset.cafeReady = '1';
      endLoading();
      if (still) document.title = `ready errors=${errors}`;
      if (capture && q.get('stats') === '1' && window.__cafe) root.dataset.cafeStats = JSON.stringify(window.__cafe.stats(40));
    };
    // let the browser present the frame, then flag ready (no canvas in the fallback: wait for the image instead)
    const afterPresent = (fn) => {
      if (!fellBack) { requestAnimationFrame(() => requestAnimationFrame(fn)); return; }
      const img = $('.cafe-fallback');
      if (img && !img.complete) { img.addEventListener('load', fn, { once: true }); img.addEventListener('error', fn, { once: true }); }
      else setTimeout(fn, 50);
    };
    if (still) {
      afterPresent(() => { draw(); markReady(); });
    } else {
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
          onScreen = entries[entries.length - 1].isIntersecting;
          if (onScreen) { tick(); sync(); syncCaption(); }
          kick();
        }).observe(stage);
      }
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) { tick(); sync(); syncCaption(); }
        kick();
      });
      if (!reduced) { running = true; restartVisual(); setLabels(); } // alive on load, silent, looping
      kick();
      afterPresent(markReady);
    }

    window.__cafe = {
      audio,
      get music() { return musicAudio; },
      firstPerson: gl3 && gl3.firstPerson,
      camera: gl3 && gl3.camera,
      get story() { return story; },
      getStreetT: () => tv, // the passers-by's clock
      getStreetClock: () => streetClock(), // the street clip's clock (street.mp3 position): the cars follow it
      storyAct: (a) => { if (!story) return; if (storyUi && (a.type === 'jump' || a.type === 'restart')) storyUi.resetDialogue(); story = storyAct(story, a); },
      get dialogue() { return storyUi ? storyUi.view() : null; },           // what the script shows now (dialogueView)
      get dialogueState() { return storyUi ? storyUi.dialogue() : null; },  // { beat, k, shown }
      press: () => { if (storyUi) storyUi.press(); },                       // one press, as a click on empty stage would do
      get hand() { return gl3 && gl3.hand; },                               // the first-person hand (hand.js): raise, threadRect
      overview: gl3 && gl3.overview,
      setMode, getMode: () => mode, getT: () => t, fps, scene: gl3 && gl3.scene,
      isFallback: () => fellBack,
      isRunning: () => rafId !== 0,
      // render cost of one frame (draw calls, triangles) and the speed of n back-to-back frames (ms per frame)
      stats: (n = 30) => {
        if (!gl3) return null;
        const { renderer, pass, scene, camera } = gl3;
        renderer.info.autoReset = false;
        renderer.info.reset();
        pass.render(scene, camera);
        const calls = renderer.info.render.calls - 1; // minus the full-screen pass
        const triangles = renderer.info.render.triangles - 2;
        renderer.info.autoReset = true;
        const t0 = performance.now();
        for (let i = 0; i < n; i++) draw();
        renderer.getContext().finish();
        return { calls, triangles, msPerFrame: (performance.now() - t0) / n };
      },
    };
    return {
      scene: gl3 && gl3.scene, camera: gl3 && gl3.camera, world: gl3 && gl3.world, clip,
      setTime: (v) => { t = v; if (audio && audio.playing()) audio.seek(v); restartVisual(); sync(); syncCaption(); draw(); },
    };
  } catch (e) {
    console.error(e);
    endLoading();
    if (still) document.title = `failed errors=${errors}`;
    throw e;
  }
}
