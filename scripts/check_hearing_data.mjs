// Checks web/cafe/hearing-data.js against the clip. Prints PASS or FAIL.
// Run: node scripts/check_hearing_data.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { CLIP, SCENE } from '../web/cafe/clip.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, `web/clips/${CLIP}.json`), 'utf8'));
const H = await import(pathToFileURL(path.join(root, 'web/cafe/hearing-data.js')).href);

let fails = 0;
const fail = (m) => { fails++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const blanks = (s) => (s.match(/_/g) || []).length;

ok(H.garble("don't", 0.5, 7) === H.garble("don't", 0.5, 7), 'garble not deterministic');
ok(H.garble("don't", 1, 3) === "don't", 'p=1 must keep every letter');
ok(H.garble("don't", 0, 3) === "___'_", `p=0 must drop every letter, got ${H.garble("don't", 0, 3)}`);
ok(H.keepP(0.2) === 0 && H.keepP(0.9) === 1 && Math.abs(H.keepP((H.KEEP_LO + H.KEEP_HI) / 2) - 0.5) < 1e-9, 'keepP shape');

const left2 = H.bubbleText(clip, 'talk_left', 'two', 15.0), left1 = H.bubbleText(clip, 'talk_left', 'mine', 15.0);
console.log(`talk_left t=15.0 two : ${left2}`);
console.log(`talk_left t=15.0 mine: ${left1}`);
ok(blanks(left1) > blanks(left2), `mine should show more '_' than two (${blanks(left1)} vs ${blanks(left2)})`);
ok(left1.length > 0, 'talk_left bubble empty at 15.0');

const f2 = H.bubbleText(clip, 'talk_front', 'two', 6.0), f1 = H.bubbleText(clip, 'talk_front', 'mine', 6.0);
console.log(`talk_front t=6.0 two : ${f2}`);
console.log(`talk_front t=6.0 mine: ${f1}`);
// Since next-run-C6 the hello is heard while walking in, so the two ears differ a little here; my ear never
// keeps more letters than two ears, and both bubbles show the same words.
const kept = (s) => s.replace(/[_ ]/g, '').length;
ok(f2.length > 0 && f1.length === f2.length && kept(f1) <= kept(f2), 'talk_front t=6.0: same words in both modes, my ear keeps no more letters');

ok(H.bubbleText(clip, 'talk_left', 'two', 5.0) === '', 'talk_left silent at 5.0 must be empty');
ok(H.bubbleText(clip, 'talk_front', 'mine', 15.0) === '', 'talk_front silent at 15.0 must be empty');
ok(H.bubbleText({ fps: 10 }, 'talk_front', 'two', 6.0) === '', 'clip without clarity must give empty text');
ok(H.bubbleText(clip, 'talk_front', 'two', 6.0).split(' ').length <= 7, 'more than 7 words');

const b2 = H.bandBars(clip, 'talk_left', 'two', 15.0), b1 = H.bandBars(clip, 'talk_left', 'mine', 15.0);
ok(b2 && b1 && b2.length === 6 && b1.length === 6, 'bandBars needs 6 bands');
ok(b2.every((b, i) => b.level >= b1[i].level && b.aud >= b1[i].aud), 'two-ear bars must be >= right-ear bars');
ok(H.bandBars(clip, 'talk_left', 'two', 5.0) === null, 'bandBars must be null when silent');
ok(H.wordsLost(clip, 'talk_left', 'mine', 13.0) && !H.wordsLost(clip, 'talk_left', 'two', 13.0), 'caption note at 13.0');
ok(!H.wordsLost(clip, 'talk_front', 'mine', 3.5), 'no caption note for front at 3.5');

// C13b: muffled look, direction labels, bar styles
ok(H.muffled(clip, 'talk_left', 'mine', 15.2) && !H.muffled(clip, 'talk_left', 'two', 15.2), 'talk_left must be muffled only in mine at 15.2');
ok(!H.muffled(clip, 'talk_front', 'mine', 6.0), 'talk_front must not be muffled at 6.0');
ok(H.dirLabel(-70) === 'on your left' && H.dirLabel(70) === 'on your right' && H.dirLabel(170) === 'behind you' && H.dirLabel(5) === 'ahead', 'dirLabel');
const hollow = H.barStyle(-60, 0.1), solid = H.barStyle(-35, 0.9), mid = H.barStyle(-45, 0.42);
ok(hollow.fill === 0 && solid.fill === 1 && mid.fill > 0 && mid.fill < 1, 'barStyle fill: hollow / solid / blended');
ok(solid.height > hollow.height && hollow.height <= 0.2, 'barStyle height: buried bars stay short');

// C17: direction words follow the head. Camera space: +x right, -z ahead; head yaw + = turn left (firstperson.js).
const scene = JSON.parse(readFileSync(path.join(root, `web/scenes/${SCENE}.json`), 'utf8'));
const { azToXZ } = await import(pathToFileURL(path.join(root, 'web/cafe/geo.js')).href);
const camSpace = (p, yawDeg) => { // a floor point seen from the seat with the head turned yawDeg
  const a = (yawDeg * Math.PI) / 180, fwd = { x: -Math.sin(a), z: -Math.cos(a) }, right = { x: Math.cos(a), z: -Math.sin(a) };
  return { lx: p.x * right.x + p.z * right.z, lz: -(p.x * fwd.x + p.z * fwd.z) };
};
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
let bad = [], n = 0;
for (const s of scene.sources) {
  for (const yaw of [0, 90, 180, 270]) {
    const { lx, lz } = camSpace(azToXZ(s.az_deg, s.dist_m), yaw);
    const want = H.dirLabel(-wrap(s.az_deg - yaw)); // source az minus head yaw, + left -> dirLabel wants - left
    const got = H.liveDir(lx, lz);
    n++;
    if (got !== want) bad.push(`${s.id}@yaw${yaw}: ${got} != ${want}`);
  }
}
ok(bad.length === 0, `liveDir = dirLabel(source az - head yaw) for ${n} source/yaw pairs${bad.length ? ' :: ' + bad.slice(0, 4).join('; ') : ''}`);
const left = scene.sources.find((s) => s.id === 'talk_left');
const wantLeft = { 0: 'on your left', 90: 'ahead', 180: 'on your right', 270: 'behind you' };
ok([0, 90, 180, 270].every((y) => { const c = camSpace(azToXZ(left.az_deg, left.dist_m), y); return H.liveDir(c.lx, c.lz) === wantLeft[y]; }), 'left talker: on your left / ahead / on your right / behind you at yaw 0 / 90 / 180 / 270');
ok(H.liveDir(0.3, -1, 'l') === 'on your left' && H.liveDir(0.3, -1, 'r') === 'on your right' && H.liveDir(0.3, -1) === 'ahead' && H.liveDir(0, 3, 'r') === 'behind you', 'liveDir offSide: an edge label never says ahead (it says its side) and only replaces ahead');
const lbl = (l, y) => { const s = scene.sources.find((x) => x.label === l); const c = camSpace(azToXZ(s.az_deg, s.dist_m), y); return H.captionLabel(l, c.lx, c.lz); };
ok(lbl('Talking, on my left', 0) === 'Talking, on your left' && lbl('Talking, on my left', 90) === 'Talking, ahead' && lbl('Talking, on my left', 180) === 'Talking, on your right' && lbl('Talking, on my left', 270) === 'Talking, behind you', 'captionLabel: seat-fixed "on my left" becomes the live direction');
ok(H.captionLabel('Coffee grinder', 1, -1) === 'Coffee grinder' && H.captionLabel('Door opens', -1, 1) === 'Door opens', 'captionLabel: a label with no direction in it stays as written');
ok(scene.sources.every((s) => !s.label.includes(', ') || /^[^,]+, [^,]+$/.test(s.label)), 'every source label is "Name" or "Name, where": one comma, a clean split');

console.log(fails ? 'FAIL' : 'PASS');
process.exit(fails ? 1 : 0);
