// Checks that the first-person hand (web/cafe/hand.js handPose) wraps the phone and the cup from OUTSIDE: over two full thumb
// cycles, no finger, thumb, wrist or arm capsule and no palm ellipsoid reaches into the phone box, and in the cup pose none reaches
// into the cup (cone body, lid, lid cap). Also the phone thumb's length: never past 55% of the screen height, bones of fixed length.
// Pure maths on the same constants hand.js builds its meshes from.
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

// handedness, phone (a RIGHT hand seen by its owner: fingertips round the LEFT edge, thumb from the RIGHT edge)
{
  const fingers = ph0.caps.filter((c) => c.name.startsWith('finger'));
  const tips = fingers.filter((c) => c.name.endsWith('tip'));
  report(tips.length === 4 && tips.every((c) => c.b[0] <= -B.hx), 'phone: all four fingertips lie beyond the phone left edge');
  report(fingers.every((c) => Math.max(c.a[0], c.b[0]) < B.hx), 'phone: no finger reaches the right edge (nothing but the thumb there)');
  report(tips[0].b[1] > tips[1].b[1] && tips[1].b[1] > tips[2].b[1] && tips[2].b[1] > tips[3].b[1], 'phone: index highest, little finger lowest');
  report(ph0.ells.every((e) => e.c[0] + e.half[0] <= B.hx), 'phone: the palm stays behind the phone (no heel past the right edge)');
  let thumbOver = true, rootOk = true, worstTip = '';
  for (let t = 0; t <= 4.8; t += 0.02) {
    const P = H.handPose('phone', t);
    const tip = P.caps.find((c) => c.name === 'thumb tip').b;
    if (!(Math.abs(tip[0]) < B.hx - 0.005 && Math.abs(tip[1]) < B.hy - 0.008 && tip[2] > B.hz)) { thumbOver = false; worstTip = `t=${t.toFixed(2)} tip ${tip.map((v) => v.toFixed(3))}`; }
    if (P.caps.find((c) => c.name === 'thumb root').a[0] < B.hx) rootOk = false;
  }
  report(thumbOver, `phone: the thumb tip stays over the screen for the whole flick cycle ${worstTip}`);
  report(rootOk, 'phone: the thumb base lies beyond the right edge');
  // story-walk C18: a short thumb. Its highest point (any thumb capsule end plus its radius) never passes 55% of the screen's
  // height, and its two bones over the screen keep their length through the flick (a stretching thumb is what made it look long).
  const S = H.PHONE_SCREEN, frac = (y) => (y + S.hy) / (2 * S.hy);
  const len = (c) => Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);
  let top = { f: -Infinity, t: 0 }, restTop = Infinity;
  const span = { base: [Infinity, -Infinity], tip: [Infinity, -Infinity] };
  for (let t = 0; t <= 4.8; t += 0.02) {
    const thumb = H.handPose('phone', t).caps.filter((c) => c.name.startsWith('thumb'));
    const f = frac(Math.max(...thumb.map((c) => Math.max(c.a[1], c.b[1]) + c.r)));
    if (f > top.f) top = { f, t };
    restTop = Math.min(restTop, f);
    for (const k of ['base', 'tip']) {
      const l = len(thumb.find((c) => c.name === `thumb ${k}`));
      span[k] = [Math.min(span[k][0], l), Math.max(span[k][1], l)];
    }
  }
  report(top.f <= 0.55, `phone: the thumb never passes 55% of the screen height (highest ${(top.f * 100).toFixed(1)}% at t=${top.t.toFixed(2)}, lowest ${(restTop * 100).toFixed(1)}%)`);
  report(top.f >= 0.45, `phone: the thumb still reaches mid screen at the top of the flick (${(top.f * 100).toFixed(1)}%)`);
  report(span.base[1] - span.base[0] < 0.0005 && span.tip[1] - span.tip[0] < 0.0015, `phone: the thumb bones keep their length through the flick (base ${(span.base[0] * 1000).toFixed(1)} to ${(span.base[1] * 1000).toFixed(1)} mm, tip ${(span.tip[0] * 1000).toFixed(1)} to ${(span.tip[1] * 1000).toFixed(1)} mm)`);
  const fingerR = Math.max(...ph0.caps.filter((c) => c.name.startsWith('finger')).map((c) => c.r));
  const thumbR = Math.max(...ph0.caps.filter((c) => c.name === 'thumb base' || c.name === 'thumb tip').map((c) => c.r));
  report(thumbR <= fingerR * 1.2, `phone: the thumb over the screen is at most 20% thicker than a finger (${(thumbR * 1000).toFixed(1)} mm vs ${(fingerR * 1000).toFixed(1)} mm)`);
  // story-walk C20: with the message thread open (calm = 1) the thumb rests: it never reaches the part of the screen the thread
  // covers (from THREAD_FROM of the screen's height up), it does not flick, and it still stays out of the phone box.
  let calmTop = -Infinity, calmWorst = { m: Infinity, who: '' };
  for (let t = 0; t <= 4.8; t += 0.02) {
    const P = H.handPose('phone', t, 1);
    calmTop = Math.max(calmTop, frac(Math.max(...P.caps.filter((c) => c.name.startsWith('thumb')).map((c) => Math.max(c.a[1], c.b[1]) + c.r))));
    const w = worst(P, sdBox);
    if (w.m < calmWorst.m) calmWorst = w;
  }
  report(H.THREAD_FROM === 0.4 && calmTop < H.THREAD_FROM - 0.02, `phone, thread open: the resting thumb stays under the thread (highest ${(calmTop * 100).toFixed(1)}% of the screen height, the thread starts at ${H.THREAD_FROM * 100}%)`);
  report(calmWorst.m >= -TOL, `phone, thread open: nothing of the hand inside the phone box (worst margin ${(calmWorst.m * 1000).toFixed(2)} mm, ${calmWorst.who})`);
  const same = JSON.stringify(H.handPose('phone', 0.35)) === JSON.stringify(H.handPose('phone', 0.35, 0));
  report(same, 'phone: calm 0 is the scrolling pose, unchanged');
}

