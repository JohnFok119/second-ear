// Checks the moving-listener ground: web/scenes/walk_path.json (scripts/export_path.mjs) and markPosition / listenerAt (cafe/marks-data.js).
// Run: node scripts/check_listener.mjs   (run export_path.mjs first)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CLIP } from '../web/cafe/clip.js';
import { BEATS } from '../web/cafe/story.js';
import { poseAt, BEAT_TIME } from '../web/cafe/path.js';
import { markerData } from '../web/cafe/markers.js';
import { marksAt, markPosition, listenerAt } from '../web/cafe/marks-data.js';
import { buildWalkPath } from './export_path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => JSON.parse(readFileSync(path.join(root, f), 'utf8'));
const clip = rd(`web/clips/${CLIP}.json`);
const scene = rd('web/scenes/coffee_shop_v6_words.json');
const wp = rd('web/scenes/walk_path.json');
let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const SEAT = ['sit-two', 'switch', 'sit-mine', 'sit-again'];
const WALK = ['enter', 'coffee', 'leave'];

report(JSON.stringify(wp) === JSON.stringify(buildWalkPath()), 'walk_path.json is what export_path.mjs writes now (not stale)');

// (a) seat beats: pose (0, 0, 0)
{
  let worst = 0, n = 0;
  for (const id of SEAT) {
    const [a, b] = wp.beats[id];
    for (let f = a; f <= b; f++, n++) worst = Math.max(worst, ...wp.frames[f].map(Math.abs));
  }
  report(worst < 1e-6, `(a) ${n} seat-beat frames are the pose (0, 0, 0), worst ${worst}`);
}

// (b) the clip with the walk_path listener: seat-beat marks sit where they sit with no listener
{
  const withL = { ...clip, listener: wp.frames };
  let worst = 0, n = 0;
  for (let k = 0; k < 20; k++) {
    const id = SEAT[k % SEAT.length], [a, b] = wp.beats[id];
    const t = (a + ((k * 7) % (b - a + 1)) + 0.5) / wp.fps;
    const pose = listenerAt(withL, t);
    if (!pose) { worst = Infinity; continue; }
    for (const ear of ['two', 'mine']) {
      const m = marksAt(clip, scene, t, ear);
      for (const g of [...m.guesses, ...m.truth]) {
        const d = g.dist ?? 2.0;
        const p0 = markPosition(g.az, g.el, d), p1 = markPosition(g.az, g.el, d, pose);
        worst = Math.max(worst, Math.hypot(p0.x - p1.x, p0.y - p1.y, p0.z - p1.z)); n++;
      }
    }
  }
  report(worst < 1e-6 && n > 0, `(b) ${n} marks at 20 seat-beat times: same place with and without the listener, worst ${worst}`);
  report(listenerAt({ ...clip, listener: undefined }, 5) === null, '(b) listenerAt is null for a clip with no listener');
}

// (c) turned +90 (facing -X): a guess at az 0 lands at -X of the listener
{
  const p = markPosition(0, 0, 2, { x: 0, z: 0, heading_deg: 90 });
  report(Math.abs(p.x + 2) < 1e-9 && Math.abs(p.z) < 1e-9, `(c) heading +90, az 0, 2 m -> (${p.x.toFixed(3)}, ${p.z.toFixed(3)}), expected (-2, 0)`);
  const q = markPosition(90, 0, 2, { x: 0, z: 0, heading_deg: 90 });
  report(Math.abs(q.x) < 1e-9 && Math.abs(q.z - 2) < 1e-9, `(c) heading +90, az 90 (its left) -> (${q.x.toFixed(3)}, ${q.z.toFixed(3)}), expected (0, 2): behind the old seat frame`);
}

