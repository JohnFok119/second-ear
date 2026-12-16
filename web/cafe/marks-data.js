// Pure data for the sound marks (option B): what the model guessed, steadied over a short window, and where the true sources are.
// No DOM, no three.js. The render half (screen edges, drawing) lives elsewhere; scripts/check_marks.mjs checks this file.
// ear 'two' = models.binaural (both ears), 'mine' = models.right (my ear only).
import { HIT_DEG, angleDeg, frameAt, markerData } from './markers.js';
import { EAR_Y, azToXZ, xzToAz } from './geo.js';

export const MARK_DEFAULT_DIST = 2.0; // metres, for a guess with no matched truth distance
const D2R = Math.PI / 180;

/** Circular mean of azimuths in degrees, in (-180, 180]. */
function meanAz(azs) {
  let s = 0, c = 0;
  for (const a of azs) { s += Math.sin(a * D2R); c += Math.cos(a * D2R); }
  return Math.atan2(s, c) / D2R;
}

/**
 * Guesses at frame f steadied over windowS: cluster the guesses of the last n frames (n = round(windowS*fps), fewer at the clip start)
 * by angle (within HIT_DEG of the cluster's first guess, newest frame first), keep clusters seen in at least half of those frames.
 * Returns [{az, el, weight}], weight = share of window frames the cluster was seen in (0..1), at most the raw max per frame in the window.
 */
export function steadyGuesses(frames, f, fps, windowS = 0.3) {
  const n = Math.max(1, Math.round(windowS * fps));
  const lo = Math.max(0, f - n + 1), hi = Math.min(frames.length - 1, f);
  if (hi < lo) return [];
  const nEff = hi - lo + 1;
  const clusters = []; // { seed, members:[{az, el}], seen:Set(frame) }
  let rawMax = 0;
  for (let k = hi; k >= lo; k--) {
    const fr = frames[k] || [];
    rawMax = Math.max(rawMax, fr.length);
    for (const [az, el] of fr) {
      const g = { az, el };
      let cl = clusters.find((c) => angleDeg(c.seed, g) <= HIT_DEG);
      if (!cl) { cl = { seed: g, members: [], seen: new Set() }; clusters.push(cl); }
      cl.members.push(g);
      cl.seen.add(k);
    }
  }
  const out = clusters
    .filter((c) => c.seen.size * 2 >= nEff)
    .map((c) => ({
      az: meanAz(c.members.map((m) => m.az)),
      el: c.members.reduce((s, m) => s + m.el, 0) / c.members.length,
      weight: c.seen.size / nEff,
    }))
    .sort((a, b) => b.weight - a.weight || a.az - b.az || a.el - b.el);
  return out.slice(0, rawMax);
}

/** A truth item from markerData (seat-frame az, dist) as seen from the listener pose: the offset from the listener, turned by -heading. el follows from the same height over the new horizontal distance (the 3D point must stay put). */
function toListener(s, pose) {
  const d = s.dist * Math.cos(s.el * D2R);
  const w = azToXZ(s.az, d);
  const dx = w.x - pose.x, dz = w.z - pose.z;
  const h = pose.heading_deg * D2R, c = Math.cos(h), sn = Math.sin(h);
  const rx = dx * c - dz * sn, rz = dx * sn + dz * c; // inverse of markPosition's turn
  const horiz = Math.hypot(rx, rz);
  const y = s.dist * Math.sin(s.el * D2R);
  return { ...s, az: horiz < 1e-9 ? s.az : xzToAz(rx, rz), el: Math.atan2(y, horiz) / D2R, dist: Math.hypot(horiz, y) };
}

/** { guesses:[{az, el, weight, hit, id|null}], truth:[{id, az, el, dist}] } at time t. ear: 'two' | 'mine'. */
export function marksAt(clip, scene, t, ear) {
  const md = markerData(clip, scene, t);
  const pose = listenerAt(clip, t);
  if (pose) md.truth = md.truth.map((s) => toListener(s, pose));
  const model = clip.models[ear === 'two' ? 'binaural' : 'right'];
  const hitDeg = clip.hit_deg ?? HIT_DEG;
  const steady = steadyGuesses((model && model.frames) || [], frameAt(clip, t), clip.fps);
  const guesses = steady.map((g) => {
    let best = null, bestA = Infinity;
    for (const s of md.truth) {
      const a = angleDeg(g, s);
      if (a <= hitDeg && a < bestA) { best = s; bestA = a; }
    }
    return { az: g.az, el: g.el, weight: g.weight, hit: best !== null, id: best ? best.id : null };
  });
  return { guesses, truth: md.truth.map(({ id, az, el, dist }) => ({ id, az, el, dist })) };
}

/** Screen angle on the ring for a direction az (+ left, 0 ahead) seen by a camera turned cameraYawDeg (same sign: + = turned left).
 *  0 = top of the ring (straight ahead of the camera), clockwise positive (right of the view), wrapped to (-180, 180]. */
export function ringAngle(az, cameraYawDeg = 0) {
  let a = -(az - cameraYawDeg);
  a = ((a % 360) + 360) % 360;      // [0, 360)
  if (a > 180) a -= 360;            // (-180, 180]
  return a === -0 ? 0 : a;
}

/** Dots for the seat-view ring: { guesses:[{angleDeg, weight, hit}], truth:[{angleDeg, id}] } (azimuth only, elevation is ignored). */
export function ringDots(clip, scene, t, ear, cameraYawDeg = 0) {
  // The seat camera cannot show the walking listener's sound: while the pose is off the seat, the ring shows nothing.
  const pose = listenerAt(clip, t);
  if (pose && [pose.x, pose.z, pose.heading_deg].some((v) => Math.abs(v) > 1e-6)) return { guesses: [], truth: [] };
  const md = marksAt(clip, scene, t, ear);
  return {
    guesses: md.guesses.map((g) => ({ angleDeg: ringAngle(g.az, cameraYawDeg), weight: g.weight, hit: g.hit })),
    truth: md.truth.map((s) => ({ angleDeg: ringAngle(s.az, cameraYawDeg), id: s.id })),
  };
}

/** The listener's pose at clip time t: { x, z, heading_deg } (marks frame, + heading = turned left), or null when the clip carries no `listener`. */
export function listenerAt(clip, t) {
  const fr = clip && clip.listener;
  if (!fr || !fr.length) return null;
  const [x, z, heading_deg] = fr[Math.max(0, Math.min(fr.length - 1, Math.floor(t * clip.fps)))];
  return { x, z, heading_deg };
}

/**
 * World position in metres of a direction (az + left, el up) at distance dist. Seat at origin, ear height EAR_Y, facing -Z.
 * pose null: exactly that. pose { x, z, heading_deg }: the direction is relative to the listener's head, so the offset is turned
 * by heading_deg about Y (+ = left, counter-clockwise from above) and moved to (pose.x, pose.z).
 */
export function markPosition(az, el, dist = MARK_DEFAULT_DIST, pose = null) {
  const { x, z } = azToXZ(az, dist * Math.cos(el * D2R));
  const y = EAR_Y + dist * Math.sin(el * D2R);
  if (!pose) return { x, y, z };
  const h = pose.heading_deg * D2R, c = Math.cos(h), s = Math.sin(h);
  return { x: pose.x + x * c + z * s, y, z: pose.z - x * s + z * c };
}
