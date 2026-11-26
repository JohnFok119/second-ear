// The camera path of the story walk: named waypoints and poseAt(beatId, u) (tasks/story-walk/ARCHITECTURE.md, "Camera").
// No three.js, no DOM, so node can check it (scripts/check_path.mjs). Same world frame as layout.js: metres,
// the seat and the listener at the origin facing -Z, +X to the right, the café floor x -3.6..5.4, z -3.2..4.6,
// the door gap in the front wall (z = -3.2) at x = DOOR_X.
//
// A walking beat is one or more legs. A leg is a centripetal Catmull-Rom curve through waypoints (it passes exactly
// through each one) walked at a speed profile (eased at the start and end, or carried on into the next beat), with a
// small head bob while it moves. The look point is a point a few metres ahead on the curve, blended to an explicit
// look point where a waypoint names one.
import { EAR_Y } from './geo.js';
import { BEATS } from './story.js';

export const EYE_WALK = 1.62;        // standing eye height, metres
export const EYE_SEAT = EAR_Y;       // seated ear height: the very number firstperson.js uses (imported, so they cannot drift)
export const SEAT_PITCH_DEG = -6;    // firstperson.js default pitch (`opts.pitch ?? -6`; scripts/check_path.mjs reads it back)
const BOB = 0.02;                    // head bob amplitude while moving, metres
const STEP = 0.75;                   // metres per bob cycle
const LOOK_AHEAD = 2.6;              // metres ahead on the curve
const DEG = Math.PI / 180;

// The point the seated camera looks at 5 m ahead (yaw 0, firstperson default pitch): the pose every seat beat starts from.
const lookDown = (p) => ({ x: p.x, y: p.y + 5 * Math.sin(SEAT_PITCH_DEG * DEG) / Math.cos(SEAT_PITCH_DEG * DEG), z: p.z - 5 });

export const WAYPOINTS = {
  streetSpawn: { x: 7.6, z: -4.75 },      // street A, near sidewalk, east of the café (about 11 m of walking from the door)
  streetSpawnExit: { x: -4.85, z: 4.5 },  // street B, near sidewalk: "Walk in again" arrives from here
  doorOutside: { x: -2.4, z: -5.15 },     // outside, about 2 m back from the door, near the kerb side of the sidewalk; the wait beat stands here
  doorInside: { x: -2.75, z: -2.65 },      // just inside the door, left of the coat rack
  seat: { x: 0, y: EYE_SEAT, z: 0 },
  counter: { x: 3.25, z: 3.0 },           // in front of the counter, between the stools, facing +Z
  exitStreet: { x: -4.85, z: -3.6 },      // the near sidewalk of street B (along the café's left wall), walking +Z
};
export const SEAT_POSE = { pos: { x: 0, y: EYE_SEAT, z: 0 }, look: lookDown({ x: 0, y: EYE_SEAT, z: 0 }) };

// seconds per beat; wait has no length (it is a pose), end gets a nominal 30 s
export const BEAT_TIME = Object.fromEntries(BEATS.map((b) => [b.id, b.len ?? (b.id === 'end' ? 30 : 1)]));
export const WALK_BEATS = ['street', 'wait', 'enter', 'coffee', 'leave', 'end'];

// ---------- the curve ----------
const smooth = (p) => { p = Math.min(1, Math.max(0, p)); return p * p * (3 - 2 * p); };
const lerp = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) });

function crSegment(p0, p1, p2, p3, n) { // centripetal Catmull-Rom (Barry-Goldman), n steps from p1 to p2
  const d = (a, b) => Math.max(1e-4, Math.hypot(a.x - b.x, a.z - b.z) ** 0.5);
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const mix = (a, b, ta, tb, t) => { const k = (t - ta) / (tb - ta); return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k) }; };
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = lerp(t1, t2, k / n);
    const a1 = mix(p0, p1, t0, t1, t), a2 = mix(p1, p2, t1, t2, t), a3 = mix(p2, p3, t2, t3, t);
    const b1 = mix(a1, a2, t0, t2, t), b2 = mix(a2, a3, t1, t3, t);
    out.push(mix(b1, b2, t1, t2, t));
  }
  return out;
}