const cupPose = H.handPose('cup', 0);
const wc = worst(cupPose, sdCup);
report(wc.m >= -TOL, `cup: nothing of the hand inside the cup (worst margin ${(wc.m * 1000).toFixed(2)} mm, ${wc.who})`);
report(cupPose.caps.filter((c) => c.name.startsWith('finger')).length >= 16 && cupPose.caps.some((c) => c.name.startsWith('thumb')), 'cup pose has four fingers wrapped round the cup and a thumb');
{
  const thumbTip = cupPose.caps.find((c) => c.name === 'thumb tip').b;
  report(thumbTip[2] > 0, `cup: the thumb tip is nearer the viewer than the cup axis (z ${thumbTip[2].toFixed(3)})`);
  report(thumbTip[0] < cupPose.caps.find((c) => c.name === 'thumb base').a[0], 'cup: the thumb points left');
  const lastOf = (i) => { const l = cupPose.caps.filter((c) => c.name.startsWith(`finger${i} `)); return l[l.length - 1].b; };
  const ftips = [0, 1, 2, 3].map(lastOf);
  report(ftips.every((p) => p[2] < 0 && p[0] < -C.r0), 'cup: all four fingertips are farther than the axis and left of it, past the cup left edge');
  const mids = [0, 1, 2, 3].map((i) => cupPose.caps.filter((c) => c.name.startsWith(`finger${i} `)).map((c) => c.a[2]));
  report(mids.every((zs) => zs.slice(1).every((z) => z < 0)), 'cup: the finger wraps run round the far side');
  const palm = cupPose.ells.find((e) => e.name === 'palm');
  report(palm.c[0] > 0, 'cup: the palm centre is right of the cup axis');
}

// wave: the BACK of a right hand, so the thumb is left of the palm centre, fingers up
{
  const wv = H.handPose('wave', 0), palm = wv.ells.find((e) => e.name === 'palm'), th = wv.caps.find((c) => c.name === 'thumb');
  const fng = wv.caps.filter((c) => c.name.startsWith('finger'));
  report(th.b[0] < palm.c[0] && th.a[0] < palm.c[0], 'wave: the thumb is left of the palm centre (back of the hand seen)');
  report(fng.length === 4 && fng.every((c) => c.b[1] > palm.c[1]) && fng[0].b[0] < fng[3].b[0], 'wave: four fingers point up, index on the left, little finger on the right');
  // only the back of a hand has nails and knuckles: they sit on the viewer's side (z +), a nail near every fingertip and the thumb tip
  const nails = wv.ells.filter((e) => e.name.startsWith('nail')), kn = wv.ells.filter((e) => e.name.startsWith('knuckle'));
  const nearTip = (n, c) => Math.hypot(n.c[0] - c.b[0], n.c[1] - c.b[1]) < c.r;
  report(nails.length === 5 && nails.every((n) => n.c[2] > 0 && n.tone === 'nail') && fng.every((c, i) => nearTip(nails[i], c)) && nearTip(nails[4], th),
    'wave: a nail on every fingertip and on the thumb, on the side the viewer sees (the back of the hand, not the palm)');
  report(kn.length === 4 && kn.every((k, i) => k.c[2] > 0 && Math.abs(k.c[0] - fng[i].a[0]) < 1e-9 && k.c[2] + k.half[2] > fng[i].r),
    'wave: a knuckle at every finger root, standing proud of the finger on the side the viewer sees');
}

console.log(fails ? 'FAIL' : 'PASS');
process.exit(fails ? 1 : 0);
