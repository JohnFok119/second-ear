// The café's people: original round-head characters, one per sound source role.
// Everything is a pure function of the audio time t (no Math.random, no accumulated state),
// so scrubbing to any t gives the same picture.
import { azToXZ, activeAt } from './geo.js';
import { FRIEND_WAVE, waveAmount, friendSipAt } from './acts.js';
import { seats, makePath, walkerKeys, walkerSeat, backTable } from './layout.js';
import { WAYPOINTS } from './path.js';

const HEAD_R = 0.17;
const HIP_STAND = 0.62; // hip height when standing
const HIP_SEAT = 0.45; // hip height on a chair
const TORSO_R = 0.16;
const HAND_R = 0.058, HAND_Y = -0.24; // the ball hand: its radius, and its centre below the shoulder pivot (the arm hangs along -Y)
// a held cup's centre from the ball's centre, in the torso's frame (x: toward the body from the right hand, z: forward). The gap,
// 0.093, is a few millimetres under the ball's radius plus the cup's at mid height (0.041): the ball presses on the cup's side.
const CUP_OFF = [-0.088, 0, 0.03];
const SOUND_COL = 0xffd36b;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (p) => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
const frac = (v) => v - Math.floor(v);
// deterministic hash in 0..1
const hash = (n, seed) => frac(Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453);

function lerpAngle(a, b, p) {
  let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * p;
}