const N = 24; // samples per waypoint gap
// pts: [{ x, z, y?, look?: {x,y,z} }]. Returns an object with at(arc) -> { x, z, kf } and the arc length of each waypoint.
function compile(pts) {
  const n = pts.length;
  const reflect = (a, b) => ({ x: 2 * a.x - b.x, z: 2 * a.z - b.z });
  const samples = [];
  const knotArc = [0];
  let arc = 0;
  for (let i = 0; i < n - 1; i++) {
    const p0 = i === 0 ? reflect(pts[0], pts[1]) : pts[i - 1];
    const p3 = i + 2 >= n ? reflect(pts[n - 1], pts[n - 2]) : pts[i + 2];
    const seg = crSegment(p0, pts[i], pts[i + 1], p3, N);
    for (let k = 0; k <= N; k++) {
      if (i > 0 && k === 0) continue;
      const q = seg[k];
      if (samples.length) arc += Math.hypot(q.x - samples[samples.length - 1].x, q.z - samples[samples.length - 1].z);
      samples.push({ x: q.x, z: q.z, arc, kf: i + k / N });
    }
    knotArc.push(arc);
  }
  const total = arc;
  const at = (s) => {
    s = Math.min(total, Math.max(0, s));
    let lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m].arc <= s) lo = m; else hi = m; }
    const a = samples[lo], b = samples[hi];
    const k = b.arc > a.arc ? (s - a.arc) / (b.arc - a.arc) : 0;
    return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), kf: lerp(a.kf, b.kf, k) };
  };
  const tail = (() => { // unit direction at the end, to look past the last waypoint
    const a = at(total - 0.05), b = at(total);
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  })();
  return { pts, total, knotArc, at, tail };
}

const eyeY = (r, kf) => {
  const i = Math.min(r.pts.length - 2, Math.floor(kf));
  return lerp(r.pts[i].y ?? EYE_WALK, r.pts[i + 1].y ?? EYE_WALK, smooth(kf - i));
};

// camera pose on a compiled route at arc length s
function routePose(r, s, la = LOOK_AHEAD) {
  const p = r.at(s);
  const y = eyeY(r, p.kf);
  const auto = () => {
    const sa = s + la;
    const q = sa <= r.total ? r.at(sa) : { x: r.at(r.total).x + r.tail.x * (sa - r.total), z: r.at(r.total).z + r.tail.z * (sa - r.total) };
    return { x: q.x, y: y - 0.12, z: q.z };
  };
  const i = Math.min(r.pts.length - 2, Math.floor(p.kf));
  const f = smooth(p.kf - i);
  const A = auto();
  const L = r.pts[i].look || A, R = r.pts[i + 1].look || A;
  return { x: p.x, y, z: p.z, look: lerp3(L, R, f) };
}

// ---------- speed profiles ----------
// rel: [[tau, relativeSpeed], ...] over tau 0..1 (piecewise linear); returns position(tau) in 0..1 (the area under it, normalised).
function profile(rel) {
  const cum = [0];
  for (let i = 1; i < rel.length; i++) cum.push(cum[i - 1] + (rel[i][0] - rel[i - 1][0]) * (rel[i][1] + rel[i - 1][1]) / 2);
  const tot = cum[cum.length - 1];
  return (tau) => {
    tau = Math.min(1, Math.max(0, tau));
    let i = 0;
    while (i < rel.length - 2 && tau > rel[i + 1][0]) i++;
    const [t0, v0] = rel[i], [t1, v1] = rel[i + 1];
    const dt = tau - t0, w = t1 - t0;
    return (cum[i] + v0 * dt + (v1 - v0) * dt * dt / (2 * w)) / tot;
  };
}
const RAMP = (a = 0.15, b = 0.15) => [[0, 0], [a, 1], [1 - b, 1], [1, 0]];       // from rest, to rest
const CARRY = (a = 0.25) => [[0, 0], [a, 1], [1, 1]];                            // from rest, carried on into the next beat
const ABS = (keys) => ({ mps: keys });                                           // absolute metres/second keys over seconds

