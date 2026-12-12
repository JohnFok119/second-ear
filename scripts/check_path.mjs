// Checks the story camera path (web/cafe/path.js) against the café layout, the street props and the two walkers.
// Prints PASS or FAIL lines, the worst clearance and the top speed per beat. Exit 1 on any FAIL.
// Run: node scripts/check_path.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { CLIP } from '../web/cafe/clip.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, `web/clips/${CLIP}.json`), 'utf8'));
const imp = (f) => import(pathToFileURL(path.join(root, 'web/cafe', f)).href);
const L = await imp('layout.js');
const G = await imp('geo.js');
const S = await imp('story.js');
const P = await imp('path.js');

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };

// ---------- obstacles (copied from the files named; DO NOT invent props) ----------
// outdoor.js:367-368, 373-374 (sidewalk trees every 8.5 m, lamps every 13 m; `far` = 48 or 32 on a phone, loops stop at far - 6)
const FAR = 48;
const outdoorProps = [];
const prop = (kind, x, z, pad) => outdoorProps.push({ kind, x, z, pad });
for (let x = 12.7; x < FAR - 6; x += 8.5) prop('tree A', x, -5.2, 0.45);          // outdoor.js:367
for (let x = -1.2; x < FAR - 6; x += 13) prop('lamp A', x, -5.45, 0.45);          // outdoor.js:368
for (let z = -0.6; z < FAR - 6; z += 8.5) prop('tree B', -5.85, z, 0.45);          // outdoor.js:373
for (let z = 4.8; z < FAR - 6; z += 13) prop('lamp B', -5.9, z, 0.45);            // outdoor.js:374
prop('traffic light', -5.7, -5.15, 0.45);                                         // outdoor.js:380
prop('planter', -4.2, -3.72, 0.45);                                               // outdoor.js:387
prop('pot', -1.95, -3.7, 0.45);                                                   // outdoor.js:388
prop('bush', -1.1, -3.7, 0.35);                                                   // outdoor.js:390
prop('bush', 1.15, -3.7, 0.35);                                                   // outdoor.js:391
prop('pot', 1.95, -3.7, 0.45);                                                    // outdoor.js:392
prop('bush', 5.9, -3.7, 0.35);                                                    // outdoor.js:394
prop('door pot', -2.15, -3.58, 0.35);                                             // outdoor.js:396 (flower pot right of the door)
prop('door pot', -3.9, -3.58, 0.35);                                              // outdoor.js:398 (flower pot left of the door)
prop('parasol', 3.6, -3.8, 0.45);                                                 // outdoor.js:402 (parasol and its table, :403)
prop('chair', 2.85, -3.8, 0.30);                                                  // outdoor.js:404 (eye height 1.6 m is above the chair)
prop('chair', 4.35, -3.8, 0.30);                                                  // outdoor.js:405
prop('chalk sign', L.CHALK_SIGN.x, L.CHALK_SIGN.z, 0.6);                        // layout.js CHALK_SIGN (footprint half-diagonal 0.47 m + body)
// world.js bar stools (two, z 2.6), coat rack (dr + 0.45, Z0 + 0.4, dr = DOOR_X + DOOR_W / 2, DOOR_W 0.95)
const STOOLS = [3.7, 4.3].map((x) => ({ x, z: 2.6 }));
// the counter: the six Kenney pieces of world.js (CZ 3.49, height 1.05, the piece list), measured from the GLB files
const CZ = 3.49, CH = 1.05;
const PIECES = ['kitchenBarEnd', 'kitchenBar', 'kitchenBar', 'kitchenCabinet', 'kitchenBar', 'kitchenBarEnd'];
const glbBox = (name) => {
  const buf = readFileSync(path.join(root, 'web/assets/cafe', name + '.glb'));
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const walk = (ni, off) => {
    const node = json.nodes[ni];
    const same = (v, id) => !v || v.every((e, i) => e === id[i]); // the files carry identity rotation and scale
    if (node.matrix || !same(node.rotation, [0, 0, 0, 1]) || !same(node.scale, [1, 1, 1])) throw new Error(`${name}: node ${ni} has a rotation, scale or matrix`);
    const t = node.translation || [0, 0, 0];
    const o = [off[0] + t[0], off[1] + t[1], off[2] + t[2]];
    if (node.mesh !== undefined) {
      for (const prim of json.meshes[node.mesh].primitives) {
        const a = json.accessors[prim.attributes.POSITION];
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.min[k] + o[k]); hi[k] = Math.max(hi[k], a.max[k] + o[k]); }
      }
    }
    for (const c of node.children || []) walk(c, o);
  };
  for (const ni of json.scenes[json.scene || 0].nodes) walk(ni, [0, 0, 0]);
  return { x: hi[0] - lo[0], y: hi[1] - lo[1], z: hi[2] - lo[2] };
};
const COUNTER = [];
{
  let x = L.ROOM.x1 - 0.05;
  for (const name of PIECES) {
    const s = glbBox(name), k = CH / s.y, w = s.x * k, d = s.z * k;
    x -= w / 2;
    COUNTER.push({ name, x0: x - w / 2, x1: x + w / 2, z0: CZ - d / 2, z1: CZ + d / 2 });
    x -= w / 2;
  }
}
const toBox = (p, b) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.z0 - p.z, 0, p.z - b.z1));
const nearestPiece = (p) => COUNTER.reduce((best, b) => { const d = toBox(p, b); return d < best[0] ? [d, b] : best; }, [Infinity, null]);
const BODY = 0.3; // the visitor's body radius
const COAT_RACK = { x: L.DOOR_X + 0.95 / 2 + 0.45, z: L.ROOM.z0 + 0.4 };
// kerbs (outdoor.js:6-9, 18-19): the near sidewalks are z >= -5.7 (street A) and x >= -6.1 (street B); keep 0.25 m off the kerb
const KERB_Z = -5.7, KERB_X = -6.1;

