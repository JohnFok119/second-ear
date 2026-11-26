// Story-mode screen layer (tasks/story-walk/ARCHITECTURE.md, "Page"): one short story line per beat, beat dots,
// Pause, Stay, the ear chip, Sound, and the inputs (click / wheel / keys / swipe). No three.js; cafe.js hands in
// the callbacks. Reduced motion (prefers-reduced-motion: reduce): the story line cuts instead of fading.
import { BEATS } from './story.js';

const WAIT_ID = 'wait';
const WHEEL_MS = 600;   // one wheel step per 600 ms
const SWIPE_PX = 40;    // a touch swipe must travel at least this far, clearly vertical
const TAP_PX = 10;      // a press that moves less than this is a tap
const FADE_MS = 280;
const END_CARD_S = 1.5;  // the end card fades in after this many seconds of walking away (shown at once under reduced motion)
// The one result line: numbers from web/clips/cafe_v5.json (recall20: two-ear 0.682, one-ear 0.113), as in ARCHITECTURE.md "Sound marks".
const RESULT_LINE = 'In this café, the two-ear model found 68% of the sounds. With one ear, 11%.';
const REPO_URL = 'https://github.com/JohnFok119/second-ear';
const WRITEUP_URL = 'details.html';

// What each dot does, for screen readers (the beat's purpose, taken from the beat table's own names).
const PURPOSE = {
  'street': 'The street', 'enter': 'Walk in', 'sit-two': 'Two ears', 'switch': 'Switch ears',
  'sit-mine': 'My ear', 'coffee': 'Coffee', 'sit-again': 'Sit again', 'leave': 'Leave', 'end': 'The end',
};
const FIRST_SEATED = BEATS.findIndex((b) => b.cam === 'seat');