// (d) pose (1, 2, 0): a mark moves by exactly (1, 2)
{
  const a = markPosition(37, 10, 1.7), b = markPosition(37, 10, 1.7, { x: 1, z: 2, heading_deg: 0 });
  report(Math.abs(b.x - a.x - 1) < 1e-9 && Math.abs(b.z - a.z - 2) < 1e-9 && b.y === a.y, `(d) pose (1, 2, 0) moves a mark by (${(b.x - a.x).toFixed(6)}, ${(b.z - a.z).toFixed(6)})`);
}

// (e) walking beats: the frames match poseAt, 10 sampled frames
{
  let worst = 0, n = 0;
  const frames = [];
  for (const id of WALK) { const [a, b] = wp.beats[id]; for (let f = a; f <= b; f++) frames.push([id, f]); }
  for (let k = 0; k < 10; k++) {
    const [id, f] = frames[Math.floor(((k + 0.5) / 10) * frames.length)];
    const bt = BEATS.find((x) => x.id === id);
    const { pos, look } = poseAt(id, (f / wp.fps - bt.clipStart) / BEAT_TIME[id]);
    const h = (Math.atan2(-(look.x - pos.x), -(look.z - pos.z)) * 180) / Math.PI;
    const [x, z, hd] = wp.frames[f];
    const dh = Math.abs(((hd - h + 540) % 360) - 180);
    worst = Math.max(worst, Math.abs(x - pos.x), Math.abs(z - pos.z), dh * Math.PI / 180); n++;
  }
  report(worst < 1e-3, `(e) ${n} walking frames match poseAt (position m, heading rad), worst ${worst.toExponential(2)}`);
}

// (f) frame count: the clip's frames (the clip has 740 = ceil(74 s * 10) frames; both agree, and the clip's own count is what frameAt clamps to)
{
  const nClip = clip.truth_frames.length, nCeil = Math.ceil(clip.duration_s * wp.fps);
  report(wp.fps === clip.fps && wp.frames.length === nClip && nClip === nCeil, `(f) ${wp.frames.length} frames = clip frames ${nClip} = ceil(${clip.duration_s} s * ${wp.fps}) ${nCeil}`);
  const covered = Object.values(wp.beats).sort((p, q) => p[0] - q[0]);
  report(covered.every((r, i) => r[0] === (i ? covered[i - 1][1] + 1 : 0)) && covered[covered.length - 1][1] === nClip - 1, '(f) the beat ranges tile the frames with no gap');
}

// (g) walking beats of the shipped clip: a truth ring (relative truth, pose) lands on the seat-frame world point of that truth
{
  if (!clip.listener) { report(false, '(g) the shipped clip carries no listener'); }
  else {
    const frames = [];
    for (const id of WALK) { const [a, b] = wp.beats[id]; for (let f = a; f <= b; f++) frames.push(f); }
    let worst = 0, n = 0, moved = 0;
    for (let k = 0; k < 10; k++) {
      const f = frames[Math.floor(((k + 0.5) / 10) * frames.length)];
      const t = (f + 0.5) / clip.fps, pose = listenerAt(clip, t);
      const seatTruth = markerData(clip, scene, t).truth, rel = marksAt(clip, scene, t, 'two').truth;
      if (seatTruth.length !== rel.length) { worst = Infinity; continue; }
      seatTruth.forEach((s, i) => {
        const p0 = markPosition(s.az, s.el, s.dist, null), p1 = markPosition(rel[i].az, rel[i].el, rel[i].dist, pose);
        worst = Math.max(worst, Math.hypot(p0.x - p1.x, p0.y - p1.y, p0.z - p1.z)); n++;
        if (Math.abs(rel[i].az - s.az) > 1) moved++;
      });
    }
    report(worst < 1e-6 && n > 0, `(g) ${n} truth rings at 10 walking frames land on the seat-frame world point, worst ${worst.toExponential(2)} (${moved} of them turned by more than 1 deg)`);
  }
}

console.log(fails ? 'FAIL' : 'PASS');
process.exit(fails ? 1 : 0);