// ---------- walkers (layout.walkerKeys plus the legs people.js adds, people.js:265-276) ----------
const wk = L.walkerKeys(clip);
const w1road = L.makePath(wk.w1);
const W1_FROM = { x: -1.7, z: -4.8 };                          // people.js:265
const w1path = (t) => {
  if (t >= wk.w1[0].t) return w1road(t);
  const p = Math.min(1, Math.max(0, t / wk.w1[0].t));
  const e = 0.5 * p + 0.5 * (1 - (1 - p) * (1 - p));
  return { x: W1_FROM.x + (wk.w1[0].x - W1_FROM.x) * e, z: W1_FROM.z + (wk.w1[0].z - W1_FROM.z) * e };
};
const w2road = L.makePath([...wk.w2, { t: 27.6, x: -1.3, z: -4.9 }, { t: 31.5, x: 3.2, z: -5.0 }]); // people.js:276
const w2path = (t) => w2road(t);
const W2_END = 30.5;                                            // people.js:277 (hidden from then on)
const gp = G.azToXZ(-129.5, 5.49);
const barista = { x: gp.x - 0.95, z: 4.1 };                     // people.js:255

// ---------- the check ----------
const DOOR_HALF = 0.45;
const inGap = (x, z) => Math.abs(x - L.DOOR_X) <= DOOR_HALF && z >= L.ROOM.z0 - 0.3 && z < L.ROOM.z0;
const insideOk = (x, z) => L.inRoom(x, z) || inGap(x, z);
const footprint = (x, z) => x > L.ROOM.x0 - 0.25 && x < L.ROOM.x1 + 0.25 && z > L.ROOM.z0 - 0.25 && z < L.ROOM.z1 + 0.25;
const outsideOk = (x, z) => !footprint(x, z) && x >= KERB_X + 0.25 && z >= KERB_Z + 0.25;

