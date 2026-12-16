// Checks that the street picture and the street sound agree (web/clips/street.json, web/cafe/street-data.js).
// Run: node scripts/check_street_sync.mjs   (Node >= 22; no packages). Prints PASS / FAIL lines, exit 1 on FAIL.
// For each moving car and every 0.1 s inside its span: the direction from the listener to the picture car equals the sound track's
// azimuth (within 10 degrees), and the picture's closest approach is where the sound's nearest frame is (within 0.3 s).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { streetClockFromWall, carPoseAt, listenerAt, dirFromListener } from '../web/cafe/street-data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => JSON.parse(readFileSync(path.join(root, f), 'utf8'));
const street = rd('web/clips/street.json');
const sp = rd('web/scenes/street_path.json');
let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const wrap = (d) => ((d + 540) % 360 + 360) % 360 - 180;
const near = (a, b) => Math.abs(a - b) < 1e-9;

// the clock: the intro once, then only the loop window
const [ls, le] = street.loop;
report(street.intro_s === ls && ls === 10 && le === 30, `street.json: intro_s ${street.intro_s}, loop [${ls}, ${le}]`);
const MAP = [[0, 0], [9.9, 9.9], [10, 10], [29.9, 29.9], [30, 10], [45, 25], [50, 10]];
report(MAP.every(([w, e]) => near(streetClockFromWall(w, street.loop), e)), 'streetClockFromWall: ' + MAP.map(([w, e]) => `${w}->${streetClockFromWall(w, street.loop)}`).join(' '));
report(MAP.every(([w]) => near(streetClockFromWall(w), streetClockFromWall(w, street.loop))), 'streetClockFromWall: default loop is [10, 30]');

// listener frames equal the exported path
report(street.listener.length === sp.frames.length && street.listener.every((r, i) => r.every((v, k) => Math.abs(v - sp.frames[i][k]) < 1e-6)),
  `street.json listener equals scenes/street_path.json frames (${street.listener.length})`);

// per car
for (const src of street.sources.filter((s) => s.kind === 'car')) {
  let worst = 0, n = 0, worstAt = 0;
  let bestD = Infinity, picClosest = 0;
  for (const [frame, az, , dist] of src.track) {
    const ts = frame / street.fps;
    const pose = listenerAt(street, ts);
    const car = carPoseAt(src, ts);
    if (!car.visible) continue;
    const d = Math.abs(wrap(dirFromListener(pose, car.x, car.z) - az));
    n++;
    if (d > worst) { worst = d; worstAt = ts; }
    const r = Math.hypot(car.x - pose.x, car.z - pose.z);
    if (r < bestD) { bestD = r; picClosest = ts; }
  }
  let soundClosest = 0, sd = Infinity;
  for (const [frame, , , dist] of src.track) if (dist < sd) { sd = dist; soundClosest = frame / street.fps; }
  report(n > 0 && worst <= 10, `${src.id}: picture direction vs sound azimuth, ${n} frames, worst ${worst.toFixed(2)} deg at ${worstAt.toFixed(1)} s (limit 10)`);
  report(Math.abs(picClosest - soundClosest) <= 0.3, `${src.id}: closest approach picture ${picClosest.toFixed(1)} s, sound ${soundClosest.toFixed(1)} s (limit 0.3)`);
  const yawOk = near(carPoseAt(src, (src.t0 + src.t1) / 2).yaw, src.world[src.world.length - 1][1] < src.world[0][1] ? -Math.PI / 2 : Math.PI / 2);
  report(yawOk && carPoseAt(src, src.t0 - 0.2).visible === false && carPoseAt(src, src.t1 + 0.2).visible === false && carPoseAt(src, src.t0 + 0.2).visible,
    `${src.id}: nose along the travel direction, visible only inside [${src.t0}, ${src.t1}]`);
}
console.log(fails ? `FAIL ${fails} check(s)` : 'all street sync checks passed');
process.exit(fails ? 1 : 0);
