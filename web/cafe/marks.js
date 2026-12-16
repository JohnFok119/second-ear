// Sound marks (story walk, option B): what the model hears, drawn over the café as a DOM layer like hearing.js.
// Each steadied guess is a ripple at the screen projection of its room position (warm amber for two ears, a cooler grey
// for my ear), sized by weight; the true places are faint thin rings. A guess that is off-screen or behind the camera
// becomes an arrow chip pinned to the screen edge with a direction label (the same edge pad and labels as the bubbles).
// Positions are seat-relative room positions even while the visitor walks (an approximation, see the architecture note).
// Reduced motion: no ripple animation, static dots (style.css). A clip without models: nothing is created.
// Data: marks-data.js (pure). Look: .cafe-mark* in style.css.
import { marksAt, markPosition, listenerAt, MARK_DEFAULT_DIST } from './marks-data.js';
import { liveDir } from './hearing-data.js';
import { EDGE_PAD } from './hearing.js';

const CHIP_Y = 0.6;   // edge chips start at 60% of the stage height; the bubble edge chips sit near 33%
const CHIP_STEP = 30; // px between stacked chips
const CHIP_MAX = 4;   // chips per side

export function createMarks(THREE, root, camera, clip, sceneData) {
  const ok = !!(clip && clip.models && clip.models.binaural && clip.models.right);
  const stage = root.querySelector('.cafe-stage');
  if (!ok || !stage) return { update() {}, setVisible() {} };

  const overlay = document.createElement('div');
  overlay.className = 'cafe-mark-layer';
  overlay.setAttribute('aria-hidden', 'true'); // the caption and bubbles carry the same information
  overlay.hidden = true;
  const bubLayer = stage.querySelector('.cafe-bub-layer');
  if (bubLayer) stage.insertBefore(overlay, bubLayer); // under the word bubbles, never over their text
  else stage.appendChild(overlay);

  const guessEls = [], ringEls = [], chipEls = [];
  const mk = (cls, parent = overlay, tag = 'div') => { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; };
  const pool = (list, n, make) => {
    while (list.length < n) list.push(make());
    list.forEach((e, i) => { const hide = i >= n; if (e.hidden !== hide) e.hidden = hide; });
  };
  const makeGuess = () => { const g = mk('cafe-mark'); mk('cafe-mark-r', g, 'i'); mk('cafe-mark-r r2', g, 'i'); mk('cafe-mark-d', g, 'i'); return g; };
  const makeRing = () => mk('cafe-mark-truth');
  const makeChip = () => { const c = mk('cafe-mark-chip'); mk('cafe-mark-ar', c, 'i'); mk('cafe-mark-l', c, 'span'); return c; };

  let shown = false, wanted = true;
  const p = new THREE.Vector3(), lp = new THREE.Vector3();

  // screen position of a room point: { x, y, behind, off }
  function project(pos, w, h) {
    p.set(pos.x, pos.y, pos.z);
    lp.copy(p).applyMatrix4(camera.matrixWorldInverse); // camera space: +x right, -z ahead
    const behind = lp.z >= 0;
    p.project(camera);
    const x = (p.x * 0.5 + 0.5) * w, y = (-p.y * 0.5 + 0.5) * h;
    return { x, y, behind, off: behind || x < 0 || x > w || y < 0 || y > h, lx: lp.x, lz: lp.z };
  }

  function update(t, ear, visible) {
    const on = !!(visible && wanted && ear !== 'none');
    if (on !== shown) { shown = on; overlay.hidden = !on; }
    if (!on) return;
    camera.updateMatrixWorld();
    const w = stage.clientWidth, h = stage.clientHeight;
    overlay.classList.toggle('mine', ear === 'mine');
    const md = marksAt(clip, sceneData, t, ear);
    const pose = listenerAt(clip, t);
    const dist = new Map(md.truth.map((s) => [s.id, s.dist]));

    // true places: faint thin rings, on-screen only
    const rings = [];
    for (const s of md.truth) {
      const q = project(markPosition(s.az, s.el, s.dist, pose), w, h);
      if (!q.off) rings.push(q);
    }
    pool(ringEls, rings.length, makeRing);
    rings.forEach((q, i) => { ringEls[i].style.left = `${q.x.toFixed(1)}px`; ringEls[i].style.top = `${q.y.toFixed(1)}px`; });

    // guesses: ripple on screen, edge chip otherwise (one chip per side and label, with a count)
    const dots = [];
    const chips = new Map();
    for (const g of md.guesses) {
      const d = g.id !== null && dist.has(g.id) ? dist.get(g.id) : MARK_DEFAULT_DIST;
      const q = project(markPosition(g.az, g.el, d, pose), w, h);
      if (!q.off) { dots.push({ q, g }); continue; }
      const left = q.behind ? q.lx <= 0 : q.x < w / 2;
      const label = liveDir(q.lx, q.lz, !q.behind && (q.x < 0 || q.x > w) ? (left ? 'l' : 'r') : null); // head-relative, from the live camera
      const key = `${left ? 'l' : 'r'}|${label}`;
      const c = chips.get(key);
      if (c) { c.n++; c.miss = c.miss && !g.hit; } else chips.set(key, { left, label, n: 1, miss: !g.hit });
    }
    pool(guessEls, dots.length, makeGuess);
    dots.forEach(({ q, g }, i) => {
      const el = guessEls[i];
      el.style.left = `${q.x.toFixed(1)}px`;
      el.style.top = `${q.y.toFixed(1)}px`;
      el.style.setProperty('--s', `${(16 + 28 * g.weight).toFixed(0)}px`);
      el.classList.toggle('miss', ear === 'mine' && !g.hit); // C14: a guess that misses (cannot place the sound) is dark and blurred
    });
    const list = [...chips.values()];
    const used = { l: 0, r: 0 };
    const placed = [];
    for (const c of list) {
      const side = c.left ? 'l' : 'r';
      if (used[side] >= CHIP_MAX) continue;
      placed.push({ ...c, slot: used[side]++ });
    }
    pool(chipEls, placed.length, makeChip);
    placed.forEach((c, i) => {
      const el = chipEls[i];
      el.classList.toggle('edge-l', c.left);
      el.classList.toggle('edge-r', !c.left);
      el.classList.toggle('miss', ear === 'mine' && c.miss);
      el.style[c.left ? 'left' : 'right'] = `${EDGE_PAD}px`;
      el.style[c.left ? 'right' : 'left'] = 'auto';
      el.style.top = `${(CHIP_Y * h + c.slot * CHIP_STEP).toFixed(0)}px`;
      const txt = c.n > 1 ? `${c.label} ×${c.n}` : c.label;
      if (el.lastChild.textContent !== txt) el.lastChild.textContent = txt;
    });
  }

  function setVisible(on) {
    wanted = !!on;
    if (!wanted && shown) { shown = false; overlay.hidden = true; }
  }

  return { update, setVisible };
}