const clipStartOf = (id) => S.BEATS[S.beatIndex(id)].clipStart;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nearSeat = (p) => Math.hypot(p.x - 0, p.z - 0) <= 0.8; // sitting down / standing up: skip listener + johnny table only

const DT = 0.02;
const results = [];
for (const id of P.WALK_BEATS) {
  {
    const T = P.BEAT_TIME[id];
    const n = Math.round(T / DT);
    const cs = clipStartOf(id);
    const worst = { prop: [Infinity, ''], furn: [Infinity, ''], walker: [Infinity, ''], counter: [Infinity, ''] };
    const note = (k, margin, what) => { if (margin < worst[k][0]) worst[k] = [margin, what]; };
    let bad = [];
    let maxV = 0, prev = null;
    for (let i = 0; i <= n; i++) {
      const u = i / n, ts = u * T;
      const { pos } = P.poseAt(id, u);
      const here = `u=${u.toFixed(2)} (${pos.x.toFixed(2)}, ${pos.z.toFixed(2)})`;
      // room / outside / door gap
      const ins = insideOk(pos.x, pos.z);
      if (!ins && !outsideOk(pos.x, pos.z)) bad.push(`out of bounds at ${here}`);
      if (prev) {
        const a = L.inRoom(prev.x, prev.z), b = L.inRoom(pos.x, pos.z);
        if (a !== b && !(Math.abs(prev.x - L.DOOR_X) <= DOOR_HALF && Math.abs(pos.x - L.DOOR_X) <= DOOR_HALF && Math.min(prev.z, pos.z) < L.ROOM.z0 + 0.3)) {
          bad.push(`crosses a wall at ${here}`);
        }
        const v = dist(prev, pos) / DT;
        if (v > maxV) maxV = v;
      }
      prev = pos;
      // props
      for (const o of outdoorProps) note('prop', dist(pos, o) - o.pad, `${o.kind} (${o.x.toFixed(2)}, ${o.z.toFixed(2)}) ${here}`);
      // furniture (only inside the room)
      if (L.inRoom(pos.x, pos.z)) {
        if (!L.clearAt(pos.x, pos.z) && !nearSeat(pos)) bad.push(`clearAt false at ${here}`);
        const skip = nearSeat(pos);
        const seatPts = [...Object.entries(L.seats).map(([k, s]) => [k, s.pos]), ['listener', L.listener]];
        for (const [k, s] of seatPts) { if (!(skip && k === 'listener')) note('furn', dist(pos, s) - 0.7, `seat ${k} ${here}`); }
        for (const [k, tb] of Object.entries(L.tables)) { if (!(skip && k === 'johnny')) note('furn', dist(pos, tb) - (tb.r + 0.32), `table ${k} ${here}`); }
        for (const st of STOOLS) note('furn', dist(pos, st) - 0.45, `stool (${st.x}, ${st.z}) ${here}`);
        note('furn', dist(pos, COAT_RACK) - 0.45, `coat rack ${here}`);
        { const [d, b] = nearestPiece(pos); note('counter', d - BODY, `counter piece ${b.name} (x ${b.x0.toFixed(2)} to ${b.x1.toFixed(2)}) ${here}`); }
        note('furn', dist(pos, barista) - 0.6, `barista ${here}`);
      }
      // walkers at the matching clip time
      if (cs !== null) {
        const tc = cs + ts;
        note('walker', dist(pos, w1path(tc)) - 0.6, `walker 1 at t=${tc.toFixed(2)} ${here}`);
        if (tc < W2_END) note('walker', dist(pos, w2path(tc)) - 0.6, `walker 2 at t=${tc.toFixed(2)} ${here}`);
        note('walker', dist(pos, wk.w1End) - 0.6, `walker 1 seat ${here}`);
      }
    }
    const tag = id;
    report(bad.length === 0, `${tag}: inside the room or on the sidewalk, no wall crossed, clearAt${bad.length ? ': ' + [...new Set(bad)].slice(0, 3).join('; ') : ''}`);
    for (const k of ['prop', 'furn', 'counter', 'walker']) {
      if (k === 'walker' && cs === null) continue;
      if (worst[k][0] === Infinity) continue; // never inside the room: nothing to measure
      report(worst[k][0] >= 0, `${tag}: ${k} clearance margin ${worst[k][0].toFixed(2)} m  [${worst[k][1]}]`);
    }
    report(maxV < 1.6, `${tag}: max speed ${maxV.toFixed(2)} m/s (< 1.6), path ${P.pathLength(id).toFixed(1)} m in ${T} s`);
    results.push({ tag, maxV, worst });
  }
}