export function createStoryUI(root, { act, getState, getEar, setEar, toggleSound, isSoundOn, reducedMotion }) {
  const stage = root.querySelector('.cafe-stage') || root;
  root.classList.add('story-mode');
  document.documentElement.classList.add('story-lock');

  const ui = document.createElement('div');
  ui.className = 'story-ui';
  ui.innerHTML = `
    <p class="story-line" aria-live="polite"></p>
    <div class="story-wait" hidden>
      <button type="button" class="story-continue">Continue</button>
      <p class="story-wait-note"></p>
    </div>
    <div class="story-end" hidden>
      <p class="story-end-line">${RESULT_LINE}</p>
      <p class="story-end-links"><a href="${WRITEUP_URL}">The write-up</a><a href="${REPO_URL}" target="_blank" rel="noopener">The code</a></p>
      <button type="button" class="story-again">Walk in again</button>
    </div>
    <div class="story-bar">
      <div class="story-dots" role="group" aria-label="Story beats"></div>
      <div class="story-ctrls">
        <button type="button" class="story-btn story-pause">Pause</button>
        <button type="button" class="story-btn story-stay" aria-pressed="false" hidden>Stay</button>
        <button type="button" class="story-btn story-ear" aria-pressed="false">Two ears</button>
        <button type="button" class="story-btn story-sound" aria-pressed="false">Sound: off</button>
      </div>
    </div>`;
  stage.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  const line = $('.story-line'), wait = $('.story-wait'), cont = $('.story-continue'), waitNote = $('.story-wait-note');
  const endCard = $('.story-end'), againB = $('.story-again');
  const dotsBox = $('.story-dots'), pauseB = $('.story-pause'), stayB = $('.story-stay'), earB = $('.story-ear'), soundB = $('.story-sound');

  const dots = [];
  BEATS.forEach((b, i) => {
    if (b.id === WAIT_ID) return;
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'story-dot';
    d.setAttribute('aria-label', PURPOSE[b.id] || b.id);
    d.addEventListener('click', () => act({ type: 'jump', id: b.id }));
    dotsBox.appendChild(d);
    dots.push({ el: d, i });
  });

  againB.addEventListener('click', () => act({ type: 'restart' }));
  cont.addEventListener('click', () => act({ type: 'continue' }));
  pauseB.addEventListener('click', () => act({ type: getState().paused ? 'resume' : 'pause' }));
  stayB.addEventListener('click', () => act({ type: 'stay' }));
  earB.addEventListener('click', () => { if (BEATS[getState().i].cam === 'seat') setEar(getEar() === 'mine' ? 'two' : 'mine'); });
  // Before any click the browser keeps the page silent, so the Sound button is the one clear invitation: "Turn sound on".
  // Pressing it is the visitor's first click (story.clicked) and starts the sound; afterwards it is the plain Sound: on / off chip.
  if (toggleSound) soundB.addEventListener('click', () => {
    if (!getState().clicked) { act({ type: 'click' }); if (!isSoundOn()) toggleSound(); return; }
    toggleSound();
  });
  else soundB.hidden = true;

  // ---------- render (only touches the DOM when something changed) ----------
  let shownLine, lineTimer = 0, lastKey = '';
  function setLine(text) {
    if (shownLine === text) return;
    const first = shownLine === undefined;
    shownLine = text;
    clearTimeout(lineTimer);
    const apply = () => { line.textContent = text || ''; line.classList.toggle('on', !!text); };
    if (first || reducedMotion) { apply(); return; }
    line.classList.remove('on');
    lineTimer = setTimeout(apply, FADE_MS);
  }

  function update(state) {
    const b = BEATS[state.i];
    const isWait = b.id === WAIT_ID;
    const seated = b.cam === 'seat';
    const ear = getEar();
    const snd = isSoundOn ? isSoundOn() : false;
    const endShown = b.id === 'end' && (reducedMotion || state.local >= END_CARD_S);
    const key = [state.i, state.paused, state.stay, ear, snd, endShown, state.clicked].join('|');
    if (key === lastKey) return;
    lastKey = key;

    setLine(isWait ? null : b.line);
    wait.hidden = !isWait;
    if (endShown && endCard.hidden) { endCard.hidden = false; void endCard.offsetWidth; }
    endCard.classList.toggle('on', endShown);
    if (!endShown) endCard.hidden = true;
    if (isWait) waitNote.textContent = b.line || 'Headphones help.';
    root.classList.toggle('story-wait-on', isWait);
    root.classList.toggle('story-look', state.i === FIRST_SEATED);
    root.classList.toggle('story-quiet', !b.marks); // street, door and end: no café sound, so no café caption

    let cur = 0;
    dots.forEach((d, n) => { if (d.i <= state.i) cur = n; });
    dots.forEach((d, n) => {
      d.el.classList.toggle('on', n === cur);
      if (n === cur) d.el.setAttribute('aria-current', 'step'); else d.el.removeAttribute('aria-current');
    });

    pauseB.textContent = state.paused ? 'Play' : 'Pause';
    stayB.hidden = !b.stay;
    stayB.textContent = state.stay ? 'Move on' : 'Stay';
    stayB.setAttribute('aria-pressed', String(!!state.stay));
    stayB.setAttribute('aria-label', state.stay ? 'Staying here. Move on' : 'Stay here');
    earB.textContent = ear === 'mine' ? 'My ear' : 'Two ears';
    earB.setAttribute('aria-pressed', String(ear === 'mine'));
    earB.disabled = !seated;
    const invite = !state.clicked && !snd; // nothing has been clicked yet: invite the visitor to turn the sound on
    soundB.textContent = invite ? 'Turn sound on' : snd ? 'Sound: on' : 'Sound: off';
    soundB.setAttribute('aria-pressed', String(snd));
    soundB.classList.toggle('story-sound-invite', invite);
  }

  // ---------- inputs ----------
  const own = (e) => e.target && e.target.closest && e.target.closest('button, input, a, summary, select, textarea');
  let downAt = null, lastWheel = -1e9;

  const onDown = (e) => {
    if (own(e) || (e.pointerType === 'mouse' && e.button !== 0)) { downAt = null; return; }
    downAt = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch' };
  };
  const onUp = (e) => {
    if (!downAt || e.pointerId !== downAt.id) return;
    const dx = e.clientX - downAt.x, dy = e.clientY - downAt.y, touch = downAt.touch;
    downAt = null;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (touch && ady >= SWIPE_PX && ady > 2 * adx) act({ type: dy < 0 ? 'next' : 'prev' }); // clearly vertical; a sideways or diagonal drag is look-around
    else if (adx < TAP_PX && ady < TAP_PX) act({ type: 'next' });                             // a tap on empty stage
  };
  const onCancel = () => { downAt = null; };
  const onWheel = (e) => {
    e.preventDefault();
    if (Math.abs(e.deltaY) < 4) return;
    const now = performance.now();
    if (now - lastWheel < WHEEL_MS) return;
    lastWheel = now;
    act({ type: e.deltaY > 0 ? 'next' : 'prev' });
  };
  const onKey = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (own(e)) return;
    if (e.key === 'ArrowRight' || e.key === ' ' || e.code === 'Space') { e.preventDefault(); act({ type: 'next' }); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); act({ type: 'prev' }); }
  };
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onCancel);
  stage.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKey);

  // the walk is abandoned (the 3D failed after the layer was built): take the layer and its inputs away
  function destroy() {
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onCancel);
    stage.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKey);
    clearTimeout(lineTimer);
    ui.remove();
    root.classList.remove('story-mode', 'story-wait-on', 'story-look', 'story-quiet');
    document.documentElement.classList.remove('story-lock');
  }

  return { update, destroy };
}

// No-WebGL fallback of the walk: the story lines as numbered steps, then the result line and the two links.
// Sits between the still image and the café controls (Play, time, Listen as, Sound), which keep the audio and the ear switch.
export function createStorySteps(root, stage) {
  root.classList.add('cafe-steps-mode');
  const panel = document.createElement('div');
  panel.className = 'story-steps';
  const ol = document.createElement('ol');
  ol.className = 'story-steps-list';
  for (const b of BEATS) {
    if (!b.line) continue;
    const li = document.createElement('li');
    li.textContent = b.line;
    ol.appendChild(li);
  }
  panel.appendChild(ol);
  const end = document.createElement('div');
  end.className = 'story-steps-end';
  end.innerHTML = `<p class="story-end-line">${RESULT_LINE}</p>
    <p class="story-end-links"><a href="${WRITEUP_URL}">The write-up</a><a href="${REPO_URL}" target="_blank" rel="noopener">The code</a></p>`;
  panel.appendChild(end);
  stage.insertBefore(panel, stage.querySelector('.cafe-bottom'));
  return panel;
}