// Builds the round-head character maker (shared by the café cast and the street passers-by).
export function createCharacterFactory(THREE) {
  const lam = new Map();
  const lambert = (color) => {
    if (!lam.has(color)) lam.set(color, new THREE.MeshLambertMaterial({ color }));
    return lam.get(color);
  };

  // ---------- face texture (16x16, drawn pixel by pixel) ----------
  const DARK = '#2a1a14';
  function drawFace(skinHex, eyes, mouth) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 16;
    const g = cv.getContext('2d');
    const px = (x, y, w = 1, h = 1, c = DARK) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const skin = new THREE.Color(skinHex);
    const blush = '#' + skin.clone().lerp(new THREE.Color(0xe8607a), 0.5).getHexString();
    px(2, 9, 3, 2, blush);
    px(11, 9, 3, 2, blush);
    if (eyes === 'o') { px(4, 6, 2, 3); px(10, 6, 2, 3); }
    else if (eyes === 'b') { px(4, 8, 2, 1); px(10, 8, 2, 1); }
    else { // laugh eyes: ^ ^
      px(4, 7, 2, 1); px(3, 8, 1, 1); px(6, 8, 1, 1);
      px(10, 7, 2, 1); px(9, 8, 1, 1); px(12, 8, 1, 1);
    }
    if (mouth === 'c') { px(5, 10); px(10, 10); px(6, 11, 4, 1); }
    else if (mouth === 'o') { px(6, 10, 4, 3, '#5a2323'); px(7, 12, 2, 1, '#d96a6a'); }
    else { px(5, 10, 6, 3, '#5a2323'); px(6, 10, 4, 1, '#f4efe6'); px(7, 12, 2, 1, '#d96a6a'); }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  // ---------- one character ----------
  function makeCharacter(spec) {
    const { skin, shirt, hair, hairStyle, pants = 0x3d3a4a, apron = null, seed } = spec;
    const root = new THREE.Group();
    const rig = new THREE.Group(); // at hip height
    root.add(rig);

    const torso = new THREE.Group();
    rig.add(torso);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(TORSO_R, 0.3, 4, 14), lambert(shirt));
    body.position.y = 0.3;
    torso.add(body);
    if (apron) {
      const ap = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.34, 0.03), lambert(apron));
      ap.position.set(0, 0.26, TORSO_R - 0.005);
      torso.add(ap);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.03), lambert(apron));
      strap.position.set(0, 0.52, TORSO_R - 0.02);
      torso.add(strap);
    }

    // arms: pivot at the shoulder, hang along -Y
    const arms = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (TORSO_R + 0.04), 0.5, 0);
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.14, 4, 8), lambert(shirt));
      a.position.y = -0.12;
      pivot.add(a);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(HAND_R, 10, 8), lambert(skin));
      hand.position.y = HAND_Y;
      pivot.add(hand);
      torso.add(pivot);
      arms.push(pivot);
    }

    // legs, standing and seated variants (swapped by the sit amount)
    const legsStand = new THREE.Group();
    const legsSeat = new THREE.Group();
    const legs = [];
    for (const side of [-1, 1]) {
      const p = new THREE.Group();
      p.position.set(side * 0.08, 0, 0);
      const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, HIP_STAND - 0.2, 4, 8), lambert(pants));
      l.position.y = -(HIP_STAND - 0.02) / 2 - 0.04;
      p.add(l);
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), lambert(0x5a3322));
      shoe.scale.set(1, 0.7, 1.45);
      shoe.position.set(0, -HIP_STAND + 0.05, 0.04);
      p.add(shoe);
      legsStand.add(p);
      legs.push(p);

      const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.14, 4, 8), lambert(pants));
      th.rotation.x = Math.PI / 2;
      th.position.set(side * 0.08, -0.02, 0.15);
      legsSeat.add(th);
      const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.18, 4, 8), lambert(pants));
      sh.position.set(side * 0.08, -0.17, 0.3);
      legsSeat.add(sh);
      const shoe2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lambert(0x5a3322));
      shoe2.scale.set(1, 0.7, 1.45);
      shoe2.position.set(side * 0.08, -0.3, 0.33);
      legsSeat.add(shoe2);
    }
    rig.add(legsStand, legsSeat);

    // head
    const head = new THREE.Group();
    head.position.y = 0.7;
    torso.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R, 24, 18), lambert(skin));
    head.add(skull);
    const faceMat = new THREE.MeshBasicMaterial({ transparent: false, alphaTest: 0.5, toneMapped: false });
    const faceGeo = new THREE.SphereGeometry(HEAD_R * 1.015, 24, 18, Math.PI / 2 - 0.65, 1.3, Math.PI / 2 - 0.55, 1.3);
    const face = new THREE.Mesh(faceGeo, faceMat);
    head.add(face);
    const hairMat = lambert(hair);
    const hairShell = (thetaLen, scale = 1.05) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R * scale, 24, 14, 0, Math.PI * 2, 0, thetaLen), hairMat);
      head.add(m);
      return m;
    };
    if (hairStyle === 'cap') {
      const h = hairShell(1.0, 1.06);
      h.rotation.x = -0.12;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 14, 1, false, -Math.PI / 2, Math.PI), lambert(spec.capColor || 0x2f6b62));
      brim.position.set(0, 0.07, 0.15);
      brim.rotation.x = 0.15;
      head.add(brim);
      const capTop = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R * 1.09, 24, 12, 0, Math.PI * 2, 0, 0.95), lambert(spec.capColor || 0x2f6b62));
      capTop.rotation.x = -0.15;
      head.add(capTop);
    } else if (hairStyle === 'bun') {
      hairShell(1.15, 1.05);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), hairMat);
      bun.position.set(0, HEAD_R + 0.05, -0.04);
      head.add(bun);
    } else { // short
      const h = hairShell(1.2, 1.05);
      h.rotation.x = -0.1;
    }

    // face textures built lazily per (eyes, mouth)
    const faceTex = {};
    const setFace = (eyes, mouth) => {
      const k = eyes + mouth;
      if (!faceTex[k]) faceTex[k] = drawFace(skin, eyes, mouth);
      faceMat.map = faceTex[k];
      faceMat.needsUpdate = false;
    };
    setFace('o', 'c');

    // optional takeaway cup in the right hand (spec.cup: always there; spec.handCup: the barista's, hidden until a hand-over, see
    // acts.js). The ball hand has no fingers, so the cup stands beside the ball: on the body's side, a little in front, touching it,
    // and upright whatever the arm does (update() un-turns the arm's swing on cupHold every frame). It used to sit on the arm's own
    // axis, through the ball, and showed as a stub under the hand (Johnny, 2026-12-15).
    let cupHold = null;
    if (spec.cup || spec.handCup) {
      cupHold = new THREE.Group();
      cupHold.position.set(0, HAND_Y, 0); // the ball's centre
      const cup = new THREE.Group();
      const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.036, 0.11, 12), lambert(0xf3ead6));
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0435, 0.0395, 0.04, 12), lambert(0x2f6b62));
      band.position.y = -0.005;
      const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12), lambert(0x7a4426));
      cl.position.y = 0.065;
      cup.add(cb, band, cl);
      cup.position.set(CUP_OFF[0], CUP_OFF[1], CUP_OFF[2]);
      cupHold.add(cup);
      cupHold.visible = !spec.handCup;
      arms[1].add(cupHold);
    }
    const handCup = spec.handCup ? cupHold : null;

    return { root, rig, torso, head, arms, legs, legsStand, legsSeat, setFace, seed, spec, handCup, cupHold };
  }
  return { makeCharacter, lambert };
}