// ---------- the counter pieces and the stand point ----------
{
  const near2 = (a, b) => Math.abs(a - b) <= 0.002;
  const bars = COUNTER.filter((b) => b.name === 'kitchenBar'), cab = COUNTER.find((b) => b.name === 'kitchenCabinet');
  const ok = bars.every((b) => near2(b.z0, 3.228)) && near2(cab.z0, 2.965) && near2(cab.x0, 1.943) && near2(cab.x1, 2.946)
    && near2(Math.min(...COUNTER.map((b) => b.x0)), 0.614) && near2(Math.max(...COUNTER.map((b) => b.x1)), 5.35);
  report(ok, `counter boxes from the GLB files match the measured table (bar front ${bars[0].z0.toFixed(3)}, cabinet front ${cab.z0.toFixed(3)}, cabinet x ${cab.x0.toFixed(3)} to ${cab.x1.toFixed(3)}, counter x ${Math.min(...COUNTER.map((b) => b.x0)).toFixed(3)} to ${Math.max(...COUNTER.map((b) => b.x1)).toFixed(3)}); world.js (CZ 3.49, height 1.05, the piece list) is mirrored here`);
  const wc = P.WAYPOINTS.counter, dc = Math.min(...bars.map((b) => toBox(wc, b))), pc = { name: 'kitchenBar' };
  report(dc >= 0.4 && dc <= 0.6, `stand point (${wc.x}, ${wc.z}) is ${dc.toFixed(3)} m from the bar front [${pc.name}] (0.40 to 0.60: close enough to hand over, far enough for a body)`);
}

// ---------- the chalk sign (layout.js CHALK_SIGN) sits on the sidewalk and keeps clear of props and passers-by ----------
{
  const C = L.CHALK_SIGN, hx = C.d / 2, hz = C.w / 2;
  const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([a, b]) => ({ x: C.x + a, z: C.z + b }));
  report(corners.every((c) => !footprint(c.x, c.z) && c.z >= KERB_Z + 0.25 && c.x >= KERB_X + 0.25), 'chalk sign footprint is on the sidewalk, outside the café footprint, 0.25 m off the kerbs');
  let tight = [Infinity, ''];
  for (const o of outdoorProps) {
    if (o.kind === 'chalk sign') continue;
    const m = dist(o, C) - (o.pad + 0.47);
    if (m < tight[0]) tight = [m, `${o.kind} (${o.x.toFixed(2)}, ${o.z.toFixed(2)})`];
  }
  report(tight[0] >= 0, `chalk sign: closest other prop margin ${tight[0].toFixed(2)} m [${tight[1]}]`);
  // passers-by lanes of the near sidewalks, copied from outdoor.js passerDefs (p3, p5, p6)
  const lanes = {
    p3: [[-4.55, 36], [-4.55, -40]],
    p5: [[-40, -3.9], [-5.5, -3.9], [-5.5, 36]],
    p6: [[44, -4.2], [-4.4, -4.2], [-4.4, -13.7], [-4.4, -30]],
  };
  const toRect = (x, z) => Math.hypot(Math.max(C.x - hx - x, 0, x - (C.x + hx)), Math.max(C.z - hz - z, 0, z - (C.z + hz)));
  let lane = [Infinity, ''];
  for (const [name, pts] of Object.entries(lanes)) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 0.05));
      for (let j = 0; j <= n; j++) {
        const f = j / n, d = toRect(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
        if (d < lane[0]) lane = [d, name];
      }
    }
  }
  report(lane[0] >= 0.3, `chalk sign: nearest passers-by lane ${lane[0].toFixed(2)} m (>= 0.30) [${lane[1]}]`);
}

