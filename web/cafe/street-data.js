// Street clip maths, pure (no DOM, no three): the street picture follows the street sound's clock.
// Everything reads web/clips/street.json: intro_s + loop [start, end], listener[] (x, z, heading_deg per frame),
// sources[].world ([[t, x, z], ...] every 0.1 s over the active span). World frame as outdoor.js: -Z forward, +X right.

/** Buffer position (seconds) after `s` seconds of playing from 0: the first pass runs to loopEnd, then [loopStart, loopEnd) repeats.
 *  Same mapping as audio.js time() with a loop window. */
export function streetClockFromWall(s, loop = [10, 30]) {
  const [a, b] = loop;
  const v = Math.max(0, s);
  return v < b ? v : a + ((v - a) % (b - a));
}

function lerp(a, b, f) { return a + (b - a) * f; }

// the row pair around ts in rows [[t, ...], ...] (sorted by t), and the fraction between them
function between(rows, ts) {
  if (rows.length === 1 || ts <= rows[0][0]) return [rows[0], rows[0], 0];
  const last = rows.length - 1;
  if (ts >= rows[last][0]) return [rows[last], rows[last], 0];
  let lo = 0, hi = last;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rows[m][0] <= ts) lo = m; else hi = m; }
  return [rows[lo], rows[hi], (ts - rows[lo][0]) / (rows[hi][0] - rows[lo][0])];
}

/** A car's pose at street time ts: { x, z, yaw, visible }. Linear between the 0.1 s rows; visible only inside [t0, t1].
 *  yaw = atan2(dx, dz) of the travel direction (outdoor.js: local +Z -> (sin yaw, cos yaw); west = -PI/2, east = +PI/2). */
export function carPoseAt(source, ts) {
  const w = source.world;
  const [r0, r1, f] = between(w, ts);
  const x = lerp(r0[1], r1[1], f), z = lerp(r0[2], r1[2], f);
  const a = w[0], b = w[w.length - 1];
  const dx = b[1] - a[1], dz = b[2] - a[2]; // a car drives straight: one heading for the whole span
  const yaw = Math.atan2(dx, dz);
  return { x, z, yaw, visible: ts >= source.t0 && ts <= source.t1 };
}

/** The listener at street time ts (frames at street.fps, linear between): { x, z, heading_deg } (heading turned left from -Z). */
export function listenerAt(street, ts) {
  const fps = street.fps;
  const L = street.listener;
  const f = Math.min(Math.max(ts * fps, 0), L.length - 1);
  const i = Math.floor(f), j = Math.min(L.length - 1, i + 1), u = f - i;
  return { x: lerp(L[i][0], L[j][0], u), z: lerp(L[i][1], L[j][1], u), heading_deg: lerp(L[i][2], L[j][2], u) };
}

/** Azimuth (degrees, + left, -180..180) of the world point (x, z) as heard from the listener pose: geo.js xzToAz of the
 *  offset, minus the heading. */
export function dirFromListener(pose, x, z) {
  const dx = x - pose.x, dz = z - pose.z;
  const world = (Math.atan2(-dx, -dz) * 180) / Math.PI;
  return ((world - pose.heading_deg + 540) % 360 + 360) % 360 - 180;
}
