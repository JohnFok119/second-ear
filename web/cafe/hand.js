// The first-person hand of the story walk. Modes (setMode): 'phone' (the wait beat), 'wave' (the enter beat: an open hand
// raised, waving back at the friend), 'cup' (the coffee beat: a takeaway cup held low on the right), 'none'.
// The phone mode: ONE right hand holding a phone, lower right of the view (fingertips round its left edge, thumb from the right
// edge scrolling a feed). Original art in the café people's round style (capsules and spheres, same skin tones); the screen is an
// abstract scrolling feed of coloured blocks, no real app. Parented to the camera, so it follows every look.
// The message thread at the door (setThread): the phone comes up toward the face, squared to the view, its screen becomes a
// plain chat screen (a header, an empty thread area, a keyboard under the thumb) and the thumb rests. The words are NOT on the
// texture: the pixel pass leaves the raised screen about 67 pixels wide on a desktop and 42 on a phone, too few for a sentence
// (stills of the try in docs/research/story-walk/c20/). storyui.js draws them as a DOM thread over threadRect().
// update(dt) is the only thing that moves it (its own small clock), so a still capture shows a fixed, natural pose.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (p) => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };

// ---------- the hand as pure geometry (scripts/check_hand.mjs reads it): capsules (a to b, radius r) and ellipsoids ----------
// Phone space: the phone is a box x +-HX, y +-HY, z +-HZ (body 0.009 deep, the screen plane just proud of it). The fingers and the
// thumb ride OUTSIDE that box; the cup is a cone (radius CUP.r0 at its base, CUP.r1 at its top, height CUP.h, axis y) with a lid.
export const PHONE_BOX = { hx: 0.0405, hy: 0.0805, hz: 0.0052 };
export const PHONE_SCREEN = { hx: 0.035, hy: 0.071 }; // the lit screen: half width and half height, centred on the phone
export const CUP = { r0: 0.034, r1: 0.045, h: 0.12, lidR: 0.05, lidY0: 0.06, lidY1: 0.076 };
const cupR = (y) => CUP.r0 + (CUP.r1 - CUP.r0) * (y + CUP.h / 2) / CUP.h;
const PERIOD = 2.4; // a flick of the thumb every 2.4 s
const FR = 0.0095, FD = 0.0108; // finger radius; distance of a finger centre line from the phone's outline
export const THUMB = { l1: 0.031, l2: 0.023, rRoot: 0.0125, rBase: 0.0115, rTip: 0.0105 }; // phone thumb: bone lengths and radii
// The message thread covers the screen from this share of its height (from the bottom) to the top. The resting thumb stays
// under it (check_hand.mjs); the keyboard of the chat screen fills the part below.
export const THREAD_FROM = 0.4;
const RAISE_S = 0.35; // seconds for the phone to come up to the face, and to go back down

// the thumb flick at clock seconds: how far through the flick (k) and how far up the screen the thumb is (lift)
export function thumbPhase(clock) {
  const ph = (clock % PERIOD) / PERIOD;
  const k = ph < 0.22 ? smooth(ph / 0.22) : 1 - smooth((ph - 0.22) / 0.2);
  return { ph, k, lift: k };
}

