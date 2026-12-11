// Checks the first-person hand (web/cafe/hand.js handPose): a ball on a sleeve arm (like the café people), no fingers, in the modes
// phone, cup and wave. The ball sits against the phone and against the cup from OUTSIDE: nothing of it or its arm reaches into the
// phone box or into the cup (cone body, lid, lid cap), and it is static. Pure maths on the same constants hand.js builds its meshes from.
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

const modes = ['phone', 'cup', 'wave'];
const mm = (v) => (v * 1000).toFixed(2);
const poses = Object.fromEntries(modes.map((m) => [m, H.handPose(m)]));
const ball = (m) => poses[m].ells[0];
const arm = (m) => poses[m].caps[0];

// 1. one ball named 'hand' (tone lit, radius HAND_R) and one arm named 'arm' (tone sleeve), in every mode, nothing else
for (const m of modes) {
  const P = poses[m];
  const ok = P.ells.length === 1 && P.ells[0].name === 'hand' && P.ells[0].tone === 'lit' && P.ells[0].half.every((v) => v === H.HAND_R)
    && P.caps.length === 1 && P.caps[0].name === 'arm' && P.caps[0].tone === 'sleeve';
  report(ok, `${m}: exactly one ball 'hand' (lit, half ${P.ells[0]?.half}) and one capsule 'arm' (sleeve)`);
}
report(H.HAND_R === 0.05, `HAND_R is ${H.HAND_R}`);

// 2. no finger, thumb, palm, wrist, nail or knuckle part in any mode
{
  const names = modes.flatMap((m) => [...poses[m].caps, ...poses[m].ells].map((p) => p.name));
  const bad = names.filter((n) => /finger|thumb|palm|wrist|nail|knuckle/.test(n));
  report(bad.length === 0, `no finger, thumb, palm, wrist, nail or knuckle part in any mode (parts: ${names.join(', ')})`);
}

// 3. static: no clock
for (const m of modes) report(JSON.stringify(H.handPose(m, 0)) === JSON.stringify(H.handPose(m, 1.3)), `${m}: the pose is static (the same at t=0 and t=1.3)`);

// 4. the arm ends at the ball and starts well below it
for (const m of modes) {
  const a = arm(m), c = ball(m).c;
  const d = Math.hypot(a.b[0] - c[0], a.b[1] - c[1], a.b[2] - c[2]), drop = c[1] - a.a[1];
  report(d < H.HAND_R && drop >= 0.3, `${m}: the arm ends at the ball (b to centre ${mm(d)} mm, under ${mm(H.HAND_R)} mm) and starts ${mm(drop)} mm below it (at least 300)`);
}

// 5. phone: nothing inside the box, the ball touches it
{
  const w = worst(poses.phone, sdBox), wb = worst({ caps: [], ells: poses.phone.ells }, sdBox);
  report(w.m >= -TOL, `phone: nothing of the hand or the arm inside the phone box (worst margin ${mm(w.m)} mm, ${w.who})`);
  report(wb.m <= 0.004, `phone: the ball touches the phone (its margin ${mm(wb.m)} mm, at most 4)`);
}

// 6. phone: the ball is behind the screen, past the right edge and under the bottom edge
{
  const c = ball('phone').c, right = c[0] + H.HAND_R - B.hx, under = -B.hy - (c[1] - H.HAND_R);
  report(c[2] + H.HAND_R < 0 && right >= 0.02 && under >= 0.02 && c[0] > 0 && c[1] < 0,
    `phone: the ball is behind the screen (front at z ${mm(c[2] + H.HAND_R)} mm), shows ${mm(right)} mm past the right edge and ${mm(under)} mm under the bottom edge (at least 20), centre right of and below the phone's centre`);
}

// 7. cup: nothing inside the cup, the ball touches it, its centre is right of the axis
{
  const w = worst(poses.cup, sdCup), wb = worst({ caps: [], ells: poses.cup.ells }, sdCup);
  report(w.m >= -TOL, `cup: nothing of the hand or the arm inside the cup (worst margin ${mm(w.m)} mm, ${w.who})`);
  report(wb.m <= 0.004, `cup: the ball touches the cup (its margin ${mm(wb.m)} mm, at most 4)`);
  report(ball('cup').c[0] > 0, `cup: the ball's centre is right of the cup's axis (x ${mm(ball('cup').c[0])} mm)`);
}

// 8. wave: the ball is above the arm's far end, centred on the pivot's x
report(ball('wave').c[1] > arm('wave').a[1] && Math.abs(ball('wave').c[0]) < 1e-9, `wave: the ball is above the arm's start (y ${ball('wave').c[1]} over ${arm('wave').a[1]}) and centred on the pivot (x ${ball('wave').c[0]})`);

// 9. the thread share and the renamed feed clock
report(H.THREAD_FROM === 0.4 && typeof H.feedPhase === 'function' && H.thumbPhase === undefined, `THREAD_FROM is ${H.THREAD_FROM}; feedPhase is ${typeof H.feedPhase}; thumbPhase is ${typeof H.thumbPhase}`);

console.log(fails ? 'FAIL' : 'PASS');
process.exit(fails ? 1 : 0);
