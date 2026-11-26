// The first-person hand for the `wait` beat: a right hand holding a phone, lower right of the view, thumb scrolling a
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

  // the phone is held low on the right, its top tipped away and turned a little toward the face
  phone.position.set(0.15, -0.19, -0.4);
  phone.rotation.set(-0.42, -0.2, 0.1);
  group.add(phone);
  camera.add(group);
  // keep the hand inside a narrow (portrait) view: 30% of the half-width at the phone's distance, never further than 0.15 m
  let lastAspect = 0, lastFov = 0;
  function layout() {
    if (camera.aspect === lastAspect && camera.fov === lastFov) return;
    lastAspect = camera.aspect; lastFov = camera.fov;
    const halfW = 0.4 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    phone.position.x = Math.min(0.15, 0.3 * halfW);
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

  return {
    group,
    setVisible(on) { group.visible = !!on; if (on) layout(); },
    update(dt = 0) {
      if (!group.visible) return;
      layout();
      if (dt <= 0) return;
      clock += dt;
      pose();
    },
    get lastSwipe() { return lastSwipe; },
  };
}