// every part of the hand at clock seconds. All three are a RIGHT hand seen by its owner (x right, y up, z toward the viewer):
//  phone: in the phone's local space. The palm is behind the phone, the four fingertips wrap round the LEFT edge (index highest),
//         the thumb comes from the RIGHT edge (base at the lower right corner) and flicks up the screen; the heel and wrist leave below.
//  cup:   in the cup's local space (axis y). The palm is on the cup's right, the thumb wraps the near side (pointing left), the four
//         fingers wrap the far side and show their tips past the left edge; the back of the hand faces right.
//  wave:  in the wrist pivot's space. Palm to the front, so the viewer sees the BACK of the hand: the thumb is on the LEFT, fingers up,
//         nails and knuckles on the viewer's side (without them the flat shape read as a palm).
// `calm` (0..1, phone only): 1 = the thumb rests low on the screen and does not flick (the phone is raised, a message thread is open).
export function handPose(mode, clock = 0, calm = 0) {
  const caps = [], ells = [];
  const cap = (name, tone, a, b, r) => caps.push({ name, tone, a, b, r });
  if (mode === 'phone') {
    const k = thumbPhase(clock).k * (1 - clamp(calm, 0, 1));
    const zBack = -(PHONE_BOX.hz + FD), xEdge = PHONE_BOX.hx + FD;
    const fy = [0.040, 0.014, -0.012, -0.036];        // finger rows, index (nearest the thumb) highest
    const fr = [0.0095, 0.0100, 0.0095, 0.0085];       // finger radii
    const fz = [0.0035, 0.0065, 0.0045, 0.0010];       // how far each tip curls over onto the front: the middle finger is longest
    for (let i = 0; i < 4; i++) { // fingers: along the back from the right, round the LEFT edge, the tip beside the edge
      cap(`finger${i} back`, 'shade', [0.0, fy[i], zBack], [-xEdge, fy[i], zBack], fr[i]);
      cap(`finger${i} tip`, 'lit', [-xEdge, fy[i], zBack], [-xEdge, fy[i], fz[i]], fr[i]);
    }
    // thumb: from behind the lower right corner, round the right edge, across the lower half of the screen (always above it).
    // Two bones of FIXED length (THUMB.l1, THUMB.l2) swing about the knuckle like a wiper: bent and pointing left at rest,
    // straighter and pointing up at the top of the flick, where its tip stops just under mid screen (check_hand: never past 55%).
    const wob = 0.004 * Math.sin(clock * 3);
    const rad = Math.PI / 180, a1 = (140 - 10 * k) * rad, a2 = (168 - 30 * k) * rad;
    const knuckle = [0.0525, -0.062 + 0.014 * k + wob, 0.0175];
    const j1 = [knuckle[0] + THUMB.l1 * Math.cos(a1), knuckle[1] + THUMB.l1 * Math.sin(a1), 0.0175];
    const tipEnd = [j1[0] + THUMB.l2 * Math.cos(a2), j1[1] + THUMB.l2 * Math.sin(a2), 0.0165];
    cap('thumb root', 'lit', [0.064, -0.100, -0.020], knuckle, THUMB.rRoot);
    cap('thumb base', 'lit', knuckle, j1, THUMB.rBase);
    cap('thumb tip', 'lit', j1, tipEnd, THUMB.rTip);
    ells.push({ name: 'palm', tone: 'shade', c: [-0.002, -0.022, -PHONE_BOX.hz - 0.0275 - 0.0008], half: [0.038, 0.052, 0.0275] });
    cap('wrist', 'shade', [0.025, -0.07, -0.04], [0.06, -0.15, -0.045], 0.03);
    cap('arm', 'sleeve', [0.06, -0.15, -0.045], [0.14, -0.46, -0.08], 0.045);
  } else if (mode === 'cup') {
    const dth = (35 * Math.PI) / 180;
    const endDeg = [168, 178, 172, 158];                 // how far round the far side each finger reaches (the middle one is longest)
    const rfs = [0.0105, 0.011, 0.0105, 0.0095];
    for (let i = 0; i < 4; i++) { // fingers wrap the FAR side of the cup, from the palm on its right to the left, outside the cone
      const y = 0.03 - i * 0.022, rf = rfs[i];
      const rho = (cupR(y + rf) + rf + 0.0008) / Math.cos(dth / 2);
      const ths = [];
      for (let th = 0; th < (endDeg[i] * Math.PI) / 180 - 1e-6; th += dth) ths.push(th);
      ths.push((endDeg[i] * Math.PI) / 180);
      for (let j = 0; j + 1 < ths.length; j++) {
        const p = (th) => [rho * Math.cos(th), y, -rho * Math.sin(th)];
        cap(`finger${i} ${j}`, j + 2 === ths.length ? 'lit' : 'shade', p(ths[j]), p(ths[j + 1]), rf);
      }
    }
    // thumb: from the palm across the NEAR side, pointing left
    cap('thumb base', 'lit', [0.062, -0.018, 0.028], [0.034, -0.004, 0.045], 0.0125);
    cap('thumb tip', 'lit', [0.034, -0.004, 0.045], [0.004, 0.004, 0.0545], 0.0115);
    ells.push({ name: 'palm', tone: 'shade', c: [0.0675, -0.01, -0.012], half: [0.0275, 0.06, 0.045] });
    cap('wrist', 'shade', [0.085, -0.072, 0.0], [0.1, -0.15, 0.03], 0.03);
    cap('arm', 'sleeve', [0.1, -0.15, 0.03], [0.15, -0.46, 0.09], 0.045);
  } else if (mode === 'wave') {
    // the BACK of a right hand: thumb on the left, then index, middle, ring, little finger going right
    const fx = [-0.027, -0.009, 0.009, 0.027], ang = [-0.34, -0.12, 0.1, 0.3], len = [0.046, 0.057, 0.051, 0.040];
    for (let i = 0; i < 4; i++) {
      const a = [fx[i], 0.116, 0];
      cap(`finger${i}`, 'lit', a, [a[0] + Math.sin(ang[i]) * len[i], a[1] + Math.cos(ang[i]) * len[i], 0], 0.0095);
    }
    cap('thumb', 'lit', [-0.039, 0.0757, 0.004], [-0.065, 0.0943, 0.004], 0.0125);
    ells.push({ name: 'palm', tone: 'lit', c: [0, 0.07, 0], half: [0.045, 0.0495, 0.0225] });
    // what only the BACK of a hand has, on the viewer's side (z +): a nail on every fingertip and the thumb, a knuckle at every finger root
    for (let i = 0; i < 4; i++) {
      const tip = [fx[i] + Math.sin(ang[i]) * len[i], 0.116 + Math.cos(ang[i]) * len[i]];
      ells.push({ name: `nail${i}`, tone: 'nail', c: [tip[0] - Math.sin(ang[i]) * 0.002, tip[1] - Math.cos(ang[i]) * 0.002, 0.0072], half: [0.0064, 0.0082, 0.004] });
      ells.push({ name: `knuckle${i}`, tone: 'shade', c: [fx[i], 0.113, 0.0085], half: [0.0082, 0.0068, 0.0062] });
    }
    ells.push({ name: 'nail thumb', tone: 'nail', c: [-0.0625, 0.0925, 0.0135], half: [0.0072, 0.0072, 0.004] });
    cap('wrist', 'shade', [0, -0.03, -0.004], [0, 0.03, -0.004], 0.027);
    cap('arm', 'sleeve', [0, -0.55, -0.01], [0, -0.05, -0.01], 0.04);
  }
  return { caps, ells };
}