export function buildPeople(THREE, scene, clip) {
  const group = new THREE.Group();
  group.name = 'cafe-people';

  const { makeCharacter } = createCharacterFactory(THREE);

  // ---------- sound indicator: three little arcs (voice, laugh, machine) or two foot dots (steps) ----------
  function makeIndicator() {
    const g = new THREE.Group();
    const arcs = [];
    [0.09, 0.15, 0.21].forEach((r) => {
      const m = new THREE.MeshBasicMaterial({ color: SOUND_COL, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthTest: false });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.028, 12, 1, Math.PI / 2 - 0.75, 1.5), m);
      mesh.renderOrder = 10;
      g.add(mesh);
      arcs.push(mesh);
    });
    const dots = [];
    [-0.12, 0.12].forEach((x) => {
      const m = new THREE.MeshBasicMaterial({ color: SOUND_COL, toneMapped: false, depthTest: false });
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.045, 8), m);
      d.position.set(x, 0, 0);
      d.renderOrder = 10;
      g.add(d);
      dots.push(d);
    });
    g.visible = false;
    g.scale.setScalar(1.35);
    group.add(g);
    return { g, arcs, dots };
  }

  // ---------- the cast ----------
  const cast = {};
  const seatLook = (x, z, lx, lz) => Math.atan2(lx - x, lz - z);

  // seats and walker paths come from layout.js (the same numbers world.js and the layout check use)
  const btx = backTable.x, btz = backTable.z;

  const defs = [
    { id: 'friend', seat: 'friend', skin: 0xf1c9a5, shirt: 0xd9542c, hair: 0x3a2418, hairStyle: 'short', cup: true, seed: 1 },
    { id: 'left', seat: 'left', skin: 0x8d5a3c, shirt: 0xe8b84a, hair: 0x1b1411, hairStyle: 'bun', seed: 2 },
    { id: 'right', seat: 'right', skin: 0xe0ac86, shirt: 0xb5533c, hair: 0x6a3f22, hairStyle: 'cap', capColor: 0x2f6b62, seed: 3 },
    { id: 'leftCompanion', seat: 'leftCompanion', companion: 'left', skin: 0xb97a56, shirt: 0x4a78b0, hair: 0xd8cfc0, hairStyle: 'short', cup: true, seed: 8 },
    { id: 'rightCompanion', seat: 'rightCompanion', companion: 'right', skin: 0xf6d7c3, shirt: 0x7b5ea8, hair: 0x9a2f1f, hairStyle: 'bun', cup: true, seed: 9 },
    { id: 'back', seat: 'back', skin: 0xc68642, shirt: 0xc9785a, hair: 0x2c1c10, hairStyle: 'short', seed: 4 },
    { id: 'walker1', skin: 0xf4d3b6, shirt: 0x3f9a8e, hair: 0xc8793a, hairStyle: 'bun', seed: 5 },
    { id: 'walker2', skin: 0x6b4129, shirt: 0xe0903a, hair: 0x201812, hairStyle: 'cap', capColor: 0x8a5a3b, cup: true, seed: 6 },
    { id: 'barista', skin: 0xe8b894, shirt: 0xefe2c0, hair: 0x5a2f1a, hairStyle: 'short', apron: 0x2f6b62, handCup: true, seed: 7 },
  ];
  for (const d of defs) {
    const c = makeCharacter(d);
    c.ind = makeIndicator();
    c.kind = d.seat ? 'seated' : d.id === 'barista' ? 'barista' : 'walker';
    group.add(c.root);
    cast[d.id] = c;
  }

  // static placements
  for (const d of defs) {
    if (!d.seat) continue;
    const c = cast[d.id], s = seats[d.seat];
    c.pos = { x: s.pos.x, z: s.pos.z };
    c.yaw = seatLook(s.pos.x, s.pos.z, s.look[0], s.look[1]);
  }
  const gp = azToXZ(-129.5, 5.49); // grinder
  // behind the counter, just left of the machine so the grinder does not hide him from the seat; turned toward the grinder
  cast.barista.pos = { x: gp.x - 0.95, z: 4.1 };
  cast.barista.yaw = Math.atan2(gp.x - cast.barista.pos.x, gp.z - cast.barista.pos.z);

  // walker 1: outside the door, in as it opens, along the walk_1 segment points, then the back-table seat.
  // walker 2: waits at the counter, leaves it at 18 s, walk_2 points, out through the door.
  // Waypoints keep their segment azimuth; only the distance moves (see layout.js and scripts/check_cafe_layout.mjs).
  const wk = walkerKeys(clip);
  const w1door = wk.w1[0]; // t = 1.0, in front of the door, outside
  const w1road = makePath(wk.w1);
  // before 1 s he walks up the near sidewalk of the street to the door (outside leg, a pure function of t)
  const W1_FROM = { x: -1.7, z: -4.8 };
  const w1path = (t) => {
    if (t >= w1door.t) return w1road(t);
    const p = clamp(t / w1door.t, 0, 1);
    const e = 0.5 * p + 0.5 * (1 - (1 - p) * (1 - p));
    return { x: W1_FROM.x + (w1door.x - W1_FROM.x) * e, z: W1_FROM.z + (w1door.z - W1_FROM.z) * e };
  };
  const w1End = wk.w1End;
  const w1SeatYaw = seatLook(walkerSeat.pos.x, walkerSeat.pos.z, btx, btz);
  const W1_SIT0 = w1End.t, W1_SIT1 = w1End.t + 0.7;
  // after the door (about 25.6 s) he turns right and walks away along the near sidewalk, past the shop window
  // (times relative to the moment walker 2 leaves the counter, W2_T0: 18 s in the 30 s clip, 48 s in the 74 s one)
  const W2_T0 = wk.w2[0].t;
  const w2path = makePath([...wk.w2, { t: W2_T0 + 9.6, x: -1.3, z: -4.9 }, { t: W2_T0 + 13.5, x: 3.2, z: -5.0 }]);
  const W2_END = W2_T0 + 12.5;

  // door indicator (no person)
  const doorInd = makeIndicator();
  const doorPos = { x: -3.0, y: 2.45, z: -3.1 };

  // ---------- who makes which sound ----------
  const ownerOf = (id) => {
    if (id === 'talk_front') return 'friend';
    if (id === 'talk_left') return 'left';
    if (id === 'laugh_right') return 'right';
    if (id === 'talk_behind') return 'back';
    if (id === 'laugh_behind') return 'walker1';
    if (id === 'grinder') return 'barista';
    if (id.startsWith('walk_1')) return 'walker1';
    if (id.startsWith('walk_2')) return 'walker2';
    if (id.startsWith('door')) return 'door';
    return null;
  };

  // ---------- companions: a pure function of t (no state, no randomness) ----------
  // companion timings come from the clip's scene intervals (first start, last end), not constants
  const span = (id) => {
    const iv = clip.sources.filter((s) => s.id === id).flatMap((s) => s.intervals);
    return [Math.min(...iv.map((i) => i[0])), Math.max(...iv.map((i) => i[1]))];
  };
  const friendTalk = (clip.sources.find((s) => s.id === 'talk_front') || { intervals: [] }).intervals; // his speech: he sips only in the gaps
  // the left talker may speak in several windows (v5): a bump over each of them
  const talkIv = clip.sources.filter((s) => s.id === 'talk_left').flatMap((s) => s.intervals);
  const talkBump = (t, ramp = 0.4) => Math.max(0, ...talkIv.map(([a, b]) => bump(t, a, b, ramp)));
  const [laughR0, laughR1] = span('laugh_right');
  const bump = (t, a, b, ramp = 0.4) => smooth((t - a) / ramp) * (1 - smooth((t - b) / ramp)); // 0..1 inside [a, b]
  function companionPose(d, t) {
    const sd = d.seed;
    const out = { armL: -0.85, armR: -0.85, tilt: 0, yaw: 0, roll: 0, headDy: 0, lean: 0, rigDy: 0, laughing: false };
    // their partner talks (left) or laughs (right): listen, with slow nods
    const partner = d.companion === 'left' ? talkBump(t) : bump(t, laughR0, laughR1, 0.25);
    const idle = 1 - partner;
    // a sip every 9 s (own phase), small gestures between
    const ph = ((t + sd * 1.7) % 9 + 9) % 9;
    const sip = idle * Math.sin(Math.PI * clamp((ph - 5) / 1.8, 0, 1));
    const gest = idle * (1 - sip) * Math.max(0, Math.sin(2 * Math.PI * 0.28 * t + sd)) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.07 * t + sd * 3));
    out.armR = -0.85 - 1.05 * sip - 0.3 * gest;
    out.armL = -0.85 - 0.28 * gest;
    out.tilt = -0.28 * sip + 0.04 * Math.sin(2 * Math.PI * 0.3 * t + sd);
    out.yaw = 0.1 * idle * Math.sin(2 * Math.PI * 0.11 * t + sd);
    if (d.companion === 'left') {
      // slow nods and a small head tilt while the left person talks
      const nod = talkBump(t, 0.6);
      out.tilt += nod * (0.1 + 0.1 * Math.sin(2 * Math.PI * 0.45 * t));
      out.roll = nod * 0.06;
    } else {
      // leans in and gestures in the 2 s before the laugh, then laughs along with the body only
      const lead = bump(t, laughR0 - 2, laughR0, 0.5);
      out.lean = 0.28 * lead;
      const g = lead * Math.max(0, Math.sin(2 * Math.PI * 1.1 * t));
      out.armL -= 0.5 * g; out.armR -= 0.6 * g;
      const lg = partner;
      if (lg > 0.01) {
        const b = Math.abs(Math.sin(2 * Math.PI * 3.0 * t));
        out.laughing = lg > 0.5;
        out.lean = -0.14 * lg + 0.28 * lead * (1 - lg);
        out.headDy = 0.025 * b * lg;
        out.rigDy = 0.02 * b * lg;
        out.tilt = -0.25 * lg + 0.05 * Math.sin(2 * Math.PI * 6 * t) * lg;
        out.roll = 0.09 * lg * Math.sin(2 * Math.PI * 1.5 * t);
        out.armL = -0.85 - 0.5 * lg - 0.2 * lg * Math.sin(2 * Math.PI * 3 * t);
        out.armR = -0.85 - 0.5 * lg + 0.2 * lg * Math.sin(2 * Math.PI * 3 * t);
      }
    }
    return out;
  }

  // ---------- per-frame pose, a pure function of t ----------
  const tmpV = new THREE.Vector3();
  // acts (optional, from cafe.js on the story walk): { friendWave: { s, hold, turn, target: {x, z}, len?, out? } | null (len: the wave's length, default FRIEND_WAVE.len; the wave is also the friend's goodbye on `leave`), barista: { turn, reach, cup } | null }.
  // Both are pure functions of a beat's local time (acts.js); without them, or outside their window, nothing changes.
  const BARISTA_FACE = Math.atan2(WAYPOINTS.counter.x - cast.barista.pos.x, WAYPOINTS.counter.z - cast.barista.pos.z); // toward the visitor at the counter
  function update(t, camera = null, acts = null) {
    const act = activeAt(clip.sources, t);
    const state = {};
    for (const s of act) {
      const o = ownerOf(s.id);
      if (!o) continue;
      const rank = { steps: 1, voice: 2, machine: 2, laugh: 3, door: 1 }[s.kind] || 1;
      if (!state[o] || state[o].rank < rank) state[o] = { kind: s.kind, rank };
    }

    for (const d of defs) {
      const c = cast[d.id];
      const st = state[d.id];
      const kind = st ? st.kind : 'idle';
      let x = c.pos ? c.pos.x : 0, z = c.pos ? c.pos.z : 0, yaw = c.yaw || 0;
      let visible = true, sit = c.kind === 'seated' ? 1 : 0, speed = 0;

      if (d.id === 'walker1') {
        visible = true;
        const p = w1path(t);
        x = p.x; z = p.z;
        const a = w1path(t - 0.15), b = w1path(t + 0.15);
        const vx = b.x - a.x, vz = b.z - a.z;
        speed = Math.hypot(vx, vz) / 0.3;
        const tH = Math.min(t, W1_SIT0 - 0.05);
        const ha = w1path(tH - 0.15), hb = w1path(tH + 0.15);
        const walkYaw = Math.atan2(hb.x - ha.x, hb.z - ha.z);
        yaw = lerpAngle(walkYaw, w1SeatYaw, smooth((t - W1_SIT0) / (W1_SIT1 - W1_SIT0)));
        sit = smooth((t - W1_SIT0) / (W1_SIT1 - W1_SIT0));
      } else if (d.id === 'walker2') {
        visible = t < W2_END;
        const p = w2path(t);
        x = p.x; z = p.z;
        const a = w2path(t - 0.15), b = w2path(t + 0.15);
        const vx = b.x - a.x, vz = b.z - a.z;
        speed = Math.hypot(vx, vz) / 0.3;
        const tH = clamp(t, W2_T0 + 0.4, W2_T0 + 12.2);
        const ha = w2path(tH - 0.15), hb = w2path(tH + 0.15);
        const walkYaw = Math.atan2(hb.x - ha.x, hb.z - ha.z);
        yaw = lerpAngle(0, walkYaw, smooth((t - W2_T0) / 0.5)); // waits facing the counter (+Z)
      }

      c.root.visible = visible;
      if (!visible) { c.ind.g.visible = false; continue; }

      const seated = sit > 0.5;
      const walking = clamp(speed / 0.9, 0, 1);
      const hipY = HIP_STAND + (HIP_SEAT - HIP_STAND) * sit;
      const ph = t * 9.5;
      const bounce = walking * Math.abs(Math.sin(ph)) * 0.035;
      c.root.position.set(x, 0, z);
      c.root.rotation.y = yaw;
      c.rig.position.y = hipY + bounce;
      c.rig.rotation.z = walking * Math.sin(ph) * 0.1;
      c.legsStand.visible = !seated;
      c.legsSeat.visible = seated;
      c.legs[0].rotation.x = walking * Math.sin(ph) * 0.7;
      c.legs[1].rotation.x = -walking * Math.sin(ph) * 0.7;

      // torso breathing
      const breathe = 1 + 0.018 * Math.sin(2 * Math.PI * 0.32 * t + d.seed);
      c.torso.scale.set(1, breathe, 1);
      c.torso.position.y = seated && c.kind === 'walker' ? 0 : 0;

      // head and face
      let eyes = 'o', mouth = 'c';
      const blink = frac(t * 0.31 + d.seed * 0.37) < 0.045;
      if (blink) eyes = 'b';
      let headY = 0.7, tilt = 0, yawSway = 0, roll = 0;
      let armL = -0.12, armR = -0.12, armZ = 0;
      const seatedArm = -0.85;
      if (seated) { armL = seatedArm; armR = seatedArm; }
      const n8 = Math.floor(t * 8);
      const r = hash(n8, d.seed);
      if (kind === 'voice') {
        mouth = r < 0.22 ? 'c' : r < 0.75 ? 'o' : 'w';
        headY += 0.012 * Math.sin(2 * Math.PI * 4 * t + d.seed);
        yawSway = 0.12 * Math.sin(2 * Math.PI * 0.9 * t + d.seed);
        tilt = 0.05 * Math.sin(2 * Math.PI * 2 * t);
        const g1 = 0.35 * Math.max(0, Math.sin(2 * Math.PI * 0.8 * t + d.seed));
        const friend = d.id === 'friend'; // the cup is in his right hand, so he gestures with the left
        armR = (seated ? seatedArm : -0.3) - g1 * (friend ? 0.2 : 1.2);
        armL = (seated ? seatedArm : -0.3) - g1 * (friend ? 1.2 : 0.2);
      } else if (kind === 'laugh') {
        eyes = 'l';
        mouth = r < 0.3 ? 'o' : 'w';
        const b2s = Math.abs(Math.sin(2 * Math.PI * 3.2 * t));
        headY += 0.03 * b2s;
        tilt = -0.3 + 0.06 * Math.sin(2 * Math.PI * 6.4 * t);
        roll = 0.1 * Math.sin(2 * Math.PI * 1.6 * t);
        c.rig.position.y += 0.025 * b2s;
        armL = (seated ? -1.4 : -1.0) + 0.25 * Math.sin(2 * Math.PI * 3.2 * t);
        armR = (seated ? -1.4 : -1.0) - 0.25 * Math.sin(2 * Math.PI * 3.2 * t);
      } else if (kind === 'machine') { // barista at the grinder
        mouth = 'c';
        const sw = Math.sin(2 * Math.PI * 2.4 * t);
        armL = -1.15 + 0.3 * sw;
        armR = -1.15 - 0.3 * sw;
        headY += 0.01 * Math.abs(sw);
        tilt = 0.18 + 0.05 * sw;
      } else if (c.kind === 'barista') { // idle behind the counter, hands resting on it
        armL = -0.85; armR = -0.85;
      }
      if (d.id === 'friend') { // a sip of his coffee, only in a gap of his speech (acts.js sipStarts)
        const sip = friendSipAt(t, friendTalk, clip.duration_s);
        armR += -1.05 * sip; tilt += -0.28 * sip;
        if (sip > 0.5) mouth = 'c';
      }
      let lean = 0;
      if (d.companion) { // listens, gestures and sips; never opens the mouth, never shows the talk indicator
        const pose = companionPose(d, t);
        armL = pose.armL; armR = pose.armR;
        tilt = pose.tilt; yawSway = pose.yaw; roll = pose.roll;
        headY += pose.headDy; lean = pose.lean;
        eyes = pose.laughing ? 'l' : blink ? 'b' : 'o';
        c.rig.position.y += pose.rigDy;
      }
      c.torso.rotation.x = lean;
      if (c.kind === 'walker' && walking > 0.05) {
        const sw = Math.sin(ph);
        armL = -0.12 - 0.8 * walking * sw;
        armR = -0.12 + 0.8 * walking * sw;
        if (d.id === 'walker2') armR = -1.25 + 0.1 * walking * sw; // keeps the cup up
      }
      if (d.id === 'walker2' && walking <= 0.05) armR = -1.25; // waiting with the cup
      if (d.id === 'walker1' && sit > 0.01) {
        armL = lerpAngle(armL, seatedArm, sit); armR = lerpAngle(armR, seatedArm, sit);
      }
      let armLz = 0.12;
      const fw = d.id === 'friend' && acts && acts.friendWave;
      if (fw) { // the friend raises an arm and waves at the visitor
        const fwLen = fw.len ?? FRIEND_WAVE.len;
        const amt = fw.s < 0 || fw.s > fwLen ? 0 : waveAmount(fw.s, fwLen, fw.hold);
        if (fw.turn > 0 && fw.target) { // turns (body about 65%, head the rest) toward the visitor coming in
          const want = Math.atan2(fw.target.x - x, fw.target.z - z);
          const delta = lerpAngle(0, want - yaw, 1);
          c.root.rotation.y = yaw + 0.65 * delta * fw.turn;
          yawSway += 0.35 * delta * fw.turn;
        }
        armL += (-2.75 - armL) * amt;
        armLz += (fw.out ? -1 : 1) * amt * (0.75 + (fw.hold ? 0 : 0.3 * Math.sin(2 * Math.PI * 2.6 * fw.s)));
        eyes = 'l'; mouth = 'c';
      }
      const bh = c.kind === 'barista' && acts && acts.barista;
      if (bh) { // turns to the visitor at the counter, reaches out with a cup
        c.root.rotation.y = lerpAngle(yaw, BARISTA_FACE, bh.turn);
        armR += (-1.5 - armR) * bh.reach;
        mouth = 'o';
      }
      c.head.position.y = headY;
      c.head.rotation.set(tilt, yawSway, roll);
      c.setFace(eyes, mouth);
      c.arms[0].rotation.set(armL, 0, armLz);
      c.arms[1].rotation.set(armR, 0, -0.12);
      if (c.cupHold) c.cupHold.quaternion.copy(c.arms[1].quaternion).invert(); // the cup stays upright whatever the arm does
      if (c.handCup) c.handCup.visible = !!(bh && bh.cup);

      // sound indicator
      const ind = c.ind;
      const on = st && (kind === 'voice' || kind === 'laugh' || kind === 'machine' || kind === 'steps');
      ind.g.visible = !!on;
      if (on) placeIndicator(ind, kind, t, x, z, hipY + 0.7 + HEAD_R + 0.12, camera);
    }

    // door indicator
    const doorOn = state.door && state.door.kind === 'door';
    doorInd.g.visible = !!doorOn;
    if (doorOn) placeIndicator(doorInd, 'voice', t, doorPos.x, doorPos.z, doorPos.y, camera);
  }

  function placeIndicator(ind, kind, t, x, z, y, camera) {
    const g = ind.g;
    if (kind === 'steps') {
      g.position.set(x, 0.1, z);
      ind.arcs.forEach((a) => { a.visible = false; });
      ind.dots.forEach((d, i) => { d.visible = (Math.floor(t * 4) % 2) === i; });
    } else {
      g.position.set(x, y, z);
      ind.dots.forEach((d) => { d.visible = false; });
      ind.arcs.forEach((a, i) => {
        a.visible = true;
        const ph = frac(t * 2.2 - i * 0.2);
        a.material.opacity = 0.35 + 0.65 * (1 - ph);
        const s = 1 + 0.12 * ph;
        a.scale.set(s, s, 1);
      });
    }
    if (camera) g.quaternion.copy(camera.quaternion);
    else g.quaternion.identity();
    tmpV.set(0, 0, 0);
  }

  update(0);
  const byId = cast;
  return { group, update, byId };
}
