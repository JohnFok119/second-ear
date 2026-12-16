// Story-mode screen layer (tasks/story-walk/ARCHITECTURE.md, "Page" and "Story-game text"): the script's lines (talk box with
// its face, chapter card or cinema bars with the two ears, the message thread on the phone at the door, objective), the small
// "tap" hint at the door, the chips (Pause, Stay, ear, Sound), and the inputs, all in the toy look of story-walk-C21 (style.css,
// the .story-mode tokens). A press (click, tap, Space, Enter, Right, wheel down, swipe up outside the seat) goes through dialoguePress: outside the
// door it only finishes the typing of the line on screen or closes it, and never moves the walk; at the door one press = one step, then the walk goes in. No three.js; cafe.js hands in the callbacks and, every frame, where the phone's screen is (placeThread) and where the chalk sign is (placeSign: the street title flies there; placeSignFace: on narrow screens its crisp canvas is laid over the sign's face).
// Reduced motion (prefers-reduced-motion: reduce): lines show whole.
import { BEATS } from './story.js';
import { earSvg, CROSS_SVG } from './earmeter.js';
import { SIGN_FACE } from './acts.js';
import { TITLE_LAND_S, LAND_START_S, SCRIPT, RECEIPT, resultText, scriptNumbers, fillScript, initialDialogue, dialogueTick, dialoguePress, dialogueView, dialogueAt } from './dialogue-data.js';

const WAIT_ID = 'wait';
const WHEEL_MS = 600;   // one wheel step per 600 ms
const SWIPE_PX = 40;    // a touch swipe must travel at least this far, clearly vertical
const TAP_PX = 10;      // a press that moves less than this is a tap
const END_CARD_S = 1.5;  // the end card fades in after this many seconds of walking away (shown at once under reduced motion)
const REPO_URL = 'https://github.com/JohnFok119/second-ear';

// The inner HTML of the big receipt of the end card (the only receipt): words from RECEIPT, numbers from n =
// scriptNumbers(clip), a bar under each number.
function slipHtml(n) {
  const row = (label, pct) => `<div class="story-slip-row"><span>${label}</span><span>${pct}%</span></div><div class="story-slip-bar"><span style="width:${pct}%"></span></div>`;
  const rowRight = (label, pct) => `<div class="story-slip-row story-slip-right"><span>${label}</span><span>${pct}%</span></div><div class="story-slip-bar thin"><span style="width:${pct}%"></span></div>`;
  return `<b class="story-slip-head">${RECEIPT.head}</b><em>${RECEIPT.visit}</em><hr><em class="story-slip-label">${RECEIPT.found}</em>${row(RECEIPT.two, n.two)}${row(RECEIPT.one, n.one)}<em class="story-slip-label">${RECEIPT.right}</em>${rowRight(RECEIPT.two, n.twoRight)}${rowRight(RECEIPT.one, n.oneRight)}<hr><em>${RECEIPT.foot}</em>`;
}

const FIRST_SEATED = BEATS.findIndex((b) => b.cam === 'seat');

