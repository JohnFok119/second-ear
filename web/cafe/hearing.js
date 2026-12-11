// Hearing made visible: word bubbles over the café (DOM overlay, crisp text over the pixelated canvas).
// Each bubble also carries a small bar strip of the six pitch bands (hollow outline = buried under the noise,
// solid amber = audible). A talker who is off-screen gets the same bubble pinned to the matching screen edge,
// with a direction label and an arrow, so the Two ears / My ear difference shows without turning the view.
// In My ear mode a bubble that two ears would hear much better looks muffled (see .cafe-bub.muffled in style.css);
// when the words are lost (C14) lost words become wavy scribbles and the whole bubble darkens and blurs by how much is lost (.lossy).
// Data comes from hearing-data.js; everything here is a pure function of (t, mode), so scrubbing works.
// No clip.clarity / clip.words (an old clip): nothing is created and update() does nothing.
import { bubbleView, hintLine, bandBars, barStyle, muffled, liveDir } from './hearing-data.js';

// Who owns which sound (same mapping as people.js).
const OWNER = { talk_front: 'friend', talk_left: 'left', laugh_right: 'right', talk_behind: 'back', laugh_behind: 'walker1' };

export const EDGE_PAD = 22; // px between the screen edge and a pinned bubble (room for the arrow)
const EDGE_Y = 1 / 3; // pinned bubbles sit at about one third of the stage height
const HAND_OVER = 0.12; // share of the stage width over which an on-screen bubble drifts to its edge pose
const BAR_PX = 22; // height of the bar strip
const EAR_SVG = '<svg viewBox="0 0 12 12" width="16" height="16" shape-rendering="crispEdges" aria-hidden="true">'
  + '<g fill="#2a1d14"><rect x="4" y="1" width="3" height="1"/><rect x="3" y="2" width="1" height="1"/><rect x="7" y="2" width="2" height="1"/>'
  + '<rect x="2" y="3" width="1" height="4"/><rect x="9" y="3" width="1" height="3"/><rect x="5" y="3" width="2" height="1"/>'
  + '<rect x="4" y="4" width="1" height="2"/><rect x="8" y="6" width="1" height="1"/><rect x="7" y="7" width="1" height="2"/>'
  + '<rect x="3" y="7" width="1" height="1"/><rect x="4" y="8" width="1" height="1"/><rect x="5" y="9" width="2" height="1"/></g>'
  + '<g fill="#d2402c"><rect x="0" y="0" width="2" height="1"/><rect x="1" y="1" width="2" height="1"/><rect x="2" y="2" width="2" height="1"/>'
  + '<rect x="3" y="3" width="2" height="1"/><rect x="4" y="4" width="2" height="1"/><rect x="5" y="5" width="2" height="1"/>'
  + '<rect x="6" y="6" width="2" height="1"/><rect x="7" y="7" width="2" height="1"/><rect x="8" y="8" width="2" height="1"/>'
  + '<rect x="9" y="9" width="2" height="1"/><rect x="10" y="10" width="2" height="1"/></g></svg>';

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