const look = (x, y, z) => ({ x, y, z });
const DOOR_LOOK = look(-3.4, 1.0, -3.5);   // where the wait beat looks: half toward the door, half along the street, down at the phone in hand
const FRIEND_LOOK = look(0, 1.05, -1.5);
const SEAT_LOOK = lookDown(SEAT_POSE.pos);
const COUNTER_LOOK = look(3.3, 1.12, 4.1);  // the barista, chest and cup (about 1.1 m away, so his head does not fill the view)

const P = (x, z, y, lk) => ({ x, z, ...(y === undefined ? {} : { y }), ...(lk ? { look: lk } : {}) });
const W = WAYPOINTS;
const GATE = { x: -2.8, z: -3.1 }; // the door gap, right-hand side, where the visitor crosses the wall line

const streetPts = (side) => side === 'exit'
  ? [P(W.streetSpawnExit.x, W.streetSpawnExit.z), P(-4.85, 1.0), P(-4.85, -2.6), P(-4.85, -4.3), P(-4.3, -4.95), P(-3.2, -5.0),
     P(W.doorOutside.x, W.doorOutside.z, EYE_WALK, DOOR_LOOK)]
  : [P(W.streetSpawn.x, W.streetSpawn.z), P(5.9, -4.7), P(4.2, -4.66), P(2.5, -4.66), P(0.8, -4.68), P(-0.6, -4.78), P(-1.5, -4.95),
     P(W.doorOutside.x, W.doorOutside.z, EYE_WALK, DOOR_LOOK)]; // clear of the terrace table and the awnings, a passer-by shares z -4.2

// the last stretch into the seat (enter): across the floor to the table's left, then down into the seat
const roomPts = () => [
  P(-0.95, -0.5, 1.45), P(0, 0, EYE_SEAT, SEAT_LOOK),
];

// the last stretch of `leave`, round the café's front-left corner; `end` carries on from its last two points
const EXIT_TAIL = [P(-3.2, -4.1), P(-4.2, -4.55), P(-4.85, -3.9)];

const SPECS = {
  street: (side) => ({ legs: [{ pts: streetPts(side), t0: 0, t1: BEAT_TIME.street, prof: RAMP(0.15, 0.2), la: 3.0 }] }),
  enter: () => ({
    legs: [{
      pts: [P(W.doorOutside.x, W.doorOutside.z, EYE_WALK, DOOR_LOOK), P(-2.55, -4.3), P(GATE.x, -3.5), P(GATE.x, GATE.z, undefined, FRIEND_LOOK), ...roomPts().map((p, i) => (i === 0 ? { ...p, look: FRIEND_LOOK } : p))],
      t0: 1.2, t1: 6.7, prof: [[0, 0], [0.1, 1], [0.9, 1], [1, 0]], // waits aside while walker 1 goes in (door open from clip t 1.0), then walks at 1.3 m/s at most
    }],
  }),
  coffee: () => ({
    legs: [
      {
        pts: [P(0, 0, EYE_SEAT, SEAT_LOOK), P(-0.4, 0.55, 1.45), P(-0.55, 1.25, EYE_WALK), P(0.3, 1.95), P(1.4, 2.2), P(2.35, 3.1), P(W.counter.x, W.counter.z, EYE_WALK, COUNTER_LOOK)],
        t0: 0, t1: 5.3, prof: [[0, 0], [0.25, 0.75], [0.45, 1], [0.85, 1], [1, 0]],
      },
      {
        pts: [P(W.counter.x, W.counter.z, EYE_WALK, COUNTER_LOOK), P(2.35, 3.1), P(1.4, 2.2), P(0.3, 1.95), P(-0.55, 1.25), P(-0.4, 0.55, 1.45), P(0, 0, EYE_SEAT, SEAT_LOOK)],
        t0: 7.0, t1: 12, prof: RAMP(0.2, 0.16),
      },
    ],
  }),
  leave: () => ({
    legs: [{
      pts: [P(0, 0, EYE_SEAT, SEAT_LOOK), P(-0.75, -0.25, 1.45), P(-1.0, -0.6, EYE_WALK), P(W.doorInside.x, W.doorInside.z), P(GATE.x, GATE.z),
        ...EXIT_TAIL],
      t0: 0, t1: BEAT_TIME.leave, prof: CARRY(0.3), la: 2.2,
    }],
  }),
  end: () => ({
    legs: [{
      pts: [...EXIT_TAIL.slice(-1), P(W.exitStreet.x, -2.0), P(W.exitStreet.x, 4), P(W.exitStreet.x, 16)],
      t0: 0, t1: BEAT_TIME.end, mps: [[0, 1.2], [4, 0.6], [30, 0.5]], la: 3.0,
    }],
  }),
};