// CSS matrix3d that maps the rectangle (0,0)-(w,h) onto the quad tl, tr, br, bl ({ x, y } in stage pixels): the projective
// map of a unit square onto a quad (Heckbert 1989), with u = x / w and v = y / h. Needs transform-origin 0 0.
export function quadMatrix(w, h, tl, tr, br, bl) {
  const dx1 = tr.x - br.x, dx2 = bl.x - br.x, dx3 = tl.x - tr.x + br.x - bl.x;
  const dy1 = tr.y - br.y, dy2 = bl.y - br.y, dy3 = tl.y - tr.y + br.y - bl.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
  const a = tr.x - tl.x + g * tr.x, b = bl.x - tl.x + k * bl.x, c = tl.x;
  const d = tr.y - tl.y + g * tr.y, e = bl.y - tl.y + k * bl.y, f = tl.y;
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${c},${f},0,1)`;
}

export function createStoryUI(root, { act, getState, getEar, setEar, toggleSound, isSoundOn, reducedMotion, clip, still }) {
  const stage = root.querySelector('.cafe-stage') || root;
  root.classList.add('story-mode');
  document.documentElement.classList.add('story-lock');

  const nums = clip ? scriptNumbers(clip) : null; // null: no clip, so the end card's receipt stays empty
  const ui = document.createElement('div');
  ui.className = 'story-ui';
  ui.innerHTML = `
    <div class="story-signface-wrap" aria-hidden="true"><canvas class="story-signface" width="512" height="840" hidden></canvas></div>
    <div class="story-chapter" hidden><div class="story-chapter-card"><p class="story-chapter-title"></p><p class="story-chapter-sub"></p></div><div class="story-chapter-art" hidden aria-hidden="true"></div></div>
    <p class="story-obj" hidden></p>
    <div class="story-thread" hidden aria-hidden="true"><p class="story-thread-name"></p><ol class="story-thread-list"></ol></div>
    <div class="story-talk" hidden aria-hidden="true">
      <span class="story-talk-face" aria-hidden="true"></span>
      <span class="story-talk-who"></span>
      <p class="story-talk-text"><span class="story-talk-typed"></span><span class="story-talk-rest"></span></p>
      <span class="story-hold"></span><span class="story-talk-more"><i>&#9660;</i></span>
    </div>
    <p class="story-say" aria-live="polite"></p>
    <p class="story-tap" hidden aria-hidden="true"><span class="story-tap-mark"><i>&#9660;</i></span>tap</p>
    <div class="story-end" hidden>
      <div class="story-end-dim"></div>
      <div class="story-end-slip"><div class="story-slip big">${nums ? slipHtml(nums) : ''}<button type="button" class="story-again">${RECEIPT.again}</button><p class="story-end-links"><a href="${REPO_URL}" target="_blank" rel="noopener">${RECEIPT.code}</a></p></div></div>
    </div>
    <div class="story-bar">
      <div class="story-ctrls">
        <button type="button" class="story-btn story-pause">Pause</button>
        <button type="button" class="story-btn story-stay" aria-pressed="false" hidden>Stay</button>
        <button type="button" class="story-btn story-ear" aria-pressed="false">Two ears</button>
        <button type="button" class="story-btn story-sound" aria-pressed="false">Sound: off</button>
      </div>
    </div>`;
  stage.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  const tap = $('.story-tap');
  const chapter = $('.story-chapter'), chapterTitle = $('.story-chapter-title'), chapterSub = $('.story-chapter-sub'), chapterArt = $('.story-chapter-art'), chapterCard = $('.story-chapter-card');
  const thread = $('.story-thread'), threadName = $('.story-thread-name'), threadList = $('.story-thread-list');
  const talk = $('.story-talk'), talkWho = $('.story-talk-who'), talkTyped = $('.story-talk-typed'), talkRest = $('.story-talk-rest');
  const objLine = $('.story-obj'), say = $('.story-say');
  const endCard = $('.story-end'), againB = $('.story-again');
  const pauseB = $('.story-pause'), stayB = $('.story-stay'), earB = $('.story-ear'), soundB = $('.story-sound');

  againB.addEventListener('click', () => go({ type: 'restart' }));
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

  // ---------- the script (dialogue-data.js): state, press, render ----------
  const dOpts = { script: clip ? fillScript(clip) : SCRIPT, reduced: !!reducedMotion };
  let dlg = initialDialogue();
  // a jump or a restart starts the target beat's lines from the top, also when it is the beat we are on
  function go(a) { dlg = initialDialogue(); act(a); }
  // a press finishes or closes the line on screen and never moves the walk; only at the door (`wait`) does dialoguePress
  // ask for 'next' (one press = one message, and with none left the walk goes in)
  function press() {
    const r = dialoguePress(dlg, getState(), dOpts);
    dlg = r.d;
    if (r.action) act({ type: r.action });
    else renderDialogue(getState());
  }
  // --talk-h: the talk box's height (plus a gap) while it is up, so the caption chip and the look-around hint ride just above it
  let lastTalkH = '';
  function syncTalkH() {
    // the name tab ("Me") sits on the box's top edge and sticks out above it: a caption of two lines spans the full width on a phone
    // and would touch it, so the gap grows by what sticks out (story-sound, 2026-12-11)
    const up = talk.hidden || !talkWho.offsetHeight ? 0 : Math.max(0, Math.round(talk.getBoundingClientRect().top - talkWho.getBoundingClientRect().top));
    const h = talk.hidden ? '0px' : `${talk.offsetHeight + 12 + up}px`;
    if (h !== lastTalkH) { lastTalkH = h; root.style.setProperty('--talk-h', h); }
  }
  const talkObs = typeof ResizeObserver === 'function' ? new ResizeObserver(syncTalkH) : null;
  if (talkObs) talkObs.observe(talk);
  let lastDKey = '', lastSaid = '', lastHold = '';
  function renderDialogue(state) {
    const v = dialogueView(dlg, state, dOpts);
    const hold = v.ring.toFixed(3);
    if (hold !== lastHold) { lastHold = hold; ui.style.setProperty('--hold', hold); } // the move-on fill, frozen by Pause
    const key = [state.i, v.kind, v.k, v.typed.length, v.done, v.obj, v.thread.length].join('|');
    if (key === lastDKey) return;
    lastDKey = key;
    objLine.hidden = !v.obj;
    objLine.textContent = v.obj || '';
    talk.hidden = v.kind !== 'think';
    chapter.hidden = v.kind !== 'title';
    chapter.classList.toggle('land', v.kind === 'title' && v.land === 'sign');
    renderThread(v.thread);
    if (v.kind === 'think') {
      talkWho.textContent = v.who;
      talkTyped.textContent = v.typed;                    // the rest of the line is laid out but hidden, so the box never changes size
      talkRest.textContent = v.text.slice(v.typed.length);
      talk.classList.toggle('done', v.done);
    } else if (v.kind === 'title') {
      const ears = v.art === 'ears';
      chapterTitle.textContent = v.text; chapterSub.textContent = v.sub || '';
      chapter.classList.toggle('cine', ears);
      chapterSub.hidden = ears || !v.sub;
      chapterArt.hidden = !ears;
      if (ears && !chapterArt.firstChild) { // two ears side by side: the left one dimmed and crossed out (muted), the right one clear
        chapterArt.innerHTML = `<span class="story-art-ear story-art-ear-l">${earSvg(false)}${CROSS_SVG}</span><span class="story-art-ear story-art-ear-r">${earSvg(true)}</span>`;
      }
    }
    syncTalkH();
    // screen readers get each line once, whole (the typing box itself is aria-hidden)
    const said = v.kind ? `${state.i}|${v.k}` : '';
    if (said !== lastSaid) { lastSaid = said; say.textContent = v.kind ? [v.who, v.art === 'ears' ? v.text + '. Left ear muted' : v.text, v.sub].filter(Boolean).join('. ') : ''; }
  }

  // The message thread (phone lines): the friend's name on top, one bubble per message so far, theirs on the left and mine on
  // the right. It is drawn over the 3D phone's screen: cafe.js gives the place every frame (placeThread); without a place it
  // stays out of sight (the phone is still coming up, or there is no 3D phone).
  let threadKey = '', threadAt = '';
  function renderThread(msgs) {
    const k = msgs.map((m) => `${m.from}:${m.text}`).join('|');
    if (k === threadKey) return;
    threadKey = k;
    thread.hidden = msgs.length === 0;
    const them = msgs.find((m) => m.from === 'them');
    threadName.textContent = them ? them.who : '';
    threadList.replaceChildren(...msgs.map((m) => {
      const li = document.createElement('li');
      li.className = `story-msg ${m.from === 'me' ? 'me' : 'them'}`;
      li.textContent = m.text;
      return li;
    }));
  }
  // rect: { x, y, w, h } in stage pixels (hand.js threadRect), or null
  function placeThread(rect) {
    const at = rect ? [rect.x, rect.y, rect.w, rect.h].map((n) => Math.round(n)).join(',') : '';
    if (at === threadAt) return;
    threadAt = at;
    thread.classList.toggle('placed', !!rect);
    if (!rect) return;
    const [x, y, w, h] = at.split(',');
    thread.style.left = `${x}px`; thread.style.top = `${y}px`; thread.style.width = `${w}px`; thread.style.height = `${h}px`;
  }

  // The street title flies from the centre of the screen to the chalk sign. rect: { x, y, w, h } in stage pixels (outdoor.js
  // signRect), or null (no sign on screen: the card just fades). Called every frame; writes nothing when nothing is flying.
  const smooth = (p) => { p = Math.min(1, Math.max(0, p)); return p * p * (3 - 2 * p); };
  let landSet = false;
  function placeSign(rect) {
    const v = dialogueView(dlg, getState(), dOpts);
    if (v.kind !== 'title' || v.land !== 'sign' || reducedMotion) {
      if (landSet) { landSet = false; chapterCard.style.transform = ''; chapterCard.style.opacity = ''; chapter.style.removeProperty('--land'); }
      return;
    }
    landSet = true;
    const r0 = LAND_START_S / TITLE_LAND_S;
    const p = smooth((v.ring - r0) / (1 - r0));
    chapter.style.setProperty('--land', p.toFixed(3));
    chapterCard.style.opacity = String(1 - smooth((p - 0.7) / 0.3));
    if (!rect) { chapterCard.style.transform = ''; return; }
    const cw = chapterCard.offsetWidth, ch = chapterCard.offsetHeight;
    const dx = rect.x + rect.w / 2 - (chapterCard.offsetLeft + cw / 2), dy = rect.y + rect.h / 2 - (chapterCard.offsetTop + ch / 2);
    const sc = Math.min(1, Math.max(0.05, rect.w / cw));
    chapterCard.style.transform = `translate(${dx * p}px, ${dy * p}px) scale(${Math.pow(sc, p)})`;
  }

  // The crisp copy of the chalk sign's face (narrow screens): the sign's own canvas drawn once into .story-signface, then laid over
  // the face by a perspective matrix. quad: { tl, tr, br, bl } or null; alpha 0..1 (acts.js signFaceAt); source: the chalk canvas.
  const signFace = $('.story-signface');
  let faceDrawn = false;
  function placeSignFace(quad, alpha, source) {
    if (source && !faceDrawn) { faceDrawn = true; signFace.getContext('2d').drawImage(source, 0, 0); }
    const wPx = quad ? Math.hypot(quad.tr.x - quad.tl.x, quad.tr.y - quad.tl.y) : 0;
    const o = alpha * smooth((wPx - SIGN_FACE.minW) / (SIGN_FACE.fullW - SIGN_FACE.minW));
    if (!quad || !source || o <= 0.003) { if (!signFace.hidden) signFace.hidden = true; return; }
    signFace.hidden = false;
    signFace.style.opacity = o.toFixed(3);
    signFace.style.transform = quadMatrix(256, 420, quad.tl, quad.tr, quad.br, quad.bl);
  }

  let lastKey = '';
  // dt: story seconds since the last call (0 on redraws and after an action); a still shows the untouched walk at that moment
  function update(state, dt = 0) {
    dlg = still ? dialogueAt(state, dOpts) : dialogueTick(dlg, state, dt, dOpts);
    renderDialogue(state);
    const b = BEATS[state.i];
    const isWait = b.id === WAIT_ID;
    const seated = b.cam === 'seat';
    const ear = getEar();
    const snd = isSoundOn ? isSoundOn() : false;
    const endShown = b.id === 'end' && (reducedMotion || state.local >= END_CARD_S);
    const key = [state.i, state.paused, state.stay, ear, snd, endShown, state.clicked].join('|');
    if (key === lastKey) return;
    lastKey = key;

    tap.hidden = !isWait;
    if (endShown && endCard.hidden) { endCard.hidden = false; void endCard.offsetWidth; }
    endCard.classList.toggle('on', endShown);
    if (!endShown) endCard.hidden = true;
    root.classList.toggle('story-wait-on', isWait);
    root.classList.toggle('story-look', state.i === FIRST_SEATED);
    root.classList.toggle('story-quiet', !b.marks); // street, door and end: no café sound, so no café caption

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

  // press (finishes or closes the line on screen; at the door it also walks in; it never moves the walk elsewhere): click or tap on empty stage, Space, Enter, Right, wheel down, swipe up (not on a seated beat); prev: Left, wheel up
  const onDown = (e) => {
    if (own(e) || (e.pointerType === 'mouse' && e.button !== 0)) { downAt = null; return; }
    downAt = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch' };
  };
  const onUp = (e) => {
    if (!downAt || e.pointerId !== downAt.id) return;
    const dx = e.clientX - downAt.x, dy = e.clientY - downAt.y, touch = downAt.touch;
    downAt = null;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    // a touch drag of SWIPE_PX or more, clearly vertical: up is a press, but not on a seated beat, where any touch drag is the head turn; down does nothing (it is not in the input map)
    if (touch && ady >= SWIPE_PX && ady > 2 * adx) { if (dy < 0 && BEATS[getState().i].cam !== 'seat') press(); }
    else if (adx < TAP_PX && ady < TAP_PX) press();                                                    // a tap on empty stage
  };
  const onCancel = () => { downAt = null; };
  const onWheel = (e) => {
    e.preventDefault();
    if (Math.abs(e.deltaY) < 4) return;
    const now = performance.now();
    if (now - lastWheel < WHEEL_MS) return;
    lastWheel = now;
    if (e.deltaY > 0) press(); else act({ type: 'prev' });
  };
  const onKey = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (own(e)) return;
    if (e.repeat) return; // a held key is one press, not a run through the walk
    if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ' || e.code === 'Space') { e.preventDefault(); press(); }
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
    if (talkObs) talkObs.disconnect();
    root.style.removeProperty('--talk-h');
    ui.remove();
    root.classList.remove('story-mode', 'story-wait-on', 'story-look', 'story-quiet');
    document.documentElement.classList.remove('story-lock');
  }

  return { update, destroy, press, placeThread, placeSign, placeSignFace, view: () => dialogueView(dlg, getState(), dOpts), dialogue: () => dlg,
    // how many lines of the current beat have not closed yet (a shown line counts as left)
    linesLeft: () => { const id = BEATS[getState().i].id; const n = (dOpts.script[id] ? dOpts.script[id].lines : []).length; return dlg.beat !== id ? n : Math.max(0, n - (dlg.shown ? dlg.shown.k : dlg.k)); },
    resetDialogue: () => { dlg = initialDialogue(); } };
}

// No-WebGL fallback of the walk: the script's lines as numbered steps (the inner voice as it is, phone messages as "Name: text"),
// then, when a clip is given, the result sentence (both numbers, resultText) and the link to the code.
// Sits between the still image and the café controls (Play, time, Listen as, Sound), which keep the audio and the ear switch.
export function createStorySteps(root, stage, clip) {
  root.classList.add('cafe-steps-mode');
  const panel = document.createElement('div');
  panel.className = 'story-steps';
  const ol = document.createElement('ol');
  ol.className = 'story-steps-list';
  const script = clip ? fillScript(clip) : SCRIPT;
  for (const b of BEATS) {
    for (const l of script[b.id].lines) {
      if (l.kind === 'title') continue; // chapter cards are headings of the walk, not steps
      const li = document.createElement('li');
      li.textContent = l.kind === 'phone' || l.kind === 'say' ? `${l.who}: ${l.text}` : l.text;
      ol.appendChild(li);
    }
  }
  panel.appendChild(ol);
  const end = document.createElement('div');
  end.className = 'story-steps-end';
  if (clip) {
    const result = document.createElement('p');
    result.className = 'story-steps-result';
    result.textContent = resultText(scriptNumbers(clip));
    end.appendChild(result);
  }
  end.insertAdjacentHTML('beforeend', `<p class="story-end-links"><a href="${REPO_URL}" target="_blank" rel="noopener">${RECEIPT.code}</a></p>`);
  panel.appendChild(end);
  stage.insertBefore(panel, stage.querySelector('.cafe-bottom'));
  return panel;
}
