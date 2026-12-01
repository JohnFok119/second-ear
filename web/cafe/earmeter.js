// Ear meters (story walk, C14): two small ears with live bars, so the Two ears / My ear switch can be SEEN.
// Pure data half (earLevels, barHeights): no DOM, no three.js, run under node by scripts/check_earmeter.mjs.
// Render half (createEarMeter): a small pill over the stage, story mode only, shown while the café is (BEATS[].marks).
// Levels come from the clip's sources (az_deg + intervals), never from WebAudio, so stills and tests agree.
import { activeAt } from './geo.js';

const D2R = Math.PI / 180;
// HEAD SHADOW (a picture, not acoustics): a source straight ahead or behind reaches both ears equally (0.6 each); a source
// at az +90 (my left) reaches the left ear at 1.0 and the right ear at 0.2; az -90 is the mirror image.
//   wLeft = 0.6 + 0.4 sin(az), wRight = 0.6 - 0.4 sin(az)     (az: + left, as in geo.js)
// The clip has no per-source gain, so every active source counts the same (gain 1). Summed weight s -> level 1 - exp(-GAIN s),
// which stays in 0..1, is 0 for silence and saturates when the café is loud.
export const SHADOW = 0.4;
export const BASE = 0.6;
export const GAIN = 0.9;

export const weightLeft = (azDeg) => BASE + SHADOW * Math.sin(azDeg * D2R);
export const weightRight = (azDeg) => BASE - SHADOW * Math.sin(azDeg * D2R);
const squash = (s) => 1 - Math.exp(-GAIN * s);

/** { left, right: 0..1, leftCut } at clip time t. ear: 'two' | 'mine' (my ear: left is deaf, always 0 and cut). */
export function earLevels(clip, t, ear) {
  const act = clip && clip.sources ? activeAt(clip.sources, t) : [];
  let l = 0, r = 0;
  for (const s of act) { l += weightLeft(s.az_deg); r += weightRight(s.az_deg); }
  const mine = ear === 'mine';
  return { left: mine ? 0 : squash(l), right: squash(r), leftCut: mine };
}

// deterministic flicker 0..1 for bar i at 10 steps per second
function flick(i, step) {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(step + 7, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}

/** n bar heights 0..1 for a meter level at time t. Level 0: all zero. The bars share the level and wobble a little. */
export function barHeights(level, t, n = 5) {
  const out = [];
  const step = Math.floor(t * 10);
  for (let i = 0; i < n; i++) out.push(level <= 0 ? 0 : Math.min(1, level * (0.55 + 0.45 * flick(i, step))));
  return out;
}

// ---------------- render half ----------------
// an ear seen from the side: outer rim (a big C), inner curl, lobe. Drawn for the left ear; the right ear is mirrored.
export const earSvg = (flip) => `<svg viewBox="0 0 24 28" width="26" height="30" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}>`
  + '<path d="M18 3 C9 0 3 7 4 14 C5 20 8 22 10 25 C12 28 16 26 16 22 C16 19 20 18 20 12 C20 7 19 4 18 3 Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>'
  + '<path d="M9 9 C12 6 16 8 15 12 C14 15 11 14 11 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
export const CROSS_SVG = '<svg class="cafe-em-x" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4 L20 20 M20 4 L4 20" stroke="#ff6a4d" stroke-width="3.2" stroke-linecap="round"/></svg>';
const BARS = 5, BAR_PX = 26, FLAT_PX = 3, DROP_MS = 650;

export function createEarMeter(root, clip, { reducedMotion = false } = {}) {
  const stage = root.querySelector('.cafe-stage');
  if (!stage || !clip || !clip.sources) return { update() {} };
  const box = document.createElement('div');
  box.className = 'cafe-em';
  box.hidden = true;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'Ear meters: how loud it is in each ear');
  const side = (cls, flip, name) => {
    const g = document.createElement('div');
    g.className = `cafe-em-g ${cls}`;
    g.innerHTML = `<span class="cafe-em-top">${earSvg(flip)}<span class="cafe-em-bars">${'<i></i>'.repeat(BARS)}</span>${cls === 'em-l' ? CROSS_SVG : ''}</span><span class="cafe-em-n">${name}</span>`;
    return g;
  };
  const gl = side('em-l', false, 'left ear'), gr = side('em-r', true, 'right ear');
  box.append(gl, gr);
  stage.appendChild(box);
  const bl = [...gl.querySelectorAll('i')], br = [...gr.querySelectorAll('i')];
  const nameL = gl.querySelector('.cafe-em-n');
  let shown = false, prevEar = null, dropTimer = 0;

  const paint = (els, level, t, flat) => {
    const hs = barHeights(level, t, BARS);
    els.forEach((el, i) => { el.style.height = `${flat ? FLAT_PX : Math.max(FLAT_PX, Math.round(hs[i] * BAR_PX))}px`; });
  };

  function update(t, ear, visible) {
    if (!!visible !== shown) { shown = !!visible; box.hidden = !shown; }
    if (!shown) { prevEar = null; return; }
    const lv = earLevels(clip, t, ear);
    if (ear === 'mine' && prevEar === 'two' && !reducedMotion) { // the switch: left bars fall to flat, then the cross shows
      gl.classList.add('dropping');
      clearTimeout(dropTimer);
      dropTimer = setTimeout(() => gl.classList.remove('dropping'), DROP_MS);
    }
    prevEar = ear;
    gl.classList.toggle('cut', lv.leftCut);
    const label = lv.leftCut ? 'left ear: deaf' : 'left ear';
    if (nameL.textContent !== label) nameL.textContent = label;
    paint(bl, lv.left, t, lv.leftCut);
    paint(br, lv.right, t, false);
  }
  return { update };
}