// ---------- the poses at the joins ----------
const near = (a, b, tol = 0.01) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= tol;
const seatP = { x: 0, y: G.EAR_Y, z: 0 };
report(P.EYE_SEAT === G.EAR_Y, `seat eye height ${P.EYE_SEAT} equals geo.EAR_Y ${G.EAR_Y} (the firstperson.js seat)`);
const fp = readFileSync(path.join(root, 'web/cafe/firstperson.js'), 'utf8');
const pitchM = fp.match(/opts\.pitch \?\? (-?\d+)/);
report(!!pitchM && Number(pitchM[1]) === P.SEAT_PITCH_DEG, `seat pitch ${P.SEAT_PITCH_DEG} deg equals the firstperson.js default (${pitchM ? pitchM[1] : 'not found'})`);
report(near(P.poseAt('enter', 1).pos, seatP), 'enter u=1 is exactly the seat pose (0, EAR_Y, 0)');
{
  const e = P.poseAt('enter', 1);
  const dx = e.look.x - e.pos.x, dz = e.look.z - e.pos.z;
  report(Math.abs(dx) < 1e-6 && dz < 0, `enter u=1 looks along -Z (dx ${dx.toExponential(1)}, dz ${dz.toFixed(2)})`);
  report(e.look.y < e.pos.y, `enter u=1 pitch is the seat default, slightly down (${((Math.atan2(e.look.y - e.pos.y, -dz) * 180) / Math.PI).toFixed(1)} deg)`);
}
report(near(P.poseAt('coffee', 0).pos, seatP), 'coffee u=0 is the seat pose');
report(near(P.poseAt('coffee', 1).pos, seatP), 'coffee u=1 is the seat pose');
report(near(P.poseAt('leave', 0).pos, seatP), 'leave u=0 is the seat pose');
report(near(P.poseAt('street', 1).pos, P.poseAt('wait', 0.5).pos, 0.02), 'street u=1 joins the wait pose');
report(near(P.poseAt('wait', 0.5).pos, P.poseAt('enter', 0).pos, 0.02), 'wait joins the start of enter');
report(near(P.poseAt('leave', 1).pos, P.poseAt('end', 0).pos, 0.02), 'leave u=1 joins the start of end');
report(near(P.poseAt('sit-two', 0).pos, seatP), 'seat beats are the seat pose');
report(P.WAYPOINTS.doorOutside.z < L.ROOM.z0 && !('exitStreet' in P.WAYPOINTS) && !('streetSpawnExit' in P.WAYPOINTS), 'doorOutside is in front of the door; no street B waypoints');
{ // leave goes out and turns east onto street A (walk-up route reversed); end stays on street A heading east, never on street B
  const l1 = P.poseAt('leave', 1).pos, e = [0, 0.25, 0.5, 0.75, 1].map((u) => P.poseAt('end', u).pos);
  report(l1.x > P.WAYPOINTS.doorOutside.x && l1.z < L.ROOM.z0 - 1, `leave ends east of the door on street A (${l1.x.toFixed(2)}, ${l1.z.toFixed(2)})`);
  report(e.every((p, i) => p.z < L.ROOM.z0 - 1 && p.x >= -1.6 && (i === 0 || p.x > e[i - 1].x)), `end keeps heading east along street A (x ${e.map((p) => p.x.toFixed(1)).join(', ')})`);
}
report(Object.keys(P.BEAT_TIME).length === S.BEATS.length && P.BEAT_TIME.enter === 7 && P.BEAT_TIME.coffee === 12, 'BEAT_TIME covers every beat and matches story.js lengths');

console.log(fails ? 'FAIL' : 'PASS');
process.exit(fails ? 1 : 0);