const compiled = new Map();
function spec(id, side) {
  const key = `${id}:${side}`;
  if (!compiled.has(key)) {
    const s = SPECS[id](side);
    s.legs = s.legs.map((lg) => {
      const route = compile(lg.pts);
      return { ...lg, route, pos: lg.prof ? profile(lg.prof) : null };
    });
    compiled.set(key, s);
  }
  return compiled.get(key);
}

// arc length walked on a leg at beat time t (seconds)
function legArc(lg, t) {
  const { route } = lg;
  if (t <= lg.t0) return 0;
  const dur = lg.t1 - lg.t0;
  if (lg.mps) { // absolute speed keys: integrate
    const k = lg.mps, tt = Math.min(t - lg.t0, dur);
    let s = 0;
    for (let i = 1; i < k.length && k[i - 1][0] < tt; i++) {
      const [a, va] = k[i - 1], [b, vb] = k[i];
      const e = Math.min(tt, b), ve = lerp(va, vb, (e - a) / (b - a));
      s += (e - a) * (va + ve) / 2;
    }
    return Math.min(route.total, s);
  }
  return lg.pos((t - lg.t0) / dur) * route.total;
}

function poseOnSpec(sp, t, bobOn = true) {
  const legs = sp.legs;
  let lg = legs[0];
  for (const l of legs) { if (t >= l.t0) lg = l; }
  const s = legArc(lg, t);
  const r = routePose(lg.route, s, lg.la);
  let y = r.y;
  if (bobOn) {
    const dt = 0.03;
    const sp1 = legArc(lg, t + dt), sp0 = legArc(lg, t - dt);
    const v = Math.abs(sp1 - sp0) / (2 * dt);
    y += BOB * Math.sin(2 * Math.PI * s / STEP) * Math.min(1, v / 0.6);
  }
  return { pos: { x: r.x, y, z: r.z }, look: r.look };
}

const WAIT_POSE = (u = 0) => {
  const sway = Math.sin(u * 2 * Math.PI * 3);
  return {
    pos: { x: W.doorOutside.x, y: EYE_WALK + 0.004 * sway, z: W.doorOutside.z },
    look: { x: DOOR_LOOK.x + 0.03 * sway, y: DOOR_LOOK.y, z: DOOR_LOOK.z },
  };
};

/** Camera pose for beat `beatId` at u in 0..1 of the beat: { pos: {x,y,z}, look: {x,y,z} } (metres, world frame). */
export function poseAt(beatId, u, opts = {}) {
  const side = opts.side === 'exit' ? 'exit' : 'arrive';
  u = Math.min(1, Math.max(0, u));
  if (beatId === 'wait') return WAIT_POSE(u);
  if (SPECS[beatId]) return poseOnSpec(spec(beatId, side), u * BEAT_TIME[beatId]);
  return { pos: { ...SEAT_POSE.pos }, look: { ...SEAT_POSE.look } }; // sit-two, switch, sit-mine, sit-again
}

/** Length in metres of every leg of a walking beat (for the check's report). */
export function pathLength(beatId, side = 'arrive') {
  return SPECS[beatId] ? spec(beatId, side).legs.reduce((s, l) => s + l.route.total, 0) : 0;
}

/** How far the door should stand open (0..1) for a camera at x, z: it opens as the visitor comes within about 3 m and closes behind them. */
export function doorHoldAt(x, z) {
  const d = Math.hypot(x + 3.0, z + 3.2); // DOOR_X, ROOM.z0 (layout.js)
  return 1 - smooth((d - 1.5) / 1.5);
}
