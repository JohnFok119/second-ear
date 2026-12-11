// The first-person hand of the story walk. Modes (setMode): 'phone' (the wait beat), 'wave' (the enter beat: the hand raised,
// waving back at the friend), 'cup' (the coffee beat: a takeaway cup held low on the right), 'none'.
// The hand is a ball hand like the café people's: one skin ball on a sleeve arm, no fingers, in every mode. In the phone mode the
// ball sits behind a phone, lower right of the view, showing past its right and bottom edges; the screen is an abstract
// scrolling feed of coloured blocks that moves by itself, no real app. Original art in the café people's round style (capsules
// and spheres, same skin tones). Parented to the camera, so it follows every look.
// The message thread at the door (setThread): the phone comes up toward the face, squared to the view, its screen becomes a
// plain chat screen (a header, an empty thread area, a keyboard in the lower part) in place of the feed. The words are NOT on the
// texture: the pixel pass leaves the raised screen about 67 pixels wide on a desktop and 42 on a phone, too few for a sentence
// (stills of the try in docs/research/story-walk/c20/). storyui.js draws them as a DOM thread over threadRect().
// update(dt) is the only thing that moves the feed (its own small clock), so a still capture shows a fixed, natural pose.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (p) => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };

// ---------- the hand as pure geometry (scripts/check_hand.mjs reads it): capsules (a to b, radius r) and ellipsoids ----------
// Phone space: the phone is a box x +-HX, y +-HY, z +-HZ (body 0.009 deep, the screen plane just proud of it). The ball hand
// rides OUTSIDE that box; the cup is a cone (radius CUP.r0 at its base, CUP.r1 at its top, height CUP.h, axis y) with a lid.
export const PHONE_BOX = { hx: 0.0405, hy: 0.0805, hz: 0.0052 };
export const PHONE_SCREEN = { hx: 0.035, hy: 0.071 }; // the lit screen: half width and half height, centred on the phone
export const CUP = { r0: 0.034, r1: 0.045, h: 0.12, lidR: 0.05, lidY0: 0.06, lidY1: 0.076 };
export const HAND_R = 0.05; // the ball hand's radius, metres (the same ball in every mode)
const PERIOD = 2.4; // the feed moves one step every 2.4 s
// The message thread covers the screen from this share of its height (from the bottom) to the top; the chat screen's keyboard
// fills the part below.
export const THREAD_FROM = 0.4;
const RAISE_S = 0.35; // seconds for the phone to come up to the face, and to go back down

// the feed's step at clock seconds: how far through the period it is (the step eases over the first 22%)
export function feedPhase(clock) {
  const ph = (clock % PERIOD) / PERIOD;
  return { ph };
}

// every part of the hand: one skin ball (the ellipsoid 'hand') on a sleeve arm (the capsule 'arm', its far end below the view and
// its near end at the ball's centre), like the café people. Static: it does not depend on a clock.
//  phone: in the phone's local space. The ball is behind the phone, showing past its right edge and under its bottom edge.
//  cup:   in the cup's local space (axis y). The ball is on the cup's right, a little toward the viewer, touching it.
//  wave:  in the wave pivot's space. The ball is above the pivot, the arm comes up from below.
const HAND = {
  phone: { c: [0.028, -0.062, -(PHONE_BOX.hz + HAND_R + 0.001)], a: [0.14, -0.46, -0.08] },
  cup: { c: [0.09, -0.012, 0.012], a: [0.15, -0.46, 0.09] },
  wave: { c: [0, 0.07, 0], a: [0, -0.55, -0.01] },
};
export function handPose(mode) {
  const h = Object.hasOwn(HAND, mode) ? HAND[mode] : null;
  if (!h) return { caps: [], ells: [] };
  return {
    caps: [{ name: 'arm', tone: 'sleeve', a: h.a.slice(), b: h.c.slice(), r: 0.04 }],
    ells: [{ name: 'hand', tone: 'lit', c: h.c.slice(), half: [HAND_R, HAND_R, HAND_R] }],
  };
}

const CHAT_BG = '#f4efe6'; // the chat screen's paper

export function createPhoneHand(THREE, camera, opts = {}) {
  const skin = opts.skin ?? 0xe8b894, sleeve = opts.sleeve ?? 0x4f6f94;
  const group = new THREE.Group();
  group.name = 'phone-hand';
  group.visible = false;
  // Basic (unlit) materials, so the hand reads the same on the street and in the café
  const tone = (hex, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), fog: false });
  const skinLit = tone(skin, 1.0), sleeveMat = tone(sleeve, 0.9);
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

  // ---------- hand: built from handPose('phone'): the ball behind the phone, past its right and bottom edges ----------
  const hand = new THREE.Group();
  const toneOf = { lit: skinLit, sleeve: sleeveMat };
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
  let clock = 0.35; // starts in the middle of a step of the feed, a natural pose for a still
  { const hp = handPose('phone'), hl = makeLimbs(hp, hand); placeLimbs(hl, hp); } // static: placed once
  phone.add(hand);

  // ---------- wave: the ball hand raised, swinging about a pivot below the ball ----------
  const waveG = new THREE.Group();   // placed low right; its pivot is the wave pivot
  const wavePivot = new THREE.Group();
  waveG.add(wavePivot);
  { const wp = handPose('wave'), wl = makeLimbs(wp, wavePivot); placeLimbs(wl, wp); }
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
  { const cp = handPose('cup'), cl = makeLimbs(cp, cupG); placeLimbs(cl, cp); }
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

  // ---------- motion: the feed moves by itself, one step every 2.4 s, easing out ----------
  let feed = 0;     // feed position in screen-heights (the canvas holds two)
  let lastSwipe = -1;
  function pose() {
    const { ph } = feedPhase(clock);
    const n = Math.floor(clock / PERIOD);
    const swipeEase = ph < 0.22 ? smooth(ph / 0.22) : 1;
    feed = (n + swipeEase) * 0.42;                          // each step moves the feed 0.42 of a screen
    tex.offset.y = (((-feed * 0.5) % 1) + 1) % 1; // the picture moves up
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
    // null until the phone is fully raised (it is still coming up before that).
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
    setClock(s) { clock = s; pose(); }, // stills only (?handclock=): freeze the feed at a chosen phase
  };
}