export function createHearing(THREE, root, scene3d, camera, clip, sceneData, people) {
  const ids = clip && clip.clarity && clip.clarity.talkers
    ? Object.keys(clip.clarity.talkers).filter((id) => OWNER[id] && people.byId[OWNER[id]])
    : [];
  if (!ids.length) return { update() {}, setVisible() {}, setHint() {}, setSay() {}, offscreen() { return false; } };

  const stage = root.querySelector('.cafe-stage');
  const overlay = document.createElement('div');
  overlay.className = 'cafe-bub-layer';
  overlay.setAttribute('aria-hidden', 'true'); // the caption carries the same information for screen readers
  stage.appendChild(overlay);

  const talkers = {};
  for (const id of ids) {
    const bub = document.createElement('div');
    bub.className = 'cafe-bub';
    bub.dataset.talker = id;
    bub.hidden = true;
    const mk = (tag, cls) => { const e = document.createElement(tag); e.className = cls; bub.appendChild(e); return e; };
    const lbl = mk('span', 'cafe-bub-l');
    const txt = mk('span', 'cafe-bub-t');
    const barsEl = mk('span', 'cafe-bub-bars');
    const bars = [];
    for (let b = 0; b < 6; b++) bars.push(barsEl.appendChild(document.createElement('i')));
    const ic = mk('span', 'cafe-bub-ic');
    ic.innerHTML = EAR_SVG;
    const ar = mk('span', 'cafe-bub-ar');
    overlay.appendChild(bub);
    talkers[id] = { bub, lbl, txt, ic, ar, bars, text: null, mode: null, edge: false, off: false };
  }

  // C14 switch hint: ONE bubble pinned to the left edge showing the left talker's line; it goes from crisp to scribble when the ear flips.
  const hintEl = document.createElement('div');
  hintEl.className = 'cafe-bub edge edge-l hint';
  hintEl.hidden = true;
  hintEl.innerHTML = '<span class="cafe-bub-l"></span><span class="cafe-bub-t"><span class="cafe-hint-a"></span><span class="cafe-hint-b"></span></span>';
  hintEl.style.top = `${(EDGE_Y * 100).toFixed(1)}%`;
  hintEl.style.left = `${EDGE_PAD}px`;
  hintEl.style.transform = 'translate(0, -50%)';
  overlay.appendChild(hintEl);
  const hintA = hintEl.querySelector('.cafe-hint-a'), hintB = hintEl.querySelector('.cafe-hint-b');
  let hintKey = '';

  /** on: show the hint (switch beat); mode: 'two' crisp, 'mine' scribble. t: clip time (picks the line). */
  function setHint(on, mode, t) {
    const show = !!on && visible && ids.includes('talk_left');
    if (hintEl.hidden === show) hintEl.hidden = !show;
    if (!show) { hintKey = ''; return; }
    const line = hintLine(clip, 'talk_left', t);
    const key = line.words.join(' ') + (line.speaking ? '|s' : '|i');
    if (key !== hintKey) {
      hintKey = key;
      hintA.textContent = line.words.join(' ');
      hintB.textContent = '';
      line.words.forEach((w, i) => {
        if (i) hintB.appendChild(document.createTextNode(' '));
        const sp = document.createElement('span'); sp.className = 'cafe-scrib'; sp.textContent = w; hintB.appendChild(sp);
      });
      hintEl.classList.toggle('idle', !line.speaking);
    }
    // C17: the label and the pinned side follow where the left talker is from the live head, not a fixed "on your left"
    camera.updateMatrixWorld();
    people.byId[OWNER.talk_left].head.getWorldPosition(head);
    lp.set(head.x, head.y + 0.42, head.z).applyMatrix4(camera.matrixWorldInverse);
    const onLeft = lp.x <= 0;
    const word = liveDir(lp.x, lp.z);
    const lblEl = hintEl.querySelector('.cafe-bub-l');
    if (lblEl.textContent !== word) lblEl.textContent = word;
    hintEl.classList.toggle('edge-l', onLeft);
    hintEl.classList.toggle('edge-r', !onLeft);
    hintEl.style.left = onLeft ? `${EDGE_PAD}px` : 'auto';
    hintEl.style.right = onLeft ? 'auto' : `${EDGE_PAD}px`;
    hintEl.classList.toggle('mine', mode === 'mine');
  }

  // a line someone says out loud (the friend's "Bye!"): one bubble over that person's head, no bars, no label, never pinned to an edge
  const sayEl = document.createElement('div');
  sayEl.className = 'cafe-bub say';
  sayEl.hidden = true;
  const sayTxt = document.createElement('span');
  sayTxt.className = 'cafe-bub-t';
  sayEl.appendChild(sayTxt);
  overlay.appendChild(sayEl);
  let say = null; // null or { by, text }
  function setSay(s) { say = s || null; }

  let visible = true;
  const head = new THREE.Vector3(), v = new THREE.Vector3(), lp = new THREE.Vector3();

  function hideBub(tk) { if (!tk.bub.hidden) tk.bub.hidden = true; tk.off = false; }

  function update(t, mode) {
    camera.updateMatrixWorld();
    const w = stage.clientWidth, h = stage.clientHeight;
    const sayer = visible && say && people.byId[say.by] ? say.by : null;
    for (const id of ids) {
      const tk = talkers[id];
      if (sayer && OWNER[id] === sayer) { hideBub(tk); continue; } // one bubble over a head
      const bars = visible ? bandBars(clip, id, mode, t) : null;
      const view = visible ? bubbleView(clip, id, mode, t) : { words: [], lost: 0 };
      const text = view.words.map((w) => (w.scribble ? '~' : '') + w.text).join(' ');
      if (!bars && !text) { hideBub(tk); continue; }
      const c = people.byId[OWNER[id]];
      c.head.getWorldPosition(head);

      v.set(head.x, head.y + 0.42, head.z);
      lp.copy(v).applyMatrix4(camera.matrixWorldInverse); // camera space: +x right, -z ahead
      const behind = lp.z >= 0;
      v.project(camera);
      const px = (v.x * 0.5 + 0.5) * w;
      let py = (-v.y * 0.5 + 0.5) * h;
      const off = behind || px < 0 || px > w;
      tk.off = off;
      py = Math.min(Math.max(py, 8), h - 8);
      const left = behind ? lp.x <= 0 : px < w / 2; // pinned side; behind: the nearer side
      // 0 = ordinary on-screen bubble, 1 = pinned to the edge; blends over the last HAND_OVER of the width
      const e = off ? 1 : 1 - smooth(0, HAND_OVER * w, Math.min(px, w - px));
      const isEdge = e >= 0.5;

      if (text !== tk.text) {
        tk.text = text;
        tk.txt.textContent = '';
        view.words.forEach((w, i) => { // C14: a word lost in My ear is a wavy line, its letters hidden (style.css .cafe-scrib)
          if (i) tk.txt.appendChild(document.createTextNode(' '));
          if (w.scribble) { const s = document.createElement('span'); s.className = 'cafe-scrib'; s.textContent = w.text; tk.txt.appendChild(s); }
          else tk.txt.appendChild(document.createTextNode(w.text));
        });
      }
      tk.bub.classList.toggle('lossy', view.lost > 0);
      tk.bub.style.setProperty('--lost', view.lost.toFixed(2));
      const mf = muffled(clip, id, mode, t);
      tk.bub.classList.toggle('muffled', mf);
      tk.bub.classList.toggle('nobody', !text);
      if (tk.mode !== null && tk.mode !== mode && !tk.bub.hidden) {
        tk.bub.classList.remove('swap');
        void tk.bub.offsetWidth; // restart the 150 ms swap animation (CSS turns it off for reduced motion)
        tk.bub.classList.add('swap');
      }
      tk.mode = mode;

      if (bars) {
        bars.forEach((bar, i) => {
          const s = barStyle(bar.level, bar.aud);
          const el = tk.bars[i];
          el.style.height = `${Math.max(5, Math.round(s.height * BAR_PX))}px`;
          el.style.setProperty('--f', s.fill.toFixed(2));
        });
      }
      tk.bars[0].parentNode.hidden = !bars;

      tk.bub.hidden = false;
      if (isEdge !== tk.edge) {
        tk.edge = isEdge;
        tk.bub.classList.toggle('edge', isEdge);
      }
      tk.bub.classList.toggle('edge-l', isEdge && left);
      tk.bub.classList.toggle('edge-r', isEdge && !left);
      if (isEdge) {
        tk.lbl.textContent = liveDir(lp.x, lp.z, !behind && (px < 0 || px > w) ? (left ? 'l' : 'r') : null); // head-relative, from the live camera
        // never cover the centre third on a normal screen; on a phone up to 45% of the width
        const cap = w < 600 ? 0.45 * w : Math.max(90, w / 3 - EDGE_PAD - 4);
        tk.bub.style.maxWidth = `${cap.toFixed(0)}px`;
      } else tk.bub.style.maxWidth = '';
      const half = tk.bub.offsetWidth / 2;
      const clampX = Math.min(Math.max(px, half + 4), Math.max(half + 4, w - half - 4));
      const pinX = left ? EDGE_PAD + half : w - EDGE_PAD - half;
      const x = clampX + (pinX - clampX) * e;
      const y = py + (EDGE_Y * h - py) * e;
      tk.bub.style.left = `${x.toFixed(1)}px`;
      tk.bub.style.top = `${y.toFixed(1)}px`;
      tk.bub.style.setProperty('--e', e.toFixed(3));
      tk.bub.style.setProperty('--tail', `${(px - clampX).toFixed(1)}px`); // the tail keeps pointing at the talker
    }
    placeSay(sayer, w, h);
    // bubbles pinned to the same side must not sit on top of each other: walk them top to bottom (a pinned bubble is centred on its top)
    for (const side of ['edge-l', 'edge-r']) {
      let nextTop = -Infinity;
      for (const id of ids) {
        const b = talkers[id].bub;
        if (b.hidden || !b.classList.contains(side)) continue;
        const half = b.offsetHeight / 2;
        let top = parseFloat(b.style.top);
        if (top - half < nextTop) { top = nextTop + half; b.style.top = `${top.toFixed(1)}px`; }
        nextTop = top + half + 8;
      }
    }
  }

  function placeSay(sayer, w, h) {
    if (!sayer) { if (!sayEl.hidden) sayEl.hidden = true; return; }
    people.byId[sayer].head.getWorldPosition(head);
    v.set(head.x, head.y + 0.42, head.z);
    lp.copy(v).applyMatrix4(camera.matrixWorldInverse);
    v.project(camera);
    const px = (v.x * 0.5 + 0.5) * w;
    const py = Math.min(Math.max((-v.y * 0.5 + 0.5) * h, 8), h - 8);
    if (lp.z >= 0 || px < 0 || px > w) { if (!sayEl.hidden) sayEl.hidden = true; return; }
    if (sayTxt.textContent !== say.text) sayTxt.textContent = say.text;
    sayEl.hidden = false;
    const half = sayEl.offsetWidth / 2;
    const x = Math.min(Math.max(px, half + 4), Math.max(half + 4, w - half - 4));
    sayEl.style.left = `${x.toFixed(1)}px`;
    sayEl.style.top = `${py.toFixed(1)}px`;
    sayEl.style.setProperty('--tail', `${(px - x).toFixed(1)}px`);
  }

  function setVisible(on) {
    visible = !!on;
    overlay.hidden = !visible;
  }

  /** True while this sound's talker is talking (has a bubble) and their head is off-screen. */
  function offscreen(id) {
    const tk = talkers[id];
    return !!tk && !tk.bub.hidden && tk.off;
  }

  return { update, setVisible, setHint, setSay, offscreen };
}
