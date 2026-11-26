// The first-person hand of the story walk. Modes (setMode): 'phone' (the wait beat), 'wave' (the enter beat: an open hand
// raised, waving back at the friend), 'cup' (the coffee beat: a takeaway cup held low on the right), 'none'.
// The phone mode: a right hand holding a phone, lower right of the view, thumb scrolling a
// feed. Original art in the café people's round style (capsules and spheres, same skin tones); the screen is an
// abstract scrolling feed of coloured blocks, no real app. Parented to the camera, so it follows every look.
// update(dt) is the only thing that moves it (its own small clock), so a still capture shows a fixed, natural pose.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (p) => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };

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

  // ---------- phone ----------
  const phone = new THREE.Group();
  const PW = 0.078, PH = 0.158, PD = 0.009;
  phone.add(new THREE.Mesh(new THREE.BoxGeometry(PW, PH, PD), body));
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.003, PH + 0.003, PD * 0.6), rim);
  phone.add(bezel);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(PW - 0.008, PH - 0.016), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
  screen.position.z = PD / 2 + 0.0006;
  phone.add(screen);

  // ---------- hand: palm behind the phone, four fingers curling round its right edge, the thumb on the screen ----------
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), skinShade);
  palm.scale.set(1.15, 1.3, 0.55);
  palm.position.set(0.012, -0.045, -PD / 2 - 0.016);
  hand.add(palm);
  for (let i = 0; i < 4; i++) { // fingers wrap the right edge: a capsule behind the phone and a tip showing in front of the edge
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.022, 3, 8), skinLit);
    f.rotation.z = Math.PI / 2;
    f.position.set(PW / 2 + 0.012, 0.045 - i * 0.026, 0);
    hand.add(f);
    const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.03, 3, 8), skinShade);
    back.rotation.z = Math.PI / 2;
    back.position.set(PW / 2 - 0.012, 0.045 - i * 0.026, -PD / 2 - 0.008);
    hand.add(back);
  }
  const thumb = new THREE.Group(); // pivots at the base of the thumb, low on the left of the phone
  const thumbBase = new THREE.Vector3(-PW / 2 - 0.004, -0.06, PD / 2 + 0.006);
  thumb.position.copy(thumbBase);
  const t1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.03, 3, 8), skinLit);
  t1.position.set(0.016, 0.017, 0.004);
  t1.rotation.z = -0.6;
  thumb.add(t1);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 10, 8), skinLit);
  tip.position.set(0.03, 0.036, 0.008);
  thumb.add(tip);
  hand.add(thumb);
  // wrist and sleeve, running down off the bottom of the view
  const wrist = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.09, 4, 10), skinShade);
  wrist.position.set(0.026, -0.14, -PD / 2 - 0.03);
  wrist.rotation.z = 0.12;
  hand.add(wrist);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.34, 4, 10), sleeveMat);
  arm.position.set(0.045, -0.31, -PD / 2 - 0.05);
  arm.rotation.z = 0.18;
  hand.add(arm);
  phone.add(hand);

  // ---------- wave: an open right hand raised, palm to the front, pivoting at the wrist ----------
  const waveG = new THREE.Group();   // placed low right; its pivot is the wrist
  const wavePivot = new THREE.Group();
  waveG.add(wavePivot);
  {
    const palmW = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), skinLit);
    palmW.scale.set(1.0, 1.1, 0.5);
    palmW.position.set(0, 0.07, 0);
    wavePivot.add(palmW);
    const fingerAng = [0.34, 0.12, -0.1, -0.3]; // fanned: index to little finger
    fingerAng.forEach((a, i) => {
      const fx = 0.027 - i * 0.018;
      const len = i === 0 || i === 3 ? 0.04 : 0.05;
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, len, 3, 8), skinLit);
      f.position.set(fx + Math.sin(a) * 0.05, 0.12 + Math.cos(a) * len * 0.8, 0);
      f.rotation.z = -a;
      wavePivot.add(f);
    });
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.032, 3, 8), skinLit);
    th.position.set(0.052, 0.085, 0.004);
    th.rotation.z = -0.95;
    wavePivot.add(th);
    const wr = new THREE.Mesh(new THREE.CapsuleGeometry(0.027, 0.06, 4, 10), skinShade);
    wr.position.set(0, 0.0, -0.004);
    wavePivot.add(wr);
    const sl = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.5, 4, 10), sleeveMat);
    sl.position.set(0, -0.3, -0.01);
    wavePivot.add(sl);
  }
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
    for (let i = 0; i < 4; i++) { // fingers round the cup, tips on the front
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.02, 3, 8), skinLit);
      f.position.set(-0.03 + i * 0.02, -0.02 - 0.012 * i, 0.04);
      f.rotation.z = Math.PI / 2 + 0.3;
      cupG.add(f);
    }
    const palmC = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), skinShade);
    palmC.scale.set(1.0, 1.0, 0.6);
    palmC.position.set(0.012, -0.04, -0.03);
    cupG.add(palmC);
    const thC = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.03, 3, 8), skinLit);
    thC.position.set(0.045, 0.0, 0.03);
    thC.rotation.z = -0.5;
    cupG.add(thC);
    const wrC = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.09, 4, 10), skinShade);
    wrC.position.set(0.045, -0.13, -0.045);
    wrC.rotation.z = 0.35;
    cupG.add(wrC);
    const slC = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.4, 4, 10), sleeveMat);
    slC.position.set(0.085, -0.34, -0.06);
    slC.rotation.z = 0.35;
    cupG.add(slC);
  }
  cupG.position.set(0.17, -0.14, -0.4);
  cupG.scale.setScalar(0.95);
  cupG.rotation.set(-0.18, 0.25, -0.08);
  group.add(cupG);

  // the phone is held low on the right, its top tipped away and turned a little toward the face
  phone.position.set(0.15, -0.19, -0.4);
  phone.rotation.set(-0.42, -0.2, 0.1);
  group.add(phone);
  camera.add(group);
  // keep the hand inside a narrow (portrait) view: 30% of the half-width at the phone's distance, never further than 0.15 m
  let lastAspect = 0, lastFov = 0, xs = 1;
  const waveX = waveG.position.x, cupX = cupG.position.x;
  function layout() {
    if (camera.aspect === lastAspect && camera.fov === lastFov) return;
    lastAspect = camera.aspect; lastFov = camera.fov;
    const halfW = 0.4 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    phone.position.x = Math.min(0.15, 0.3 * halfW);
    xs = Math.min(1, (0.3 * halfW) / 0.15);
    waveG.position.x = waveX * xs; cupG.position.x = cupX * xs;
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
  let clock = 0.35; // starts in the middle of a flick, a natural pose for a still
  let feed = 0;     // feed position in screen-heights (the canvas holds two)
  let lastSwipe = -1;
  const PERIOD = 2.4;
  function pose() {
    const ph = (clock % PERIOD) / PERIOD;
    const swipe = smooth(ph / 0.22);                       // 0..1 during the flick
    const settle = 1 - smooth((ph - 0.22) / 0.2);          // the thumb lifts back, then rests
    const k = ph < 0.22 ? swipe : settle;
    const lift = ph < 0.22 ? swipe : settle; // how far up the screen the thumb is
    thumb.position.set(thumbBase.x + 0.018 * k, thumbBase.y + 0.07 * lift + 0.004 * Math.sin(clock * 3), thumbBase.z);
    thumb.rotation.z = -0.15 * k;
    const n = Math.floor(clock / PERIOD);
    const swipeEase = ph < 0.22 ? smooth(ph / 0.22) : 1;
    feed = (n + swipeEase) * 0.42;                          // each flick moves the feed 0.42 of a screen
    tex.offset.y = (((-feed * 0.5) % 1) + 1) % 1; // the picture moves up as the thumb flicks up
    lastSwipe = n;
  }
  pose();

  const setMode = (m, s = 0, hold = false) => {
    mode = m;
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
    update(dt = 0) {
      if (!group.visible || mode !== 'phone') return;
      layout();
      if (dt <= 0) return;
      clock += dt;
      pose();
    },
    get lastSwipe() { return lastSwipe; },
  };
}
