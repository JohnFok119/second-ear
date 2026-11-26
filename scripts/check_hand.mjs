// Checks that the first-person hand (web/cafe/hand.js handPose) wraps the phone and the cup from OUTSIDE: over two full thumb
// cycles, no finger, thumb, wrist or arm capsule and no palm ellipsoid reaches into the phone box, and in the cup pose none reaches
// into the cup (cone body, lid, lid cap). Pure maths on the same constants hand.js builds its meshes from.
// Run: node scripts/check_hand.mjs   Prints PASS / FAIL lines, exit 1 on FAIL.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = await import(pathToFileURL(path.join(root, 'web/cafe/hand.js')).href);
let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const TOL = 0.0002; // 0.2 mm of touching is fine

// signed distance from a point to the phone box (negative inside)
const B = H.PHONE_BOX;
const sdBox = ([x, y, z]) => {
  const q = [Math.abs(x) - B.hx, Math.abs(y) - B.hy, Math.abs(z) - B.hz];
  const out = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0));
  return out + Math.min(Math.max(q[0], q[1], q[2]), 0);
};
// signed distance (approximate, exact on the axis planes) to the cup: cone body, lid, lid cap, each a solid of revolution about y
const C = H.CUP;
const pieces = [
  { y0: -C.h / 2, y1: C.h / 2, r: (y) => C.r0 + (C.r1 - C.r0) * (y + C.h / 2) / C.h },
  { y0: C.lidY0, y1: C.lidY1, r: () => C.lidR },
  { y0: 0.074, y1: 0.086, r: (y) => 0.04 - 0.01 * (y - 0.074) / 0.012 },
];
const sdCup = ([x, y, z]) => {
  const rho = Math.hypot(x, z);
  let best = Infinity;
  for (const p of pieces) {
    const yc = Math.min(p.y1, Math.max(p.y0, y));
    const dr = rho - p.r(yc), dy = Math.max(p.y0 - y, y - p.y1, 0);
    const d = (dr > 0 || dy > 0) ? Math.hypot(Math.max(dr, 0), dy) : Math.max(dr, -Math.min(y - p.y0, p.y1 - y));
    best = Math.min(best, d);
  }
  return best;
};

// worst (smallest) clearance of a pose against a solid: capsules by their spine (clearance minus radius), ellipsoids by surface points
function worst(pose, sd) {
  let w = { m: Infinity, who: '' };
  for (const c of pose.caps) {
    const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);
    const n = Math.max(2, Math.ceil(len / 0.0005));
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = [0, 1, 2].map((k) => c.a[k] + (c.b[k] - c.a[k]) * t);
      const m = sd(p) - c.r;
      if (m < w.m) w = { m, who: c.name };
    }
  }
  for (const e of pose.ells) {
    for (let i = 0; i <= 40; i++) for (let j = 0; j < 80; j++) {
      const th = (Math.PI * i) / 40, ph = (2 * Math.PI * j) / 80;
      const p = [e.c[0] + e.half[0] * Math.sin(th) * Math.cos(ph), e.c[1] + e.half[1] * Math.cos(th), e.c[2] + e.half[2] * Math.sin(th) * Math.sin(ph)];
      const m = sd(p);
      if (m < w.m) w = { m, who: e.name };
    }
  }
  return w;
}

// phone: two full thumb cycles, every 20 ms
let wp = { m: Infinity, who: '', t: 0 };
for (let t = 0; t <= 4.8; t += 0.02) {
  const w = worst(H.handPose('phone', t), sdBox);
  if (w.m < wp.m) wp = { ...w, t };
}
report(wp.m >= -TOL, `phone: nothing of the hand inside the phone box over the thumb loop (worst margin ${(wp.m * 1000).toFixed(2)} mm, ${wp.who} at t=${wp.t.toFixed(2)})`);
const ph0 = H.handPose('phone', 0.35);
report(ph0.caps.length >= 10 && ph0.caps.some((c) => c.name.startsWith('thumb')), 'phone pose has fingers and a thumb');
// the thumb really moves (a flick up the screen)
const ty = (t) => H.handPose('phone', t).caps.find((c) => c.name === 'thumb tip').b[1];
report(ty(0.5) - ty(1.3) > 0.03, `the thumb flicks up the screen (tip y ${ty(0.5).toFixed(3)} at flick end, ${ty(1.3).toFixed(3)} later at rest)`);

const cupPose = H.handPose('cup', 0);
const wc = worst(cupPose, sdCup);
report(wc.m >= -TOL, `cup: nothing of the hand inside the cup (worst margin ${(wc.m * 1000).toFixed(2)} mm, ${wc.who})`);
report(cupPose.caps.filter((c) => c.name.startsWith('finger')).length === 16 && cupPose.caps.some((c) => c.name === 'thumb'), 'cup pose has four fingers wrapped round the front and a thumb');

console.log(fails ? 'FAIL' : 'PASS');
process.exit(fails ? 1 : 0);