const CHAT_BG = '#f4efe6'; // the chat screen's paper

export function createPhoneHand(THREE, camera, opts = {}) {
  const skin = opts.skin ?? 0xe8b894, sleeve = opts.sleeve ?? 0x4f6f94;
  const group = new THREE.Group();
  group.name = 'phone-hand';
  group.visible = false;
  // Basic (unlit) materials with two tones each, so the hand reads the same on the street and in the café
  const tone = (hex, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), fog: false });
  const skinLit = tone(skin, 1.0), skinShade = tone(skin, 0.78), sleeveMat = tone(sleeve, 0.9);
  const body = tone(0x1f232b), rim = tone(0x3a404c);

  // ---------- the feed: one tall canvas, abstract cards; its texture scrolls (seamless every 256 px) ----------
  const W = 128, H = 512;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, W, H);
  const card = (y, hue, tall) => {
    g.fillStyle = '#ffffff'; g.fillRect(4, y, W - 8, tall);
    g.fillStyle = hue; g.beginPath(); g.arc(16, y + 12, 7, 0, Math.PI * 2); g.fill();          // round avatar
    g.fillStyle = '#c9c2b4'; g.fillRect(28, y + 7, 50, 4); g.fillRect(28, y + 15, 30, 3);          // name lines
    g.fillStyle = hue; g.globalAlpha = 0.85; g.fillRect(8, y + 26, W - 16, tall - 54); g.globalAlpha = 1; // picture block
    g.fillStyle = '#d8d1c3'; g.fillRect(8, y + tall - 22, W - 30, 3); g.fillRect(8, y + tall - 14, W - 52, 3); // caption lines
    g.fillStyle = '#e07a5f'; g.beginPath(); g.arc(W - 14, y + tall - 12, 4, 0, Math.PI * 2); g.fill(); // like dot
  };
  card(0, '#5b9bd5', 128); card(128, '#e0a458', 128); card(256, '#7bb274', 128); card(384, '#b07aa1', 128);
  g.fillStyle = '#ece6da'; for (let y = 124; y < H; y += 128) g.fillRect(0, y, W, 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.5); // the screen shows half the feed at a time
  tex.magFilter = THREE.NearestFilter;

  // ---------- the chat screen (a message thread is open): header, empty thread area, input bar and keyboard; no words ----------
  const CW = 128, CH = 256;
  const ccv = document.createElement('canvas');
  ccv.width = CW; ccv.height = CH;
  {
    const c = ccv.getContext('2d');
    const cut = Math.round(CH * (1 - THREAD_FROM)); // the DOM thread covers the canvas above this row
    c.fillStyle = CHAT_BG; c.fillRect(0, 0, CW, CH);
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, CW, 30);                                             // header bar
    c.fillStyle = '#e0a458'; c.beginPath(); c.arc(18, 15, 9, 0, Math.PI * 2); c.fill();           // the friend's round picture
    c.fillStyle = '#c9c2b4'; c.fillRect(34, 11, 40, 7);                                            // the name, as a block
    c.fillStyle = '#ffffff'; c.fillRect(6, cut + 4, CW - 34, 18);                                  // input bar
    c.fillStyle = '#2f6b62'; c.beginPath(); c.arc(CW - 15, cut + 13, 9, 0, Math.PI * 2); c.fill(); // send button
    c.fillStyle = '#d8d1c3'; c.fillRect(0, cut + 28, CW, CH - cut - 28);                           // keyboard tray
    c.fillStyle = '#ffffff';
    for (let row = 0; row < 3; row++) for (let col = 0; col < 7 - (row % 2); col++) c.fillRect(5 + (row % 2) * 9 + col * 17, cut + 34 + row * 20, 13, 15);
    c.fillRect(30, cut + 34 + 60, 68, 11);                                                         // space bar
  }
  const chatTex = new THREE.CanvasTexture(ccv);
  chatTex.colorSpace = THREE.SRGBColorSpace;
  chatTex.magFilter = THREE.NearestFilter;

  // ---------- phone ----------
  const phone = new THREE.Group();
  const PW = 0.078, PH = 0.158, PD = 0.009;
  phone.add(new THREE.Mesh(new THREE.BoxGeometry(PW, PH, PD), body));
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.003, PH + 0.003, PD * 0.6), rim);
  phone.add(bezel);
  const SCREEN_Z = PD / 2 + 0.0006;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(PHONE_SCREEN.hx * 2, PHONE_SCREEN.hy * 2), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
  screen.position.z = SCREEN_Z;
  const chatScreen = new THREE.Mesh(screen.geometry, new THREE.MeshBasicMaterial({ map: chatTex, fog: false }));
  chatScreen.position.z = SCREEN_Z;
  chatScreen.visible = false;
  phone.add(screen, chatScreen);

  // ---------- hand: built from handPose('phone', clock): fingers round the right edge, the thumb over the screen ----------
  const hand = new THREE.Group();
  const nailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(skin).lerp(new THREE.Color(0xfff3ea), 0.5), fog: false });
  const toneOf = { lit: skinLit, shade: skinShade, sleeve: sleeveMat, nail: nailMat };
  const Y = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), vd = new THREE.Vector3();
  const makeLimbs = (pose, parent) => {
    const caps = pose.caps.map((c) => {
      const m = toneOf[c.tone];
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, 1, 10), m);
      const e1 = new THREE.Mesh(new THREE.SphereGeometry(c.r, 10, 8), m), e2 = new THREE.Mesh(new THREE.SphereGeometry(c.r, 10, 8), m);
      parent.add(cyl, e1, e2);
      return { cyl, e1, e2 };
    });
    const ells = pose.ells.map((e) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), toneOf[e.tone]);
      parent.add(m);
      return m;
    });
    return { caps, ells };
  };
  const placeLimbs = (limbs, pose) => {
    pose.caps.forEach((c, i) => {
      const { cyl, e1, e2 } = limbs.caps[i];
      va.fromArray(c.a); vb.fromArray(c.b); vd.subVectors(vb, va);
      const len = vd.length();
      e1.position.copy(va); e2.position.copy(vb);
      cyl.position.addVectors(va, vb).multiplyScalar(0.5);
      cyl.scale.y = Math.max(len, 1e-5);
      if (len > 1e-6) cyl.quaternion.setFromUnitVectors(Y, vd.multiplyScalar(1 / len));
    });
    pose.ells.forEach((e, i) => { limbs.ells[i].position.fromArray(e.c); limbs.ells[i].scale.fromArray(e.half); });
  };
  let clock = 0.35; // starts in the middle of a flick, a natural pose for a still
  const handLimbs = makeLimbs(handPose('phone', clock), hand);
  placeLimbs(handLimbs, handPose('phone', clock));
  phone.add(hand);

  // ---------- wave: an open right hand raised, palm to the front, pivoting at the wrist ----------
  const waveG = new THREE.Group();   // placed low right; its pivot is the wrist
  const wavePivot = new THREE.Group();
  waveG.add(wavePivot);
  { const wp = handPose('wave', 0), wl = makeLimbs(wp, wavePivot); placeLimbs(wl, wp); }
  waveG.position.set(0.2, -0.2, -0.4);
  waveG.scale.setScalar(0.9);
  group.add(waveG);

  // ---------- cup: a takeaway cup (white, a green band, a brown lid) in a closed hand ----------
  const cupG = new THREE.Group();
  {
    const cupMat = tone(0xf3ead6), bandMat = tone(0x2f6b62), lidMat = tone(0x7a4426), lidTop = tone(0x93593a);
    const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.034, 0.12, 14), cupMat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0425, 0.0385, 0.04, 14), bandMat);
    band.position.y = -0.005;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.016, 14), lidMat);
    lid.position.y = 0.068;
    const lidCap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.012, 14), lidTop);
    lidCap.position.y = 0.08;
    cupG.add(cb, band, lid, lidCap);
  }
  { const cp = handPose('cup', 0), cl = makeLimbs(cp, cupG); placeLimbs(cl, cp); }
  cupG.position.set(0.17, -0.14, -0.4);
  cupG.scale.setScalar(0.95);
  cupG.rotation.set(-0.18, 0.25, -0.08);
  group.add(cupG);

  // Two poses of the phone, blended by `raise` (0..1). LOW: held low on the right, its top tipped away and turned a little toward
  // the face (the scrolling feed). UP: raised in front of the face and squared to the view, so the DOM thread (a plain rectangle)
  // sits on its screen; its distance is set so the screen is 42% of the view's height and never narrower than about 165 px.
  const LOW = { pos: [0.15, -0.165, -0.4], rot: [-0.42, -0.2, 0.1] };
  const UP = { pos: [0.06, -0.03, -0.24], rot: [-0.05, -0.05, 0] };
  let raise = 0, raiseT = 0, threadOn = false;
  const mix = (a, b, f) => a + (b - a) * f;
  function placePhone() {
    phone.position.set(mix(LOW.pos[0], UP.pos[0], raise), mix(LOW.pos[1], UP.pos[1], raise), mix(LOW.pos[2], UP.pos[2], raise));
    phone.rotation.set(mix(LOW.rot[0], UP.rot[0], raise), mix(LOW.rot[1], UP.rot[1], raise), mix(LOW.rot[2], UP.rot[2], raise));
    phone.updateMatrix();
  }
  placePhone();
  group.add(phone);
  camera.add(group);
  // keep the hand inside a narrow (portrait) view: 30% of the half-width at the phone's distance, never further than 0.15 m
  let lastAspect = 0, lastFov = 0, lastViewH = 0, viewH = 800, xs = 1;
  const waveX = waveG.position.x, cupX = cupG.position.x;
  function layout() {
    if (camera.aspect === lastAspect && camera.fov === lastFov && viewH === lastViewH) return;
    lastAspect = camera.aspect; lastFov = camera.fov; lastViewH = viewH;
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const halfW = 0.4 * tanV * camera.aspect;
    LOW.pos[0] = Math.min(0.15, 0.3 * halfW);
    xs = Math.min(1, (0.3 * halfW) / 0.15);
    waveG.position.x = waveX * xs; cupG.position.x = cupX * xs;
    const share = clamp(335 / viewH, 0.42, 0.8);                 // the screen's share of the view's height when raised
    const d = PHONE_SCREEN.hy / (tanV * share);
    const upHalfW = d * tanV * camera.aspect;
    UP.pos[0] = Math.min(0.24 * upHalfW, 0.92 * upHalfW - PHONE_BOX.hx - 0.004); // right of the centre, the whole phone inside the view
    UP.pos[1] = -0.12 * d * tanV;                                                // a little under the centre
    UP.pos[2] = -d;
    placePhone();
  }

  // ---------- wave and cup: pure functions of s (seconds into the act), so a still shows a fixed pose ----------
  let mode = 'none';
  function posePhoneless(m, s, hold) {
    if (m === 'wave') {
      const len = 1.5;
      const amt = hold ? 1 : smooth(s / 0.3) * (1 - smooth((s - (len - 0.3)) / 0.3));
      waveG.position.y = -0.2 - 0.3 * (1 - amt);                          // rises from below the view
      wavePivot.rotation.z = hold ? -0.12 : -0.12 + 0.34 * Math.sin(2 * Math.PI * 2.6 * s);
      wavePivot.rotation.y = hold ? 0 : 0.12 * Math.sin(2 * Math.PI * 2.6 * s + 1);
    } else if (m === 'cup') {
      const k = hold ? 1 : smooth(s / 0.55);
      cupG.position.y = -0.14 - 0.3 * (1 - k);                            // lifts into view from below
      cupG.rotation.z = -0.08 + (hold ? 0 : 0.03 * Math.sin(s * 1.7));
    }
  }

  // ---------- motion: a flick of the thumb every 2.4 s; the feed follows it, easing out ----------
  let feed = 0;     // feed position in screen-heights (the canvas holds two)
  let lastSwipe = -1;
  function pose() {
    const { ph } = thumbPhase(clock);
    const hp = handPose('phone', clock, raise);
    placeLimbs(handLimbs, hp);
    const n = Math.floor(clock / PERIOD);
    const swipeEase = ph < 0.22 ? smooth(ph / 0.22) : 1;
    feed = (n + swipeEase) * 0.42;                          // each flick moves the feed 0.42 of a screen
    tex.offset.y = (((-feed * 0.5) % 1) + 1) % 1; // the picture moves up as the thumb flicks up
    lastSwipe = n;
  }
  pose();

  const setMode = (m, s = 0, hold = false) => {
    mode = m;
    // away from the phone: it goes back to its low pose and its feed at once, so the next visit to the door does not open
    // on a raised phone gliding down (update() only moves it in phone mode)
    if (m !== 'phone' && (raiseT !== 0 || threadOn)) {
      threadOn = false; screen.visible = true; chatScreen.visible = false;
      raiseT = 0; raise = 0;
      placePhone(); pose();
    }
    group.visible = m !== 'none';
    phone.visible = m === 'phone';
    waveG.visible = m === 'wave';
    cupG.visible = m === 'cup';
    if (m === 'none') return;
    layout();
    posePhoneless(m, s, hold);
  };

  return {
    group,
    setMode,
    get mode() { return mode; },
    setVisible(on) { setMode(on ? 'phone' : 'none'); },
    // viewHeight: the stage's height in CSS pixels (sizes the raised phone)
    update(dt = 0, viewHeight = 0) {
      if (!group.visible || mode !== 'phone') return;
      if (viewHeight > 0) viewH = viewHeight;
      layout();
      if (dt <= 0) return;
      clock += dt;
      const goal = threadOn ? 1 : 0;
      if (raiseT !== goal) {
        raiseT = clamp(raiseT + (threadOn ? dt : -dt) / RAISE_S, 0, 1);
        raise = smooth(raiseT);
        placePhone();
      }
      pose();
    },
    // The message thread at the door: on = the phone comes up and shows the chat screen; off = back down to the feed.
    // snap: no glide (stills, reduced motion, a paused story).
    setThread(on, snap = false) {
      on = !!on;
      if (on !== threadOn) { threadOn = on; screen.visible = !on; chatScreen.visible = on; }
      if (snap && raiseT !== (on ? 1 : 0)) { raiseT = on ? 1 : 0; raise = raiseT; layout(); placePhone(); pose(); }
    },
    // Where the DOM thread goes: the screen's part above THREAD_FROM, in pixels of a w x h stage ({ x, y, w, h }).
    // null until the phone is fully raised (the thumb is still on its way down before that).
    threadRect(w, h) {
      if (!group.visible || mode !== 'phone' || !threadOn || raiseT < 1) return null;
      const y0 = -PHONE_SCREEN.hy + 2 * PHONE_SCREEN.hy * THREAD_FROM;
      let left = -Infinity, right = Infinity, top = -Infinity, bottom = Infinity;
      for (const [x, y] of [[-PHONE_SCREEN.hx, y0], [PHONE_SCREEN.hx, y0], [-PHONE_SCREEN.hx, PHONE_SCREEN.hy], [PHONE_SCREEN.hx, PHONE_SCREEN.hy]]) {
        va.set(x, y, SCREEN_Z).applyMatrix4(phone.matrix).applyMatrix4(camera.projectionMatrix); // the phone hangs off the camera: its matrix is camera space
        const px = (va.x * 0.5 + 0.5) * w, py = (-va.y * 0.5 + 0.5) * h;
        if (x < 0) left = Math.max(left, px); else right = Math.min(right, px);
        if (y > y0) top = Math.max(top, py); else bottom = Math.min(bottom, py);
      }
      return { x: left, y: top, w: right - left, h: bottom - top };
    },
    get raise() { return raise; },
    get lastSwipe() { return lastSwipe; },
    setClock(s) { clock = s; pose(); }, // stills only (?handclock=): freeze the thumb at a chosen phase
  };
}
