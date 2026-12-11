// Checks the sound-marks data (web/cafe/marks-data.js) against the café clip (web/cafe/clip.js). Prints PASS or FAIL lines.
// Run: node scripts/check_marks.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { CLIP, SCENE } from '../web/cafe/clip.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, `web/clips/${CLIP}.json`), 'utf8'));
const scene = JSON.parse(readFileSync(path.join(root, `web/scenes/${SCENE}.json`), 'utf8'));
const M = await import(pathToFileURL(path.join(root, 'web/cafe/marks-data.js')).href);
const K = await import(pathToFileURL(path.join(root, 'web/cafe/markers.js')).href);
const G = await import(pathToFileURL(path.join(root, 'web/cafe/geo.js')).href);

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const EARS = ['two', 'mine'], MODEL = { two: 'binaural', mine: 'right' };
const hitDeg = clip.hit_deg ?? K.HIT_DEG;
const steps = Math.round(clip.duration_s * 10);

// 1. finite numbers, weights in 0..1, never more guesses than the raw max in the window
let bad = 0, tooMany = 0, calls = 0;
for (const ear of EARS) {
  const frames = clip.models[MODEL[ear]].frames;
  for (let i = 0; i < steps; i++) {
    const t = i / 10, r = M.marksAt(clip, scene, t, ear);
    calls++;
    const nums = [...r.guesses.flatMap((g) => [g.az, g.el, g.weight]), ...r.truth.flatMap((s) => [s.az, s.el, s.dist])];
    if (!nums.every(Number.isFinite) || r.guesses.some((g) => g.weight < 0 || g.weight > 1)) bad++;
    const f = K.frameAt(clip, t), n = Math.round(0.3 * clip.fps);
    let rawMax = 0;
    for (let k = Math.max(0, f - n + 1); k <= f; k++) rawMax = Math.max(rawMax, (frames[k] || []).length);
    if (r.guesses.length > rawMax) tooMany++;
  }
}
report(bad === 0, `marksAt finite numbers and weights in 0..1 (${calls} calls, ${bad} bad)`);
report(tooMany === 0, `steadied guesses never exceed the raw max in the window (${tooMany} violations)`);

// 2. hit rates: share of truth entries (per frame) found by some guess
const rate = (ear, steady) => {
  let hit = 0, tot = 0;
  for (let i = 0; i < steps; i++) {
    const truth = clip.truth_frames[i];
    const gs = steady ? M.marksAt(clip, scene, i / 10, ear).guesses : (clip.models[MODEL[ear]].frames[i] || []).map(([az, el]) => ({ az, el }));
    for (const [az, el] of truth) { tot++; if (gs.some((g) => K.angleDeg(g, { az, el }) <= hitDeg)) hit++; }
  }
  return tot ? hit / tot : 0;
};
const r = { rawTwo: rate('two', false), rawMine: rate('mine', false), stTwo: rate('two', true), stMine: rate('mine', true) };
const pct = (x) => (100 * x).toFixed(1) + '%';
console.log(`INFO raw hit rate: two ears ${pct(r.rawTwo)}, my ear ${pct(r.rawMine)}`);
console.log(`INFO steadied hit rate: two ears ${pct(r.stTwo)}, my ear ${pct(r.stMine)}`);
report(r.stTwo > r.stMine, `steadied two-ear hit rate beats my-ear (${pct(r.stTwo)} > ${pct(r.stMine)})`);

// 3. the left talker: two-ear marks hit it in more frames than my-ear marks
const count = (ear) => {
  let n = 0, active = 0;
  for (let i = 0; i < steps; i++) {
    const m = M.marksAt(clip, scene, i / 10, ear);
    if (!m.truth.some((s) => s.id === 'talk_left')) continue;
    active++;
    if (m.guesses.some((g) => g.hit && g.id === 'talk_left')) n++;
  }
  return { n, active };
};
const L2 = count('two'), L1 = count('mine');
report(L2.active > 0 && L2.n > L1.n, `talk_left hit in ${L2.n}/${L2.active} frames by two ears vs ${L1.n}/${L1.active} by my ear`);

// 4. markPosition
const p = M.markPosition(0, 0, 1.5);
report(Math.hypot(p.x, p.y - G.EAR_Y, p.z + 1.5) < 1e-9, `markPosition(0,0,1.5) = (${p.x}, ${p.y}, ${p.z}) = (0, EAR_Y, -1.5)`);
const q = M.markPosition(90, 0, 1.5);
report(Math.abs(q.x + 1.5) < 1e-9 && Math.abs(q.z) < 1e-9 && Math.abs(q.y - G.EAR_Y) < 1e-9, `markPosition(90,0,1.5) goes to -X (${q.x.toFixed(3)}, ${q.y}, ${q.z.toFixed(3)})`);
report(M.MARK_DEFAULT_DIST === 2.0, 'MARK_DEFAULT_DIST is 2.0');

process.exit(fails ? 1 : 0);
