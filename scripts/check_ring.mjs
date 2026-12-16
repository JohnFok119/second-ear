// Checks the seat-view ring data (ringDots / ringAngle in web/cafe/marks-data.js) against the café clip. Prints PASS or FAIL lines.
// Run: node scripts/check_ring.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, 'web/clips/cafe_v6_words.json'), 'utf8'));
const scene = JSON.parse(readFileSync(path.join(root, 'web/scenes/coffee_shop_v6_words.json'), 'utf8'));
const M = await import(pathToFileURL(path.join(root, 'web/cafe/marks-data.js')).href);

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const wrap = (a) => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };

report(M.ringAngle(0, 0) === 0, 'az 0, yaw 0 -> angle 0 (top of the ring)');
report(M.ringAngle(90, 0) === -90, 'az 90 (left) -> -90 (left on the ring)');
report(M.ringAngle(-90, 0) === 90, 'az -90 (right) -> 90 (right on the ring)');
report(M.ringAngle(90, 90) === 0, 'yaw 90 (turned left) and az 90 -> 0');
report(M.ringAngle(180, 0) === 180 && M.ringAngle(-180, 0) === 180, 'wrap: az 180 and az -180 -> 180');
report(M.ringAngle(170, -20) === 170 && M.ringAngle(-170, 20) === -170, 'wrap: az 170 yaw -20 -> 170 (-190); az -170 yaw 20 -> -170 (190)');
{
  const a = M.ringAngle(179, -10); // -(179 + 10) = -189 -> 171
  report(Math.abs(a - 171) < 1e-9, `wrap: az 179, yaw -10 -> 171 (got ${a})`);
}

// real clip: 5 sampled times, both ears, several yaws
const times = [3, 15, 28, 41, 60];
for (const ear of ['two', 'mine']) {
  for (const yaw of [0, 55, -130]) {
    let n = 0, bad = 0, truthBad = 0;
    for (const t of times) {
      const md = M.marksAt(clip, scene, t, ear), rd = M.ringDots(clip, scene, t, ear, yaw);
      if (rd.guesses.length !== md.guesses.length || rd.truth.length !== md.truth.length) { bad++; continue; }
      md.guesses.forEach((g, i) => {
        n++;
        const want = wrap(-(g.az - yaw));
        const d = Math.abs(rd.guesses[i].angleDeg - want);
        if (Math.min(d, 360 - d) > 1e-9 || rd.guesses[i].weight !== g.weight || rd.guesses[i].hit !== g.hit) bad++;
      });
      md.truth.forEach((s, i) => {
        const d = Math.abs(rd.truth[i].angleDeg - wrap(-(s.az - yaw)));
        if (rd.truth[i].id !== s.id || Math.min(d, 360 - d) > 1e-9) truthBad++;
      });
    }
    report(bad === 0 && truthBad === 0, `${ear}, yaw ${yaw}: ${n} guess angles = -(az - yaw) wrapped, truth only from marksAt (${bad} bad, ${truthBad} truth bad)`);
  }
}
const rd = M.ringDots(clip, scene, 15, 'two', 0);
report(rd.guesses.every((g) => g.angleDeg > -180 && g.angleDeg <= 180) && rd.truth.every((s) => s.angleDeg > -180 && s.angleDeg <= 180), 'all angles in (-180, 180]');

console.log(fails ? `FAIL: ${fails} check(s) failed` : 'ALL PASS');
process.exit(fails ? 1 : 0);
