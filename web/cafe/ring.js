// Seat-view ring (older café page only): a circle round the middle of the view. Top of the ring = straight ahead of the camera,
// right of the ring = to the right. A dot on the ring is where the active model thinks a sound is (warm amber for two ears,
// cooler grey for my ear, bigger = steadier); with "show the answer" on, thin ticks just outside the ring show the true directions.
// Data: ringDots in marks-data.js (pure). Look: .cafe-ring* in style.css. The drawing is aria-hidden (the caption says the same in words).
import { ringDots } from './marks-data.js';

const DIAMETER = 0.38; // of the smaller stage side

export function createRing(root, clip, sceneData, getYaw) {
  const ok = !!(clip && clip.models && clip.models.binaural && clip.models.right);
  const stage = root.querySelector('.cafe-stage');
  if (!ok || !stage) return { update() {}, setVisible() {}, setAnswer() {} };

  const layer = document.createElement('div');
  layer.className = 'cafe-ring-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;
  const markLayer = stage.querySelector('.cafe-mark-layer');
  const bubLayer = stage.querySelector('.cafe-bub-layer');
  const before = markLayer || bubLayer; // beside the mark layer, under the word bubbles
  if (before) stage.insertBefore(layer, before); else stage.appendChild(layer);

  const circle = document.createElement('div');
  circle.className = 'cafe-ring';
  layer.appendChild(circle);
  const dotEls = [], tickEls = [];
  const pool = (list, n, cls) => {
    while (list.length < n) { const e = document.createElement('div'); e.className = cls; layer.appendChild(e); list.push(e); }
    list.forEach((e, i) => { const hide = i >= n; if (e.hidden !== hide) e.hidden = hide; });
  };

  let visible = false, answer = false;
  const setVisible = (v) => { visible = !!v; layer.hidden = !visible; };
  const setAnswer = (v) => { answer = !!v; };

  function update(t, ear) {
    const on = visible && ear !== 'none';
    if (layer.hidden === on) layer.hidden = !on;
    if (!on) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    const r = Math.min(w, h) * DIAMETER / 2;
    const cx = w / 2, cy = h / 2;
    layer.classList.toggle('mine', ear === 'mine');
    circle.style.cssText = `left:${(cx - r).toFixed(1)}px;top:${(cy - r).toFixed(1)}px;width:${(2 * r).toFixed(1)}px;height:${(2 * r).toFixed(1)}px`;
    const d = ringDots(clip, sceneData, t, ear, getYaw());
    const at = (deg, rad) => { const a = deg * Math.PI / 180; return [cx + rad * Math.sin(a), cy - rad * Math.cos(a)]; };

    pool(dotEls, d.guesses.length, 'cafe-ring-dot');
    d.guesses.forEach((g, i) => {
      const [x, y] = at(g.angleDeg, r), e = dotEls[i];
      e.style.left = `${x.toFixed(1)}px`; e.style.top = `${y.toFixed(1)}px`;
      e.style.setProperty('--s', `${(10 + 16 * g.weight).toFixed(1)}px`);
    });

    const ticks = answer ? d.truth : [];
    pool(tickEls, ticks.length, 'cafe-ring-tick');
    ticks.forEach((s, i) => {
      const [x, y] = at(s.angleDeg, r + 14), e = tickEls[i];
      e.style.left = `${x.toFixed(1)}px`; e.style.top = `${y.toFixed(1)}px`;
      e.style.transform = `translate(-50%, -50%) rotate(${s.angleDeg.toFixed(1)}deg)`;
    });
  }

  return { update, setVisible, setAnswer };
}
