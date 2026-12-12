// Checks the ear-meter data (web/cafe/earmeter.js) and the C14 hearing helpers against the café clip (web/cafe/clip.js). Prints PASS or FAIL lines.
// Run: node scripts/check_earmeter.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { CLIP } from '../web/cafe/clip.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, `web/clips/${CLIP}.json`), 'utf8'));
const E = await import(pathToFileURL(path.join(root, 'web/cafe/earmeter.js')).href);
const H = await import(pathToFileURL(path.join(root, 'web/cafe/hearing-data.js')).href);

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const steps = Math.floor(clip.duration_s * 10);

// 1. my ear: left is always 0 and cut; two ears: not cut; every value in 0..1
let badMine = 0, badTwo = 0, badRange = 0;
for (let i = 0; i <= steps; i++) {
  const t = i / 10, m = E.earLevels(clip, t, 'mine'), w = E.earLevels(clip, t, 'two');
  if (m.left !== 0 || m.leftCut !== true) badMine++;
  if (w.leftCut !== false) badTwo++;
  for (const v of [m.left, m.right, w.left, w.right]) if (!(v >= 0 && v <= 1) || !Number.isFinite(v)) badRange++;
}
report(badMine === 0, `my ear: left is 0 and leftCut true at all ${steps + 1} steps (${badMine} bad)`);
report(badTwo === 0, `two ears: leftCut false (${badTwo} bad)`);
report(badRange === 0, `all levels in 0..1 on 0.1 s steps over ${clip.duration_s} s (${badRange} bad)`);

// 2. direction: one source at az +90 (left) and one at -90 (right)
const one = (az) => ({ sources: [{ id: 'x', az_deg: az, intervals: [[0, 1]] }] });
const L = E.earLevels(one(90), 0.5, 'two'), R = E.earLevels(one(-90), 0.5, 'two'), F = E.earLevels(one(0), 0.5, 'two');
report(L.left > L.right, `az +90: left ${L.left.toFixed(2)} > right ${L.right.toFixed(2)}`);
report(R.right > R.left, `az -90: right ${R.right.toFixed(2)} > left ${R.left.toFixed(2)}`);
report(Math.abs(F.left - F.right) < 1e-9, 'az 0: both ears equal');
report(E.earLevels(one(90), 0.5, 'mine').right < L.left, 'my ear, source on the left: the right ear hears it less than two ears\' left ear');

// 3. silence
const S = E.earLevels({ sources: [{ id: 'x', az_deg: 90, intervals: [[0, 1]] }] }, 5, 'two');
report(Math.abs(S.left) < 1e-9 && Math.abs(S.right) < 1e-9, 'silence is about 0');
const quiet = E.earLevels({ sources: [] }, 1, 'two');
report(quiet.left === 0 && quiet.right === 0, 'no sources is 0');

// 4. bar heights
let barBad = 0;
for (let i = 0; i <= steps; i++) for (const lv of [0, 0.3, 1]) for (const h of E.barHeights(lv, i / 10)) if (!(h >= 0 && h <= 1) || (lv === 0 && h !== 0)) barBad++;
report(barBad === 0, `bar heights in 0..1, zero for level 0 (${barBad} bad)`);

// 5. words you can't hear (hearing-data C14): two ears never scribbled; my ear loses words when wordsLost says so
let twoLossy = 0, mineLossy = 0, mismatch = 0, badLost = 0;
for (const id of Object.keys(clip.clarity.talkers)) {
  for (let i = 0; i <= steps; i++) {
    const t = i / 10;
    const a = H.bubbleView(clip, id, 'two', t), b = H.bubbleView(clip, id, 'mine', t);
    if (a.lost !== 0 || a.words.some((w) => w.scribble)) twoLossy++;
    if (b.lost > 0) mineLossy++;
    if (b.words.some((w) => w.scribble) && b.lost <= 0) mismatch++; // a scribbled word means some loss
    if (!(b.lost >= 0 && b.lost <= 1)) badLost++;
    if (H.bubbleText(clip, id, 'mine', t) !== H.bubbleWords(clip, id, 'mine', t).map((w) => w.text).join(' ')) mismatch++;
  }
}
report(twoLossy === 0, `two ears: bubbles stay crisp (${twoLossy} lossy)`);
report(mineLossy > 0, `my ear: some bubbles are lossy (${mineLossy} steps)`);
report(mismatch === 0 && badLost === 0, `scribbles imply loss, lost stays in 0..1 (${mismatch} + ${badLost} bad)`);
// the left talker's sentence heard in my ear (second talk_left interval in v5) must lose some words somewhere
const ivs = clip.sources.find((s) => s.id === 'talk_left')?.intervals || [];
let scribT = null, scribTxt = '';
for (const [a, b] of ivs) for (let tt = a; tt <= b && scribT === null; tt += 0.1) {
  const v = H.bubbleView(clip, 'talk_left', 'mine', tt);
  if (v.words.some((w) => w.scribble)) { scribT = tt; scribTxt = v.words.map((w) => (w.scribble ? '~' : '') + w.text).join(' '); }
}
report(scribT !== null, `talk_left in my ear has a scribbled word somewhere in its sentences (first at t=${scribT === null ? 'none' : scribT.toFixed(1)}: ${scribTxt})`);

// 6. switch hint line: always something for talk_left, speaking flag matches the clip
const hl0 = H.hintLine(clip, 'talk_left', 1.0), hl1 = H.hintLine(clip, 'talk_left', 15.0), hl2 = H.hintLine(clip, 'talk_left', 25.0);
report(hl0.words.length > 0 && !hl0.speaking, `hint line before the talker speaks: ${hl0.words.join(' ')}`);
report(hl1.words.length > 0 && hl1.speaking, `hint line while speaking: ${hl1.words.join(' ')}`);
report(hl2.words.length > 0 && !hl2.speaking, `hint line after: ${hl2.words.join(' ')}`);

console.log(fails ? `FAILED ${fails}` : 'ALL PASS');
process.exit(fails ? 1 : 0);
