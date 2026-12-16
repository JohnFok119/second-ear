// The street corner outside the café: sky dome and haze, ground, kerbs, road markings, shops and houses (Kenney CC0,
// scaled to real metres by Box3), trees that sway, lamps, cars, a few props and silent passers-by.
// In the story walk a chalk A-board (layout.js CHALK_SIGN) stands on the sidewalk; signRect() says where it is on screen.
// Static pieces are merged into a handful of meshes (one per material) to keep draw calls down.
// update(t) is a pure function of the audio time t: no randomness, no accumulated state.
//
// World frame (same as world.js): seat at the origin facing -Z, the café floor is x -3.6..5.4, z -3.2..4.6.
//   street A runs along x outside the front wall (z = -3.2): near sidewalk z -5.7..-3.2, road z -12.7..-5.7,
//   far sidewalk z -15.2..-12.7.  street B runs along z outside the left wall (x = -3.6): near sidewalk
//   x -6.1..-3.6, road x -13.1..-6.1, far sidewalk x -15.6..-13.1.  The crossing sits beyond the front-left corner.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCharacterFactory } from './people.js';
import { CHALK_SIGN } from './layout.js';
import { carPoseAt } from './street-data.js';

const STREET = 'assets/street/';
const CAFE = 'assets/cafe/';

const KERB = 0.14; // sidewalk height above the road
const ROAD_A = { z0: -12.7, z1: -5.7 };
const ROAD_B = { x0: -13.1, x1: -6.1 };
const WALK_A = { near: -3.2, far: -15.2 }; // building lines
const WALK_B = { near: -3.6, far: -15.6 };
const EXT = 60; // paved extent

const frac = (v) => v - Math.floor(v);
const hash = (n, seed = 0) => frac(Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (p) => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
function lerpAngle(a, b, p) {
  const d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * p;
}

// pieces (folder/name) and the raw size they get scaled from are read from the GLB itself (Box3), never hard-coded
const COMMERCIAL = ['a', 'e', 'g', 'h', 'i', 'k'].map((k) => `commercial/commercial_building-${k}`);
const HOUSES = ['a', 'k', 'o'].map((k) => `suburban/suburban_building-type-${k}`);
const ALL = [
  ...COMMERCIAL, ...HOUSES,
  'commercial/commercial_detail-awning', 'commercial/commercial_detail-parasol-a',
  'suburban/suburban_fence', 'suburban/suburban_planter',
  'roads/roads_light-curved', 'roads/roads_light-square', 'roads/roads_traffic-light',
  'roads/roads_road-sign-stop', 'roads/roads_road-sign-street',
  'cars/cars_sedan', 'cars/cars_suv-luxury', 'cars/cars_taxi', 'cars/cars_van',
  'nature/nature_tree_default', 'nature/nature_tree_fat', 'nature/nature_tree_oak',
  'nature/nature_plant_bush', 'nature/nature_plant_bushLarge', 'nature/nature_pot_large',
  'nature/nature_flower_redA', 'nature/nature_flower_yellowA',
];
const CAFE_PIECES = ['tableRound', 'chair'];

export async function buildOutdoor(THREE, scene, opts = {}) {
  const light = !!opts.light; // phone: fewer trees, props and passers-by
  const walk = !!opts.walk;   // the story walk goes outside: the café's neighbours are drawn all the time, not only in the overview
  const signWords = walk && opts.sign ? opts.sign : null; // { title, sub }
  let signCorners = null; // the chalk sign's front face, four THREE.Vector3 (for signRect), in the PlaneGeometry's order seen from the +X side: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right
  let signCanvas = null;  // the chalk sign's 512 x 840 canvas (storyui.js lays a crisp copy over the face on narrow screens)
  const group = new THREE.Group();
  group.name = 'cafe-outdoor';
  scene.add(group);

  // ---------- loading ----------
  const loader = new GLTFLoader();
  const pieces = new Map(); // key -> { parts, box }
  const maps = {}; // folder -> texture
  await Promise.all([...ALL.map((n) => [n, STREET + n + '.glb']), ...CAFE_PIECES.map((n) => ['cafe/' + n, CAFE + n + '.glb'])]
    .map(async ([key, url]) => {
      const g = await loader.loadAsync(url);
      g.scene.updateMatrixWorld(true);
      const folder = key.split('/')[0];
      const parts = [];
      const box = new THREE.Box3();
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry;
        geo.computeBoundingBox();
        box.union(geo.boundingBox.clone().applyMatrix4(o.matrixWorld));
        const m = o.material;
        if (m.map && !maps[folder]) maps[folder] = m.map;
        parts.push({ geo, matrix: o.matrixWorld.clone(), textured: !!m.map, color: m.color.clone(), folder });
      });
      pieces.set(key, { parts, box });
    }));

  // ---------- merge buckets ----------
  // key -> chunk -> geometry list. Pieces are merged per material and per 24 m cell, so cells behind the camera are culled.
  const buckets = new Map();
  const CELL = 40;
  const bucketAdd = (key, geo) => {
    geo.computeBoundingBox();
    const c = geo.boundingBox.getCenter(new THREE.Vector3());
    const cell = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
    if (!buckets.has(key)) buckets.set(key, new Map());
    const b = buckets.get(key);
    if (!b.has(cell)) b.set(cell, []);
    b.get(cell).push(geo);
  };
  // Outdoor surfaces are unlit (MeshBasic, so the café's lamps cost nothing out here): a late-afternoon sun from the
  // left-front is baked into vertex colours, brighter on tops and sun-facing walls, softer on the shadow sides.
  const SUN = new THREE.Vector3(-0.4, 0.75, 0.55).normalize();
  const shadeOf = (nx, ny, nz) => 0.92 * (0.6 + 0.26 * Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z) + 0.14 * Math.max(0, ny));
  // a clean non-indexed geometry with only the attributes a bucket needs (position, uv or colour, optional sway)
  const clean = (src, matrix, { textured, color, sway, boost = 1 }) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    g.applyMatrix4(matrix);
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.attributes.position);
    const n = g.attributes.position.count;
    const nm = g.attributes.normal;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const sh = shadeOf(nm.getX(i), nm.getY(i), nm.getZ(i));
      c[i * 3] = (textured ? boost : color.r) * sh; c[i * 3 + 1] = (textured ? boost : color.g) * sh; c[i * 3 + 2] = (textured ? boost : color.b) * sh;
    }
    out.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (textured) out.setAttribute('uv', g.attributes.uv);
    if (sway) {
      const s2 = new Float32Array(n * 2);
      const p = g.attributes.position;
      for (let i = 0; i < n; i++) {
        const w = clamp((p.getY(i) - sway.base) / sway.h, 0, 1);
        s2[i * 2] = sway.phase;
        s2[i * 2 + 1] = w * w;
      }
      out.setAttribute('aSway', new THREE.BufferAttribute(s2, 2));
    }
    return out;
  };

  // scaled size of a piece for a spec { w, h, d }: one given size scales uniformly, several scale each axis
  function sizeOf(key, spec = {}) {
    const raw = pieces.get(key).box.getSize(new THREE.Vector3());
    const u = spec.h ? spec.h / raw.y : spec.w ? spec.w / raw.x : spec.d ? spec.d / raw.z : 1;
    return {
      raw,
      sx: spec.w ? spec.w / raw.x : u, sy: spec.h ? spec.h / raw.y : u, sz: spec.d ? spec.d / raw.z : u,
    };
  }
  // put a piece on the ground at (x, z) (centred), base at y, turned by yaw (local +Z -> (sin yaw, cos yaw))
  const IDENT = new THREE.Matrix4();
  const colorOf = (hex) => new THREE.Color(hex);
  const TURQ = (c) => c.r < 0.2 && c.g > 0.75 && c.b > 0.6 && c.b < 0.75; // Kenney's turquoise foliage
  const BARK = (c) => c.r > 0.8 && c.g > 0.4 && c.g < 0.6 && c.b < 0.45;   // Kenney's salmon-pink "woodBark"
  const BARK_COL = [0x6b4a30, 0x5d4129, 0x765335]; // natural browns, one per tree, so the trunks are not all alike
  const TRUNK_THIN = 0.5; // Kenney trunks are fat for their height: squeezed toward the tree's axis
  function put(key, spec, x, z, { yaw = 0, y = 0, bucket = null, swayPhase = 0, leaf = null } = {}) {
    const { parts, box } = pieces.get(key);
    const { sx, sy, sz } = sizeOf(key, spec);
    const c = box.getCenter(new THREE.Vector3());
    const M = new THREE.Matrix4()
      .makeTranslation(x, y, z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeScale(sx, sy, sz))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    const isTree = key.includes('_tree_');
    const thin = new THREE.Matrix4().makeTranslation(c.x, 0, c.z)
      .multiply(new THREE.Matrix4().makeScale(TRUNK_THIN, 1, TRUNK_THIN)).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z));
    for (const p of parts) {
      const k = bucket || (p.textured ? 'tex:' + p.folder : 'vc');
      const bark = isTree && BARK(p.color);
      const m = M.clone().multiply(bark ? thin : IDENT).multiply(p.matrix);
      const isSway = k === 'sway' || k.startsWith('sway:');
      bucketAdd(k, clean(p.geo, m, {
        textured: p.textured && !isSway,
        color: bark ? colorOf(BARK_COL[Math.floor(hash(x * 3.1 + z, 17) * 3)]) : leaf && TURQ(p.color) ? colorOf(leaf) : p.color,
        boost: k.startsWith('neigh') ? 1.7 : 1,
        sway: isSway ? { base: y, h: (box.max.y - box.min.y) * sy, phase: swayPhase } : null,
      }));
    }
    return { w: (box.max.x - box.min.x) * sx, h: (box.max.y - box.min.y) * sy, d: (box.max.z - box.min.z) * sz };
  }

  // procedural pieces
  const vcAdd = (geo, hex, key = 'vc') => bucketAdd(key, clean(geo, IDENT, { textured: false, color: colorOf(hex), sway: null }));
  // flat quad lying in the XZ plane (faces up), uv in `tile` metre units
  const flatQuad = (x0, x1, z0, z1, y, hex, tile = 0) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    if (tile) {
      const uv = g.attributes.uv, p = g.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / tile, -p.getZ(i) / tile);
      bucketAdd('tex:ground', clean(g, IDENT, { textured: true, color: null, sway: null }));
    } else vcAdd(g, hex);
  };
  // vertical quad (kerb faces), facing +X / -X / +Z / -Z
  const wallQuad = (facing, pos, a0, a1, y0, y1, hex, key = 'vc') => {
    const g = new THREE.PlaneGeometry(a1 - a0, y1 - y0);
    const rot = { '+x': Math.PI / 2, '-x': -Math.PI / 2, '+z': 0, '-z': Math.PI }[facing];
    g.rotateY(rot);
    const am = (a0 + a1) / 2, ym = (y0 + y1) / 2;
    if (facing === '+x' || facing === '-x') g.translate(pos, ym, am);
    else g.translate(am, ym, pos);
    vcAdd(g, hex, key);
  };
  const boxAdd = (w, h, d, x, y, z, hex, key = 'vc') => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    vcAdd(g, hex, key);
  };

  // ---------- ground ----------
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g2 = cv.getContext('2d');
  g2.fillStyle = '#d3cdbd'; g2.fillRect(0, 0, 64, 64);
  g2.fillStyle = '#c9c3b2'; g2.fillRect(0, 0, 32, 32); g2.fillRect(32, 32, 32, 32);
  g2.fillStyle = '#a7a090'; g2.fillRect(0, 0, 64, 2); g2.fillRect(0, 0, 2, 64); g2.fillRect(0, 31, 64, 1); g2.fillRect(31, 0, 1, 64);
  const groundTex = new THREE.CanvasTexture(cv);
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.magFilter = THREE.NearestFilter;
  groundTex.minFilter = THREE.LinearMipmapLinearFilter;
  maps.ground = groundTex;

  const ASPHALT = 0x4e535c, KERB_COL = 0xdcd4c2, BASE = 0x7d9c62;
  const roadY = -KERB;
  // ground beyond the paving: laid in pieces that never sit under the roads or the paving (the pixel pass has a shallow
  // depth buffer, so surfaces a few centimetres apart fight with each other at a distance: the roads turned green)
  const GB = roadY - 0.03;
  for (const [x0, x1] of [[60, 300], [-300, -60]]) { flatQuad(x0, x1, -300, ROAD_A.z0, GB, BASE); flatQuad(x0, x1, ROAD_A.z1, 300, GB, BASE); }
  for (const [z0, z1] of [[60, 300], [-300, -60]]) { flatQuad(-60, ROAD_B.x0, z0, z1, GB, BASE); flatQuad(ROAD_B.x1, 60, z0, z1, GB, BASE); }
  flatQuad(-300, 300, ROAD_A.z0, ROAD_A.z1, roadY, ASPHALT);
  flatQuad(ROAD_B.x0, ROAD_B.x1, -300, 300, roadY, ASPHALT);
  // paved blocks (top at y = 0, flush with the café floor), everything but the roads and the café footprint
  const pave = (x0, x1, z0, z1) => flatQuad(x0, x1, z0, z1, 0, 0, 2);
  const CX0 = -3.6, CX1 = 5.4, CZ0 = -3.2, CZ1 = 4.6; // café footprint
  const lip = 0.03; // tucks under the café floor edge so no hairline shows at the wall base
  pave(ROAD_B.x1, CX0 + lip, ROAD_A.z1, EXT); // sidewalk B beside the left wall, and everything behind it
  pave(CX0 + lip, EXT, ROAD_A.z1, CZ0 + lip); // sidewalk A in front of the café and the shops to the right
  pave(CX1 - lip, EXT, CZ0 + lip, EXT);
  pave(CX0 + lip, CX1 - lip, CZ1 - lip, EXT);
  pave(-EXT, ROAD_B.x0, ROAD_A.z1, EXT);
  pave(ROAD_B.x1, EXT, -EXT, ROAD_A.z0);
  pave(-EXT, ROAD_B.x0, -EXT, ROAD_A.z0);
  // kerb faces toward the road
  wallQuad('-x', ROAD_B.x1, ROAD_A.z1, EXT, -KERB, 0, KERB_COL);
  wallQuad('-x', ROAD_B.x1, -EXT, ROAD_A.z0, -KERB, 0, KERB_COL);
  wallQuad('+x', ROAD_B.x0, ROAD_A.z1, EXT, -KERB, 0, KERB_COL);
  wallQuad('+x', ROAD_B.x0, -EXT, ROAD_A.z0, -KERB, 0, KERB_COL);
  wallQuad('-z', ROAD_A.z1, ROAD_B.x1, EXT, -KERB, 0, KERB_COL);
  wallQuad('-z', ROAD_A.z1, -EXT, ROAD_B.x0, -KERB, 0, KERB_COL);
  wallQuad('+z', ROAD_A.z0, ROAD_B.x1, EXT, -KERB, 0, KERB_COL);
  wallQuad('+z', ROAD_A.z0, -EXT, ROAD_B.x0, -KERB, 0, KERB_COL);

  // ---------- road markings (cream, a hair above the asphalt) ----------
  const MARK = 0xe9dcbc, MY = roadY + 0.045; // lifted enough to stay clear of the asphalt at a distance
  const zebraBars = (cx, cz, alongX, len, width) => { // bars long along the traffic direction, side by side across it
    const n = Math.floor(width / 0.9);
    for (let i = 0; i < n; i++) {
      const o = -width / 2 + 0.45 + i * 0.9;
      if (alongX) flatQuad(cx - len / 2, cx + len / 2, cz + o - 0.22, cz + o + 0.22, MY + 0.004, MARK);
      else flatQuad(cx + o - 0.22, cx + o + 0.22, cz - len / 2, cz + len / 2, MY + 0.004, MARK);
    }
  };
  const midA = (ROAD_A.z0 + ROAD_A.z1) / 2, midB = (ROAD_B.x0 + ROAD_B.x1) / 2;
  const dashStep = light ? 6 : 5;
  for (let x = -EXT; x < EXT; x += dashStep) {
    if (x > ROAD_B.x1 + 0.5 || x + 2 < ROAD_B.x0 - 0.5) flatQuad(x, x + 2.2, midA - 0.07, midA + 0.07, MY, MARK);
  }
  for (let z = -EXT; z < EXT; z += dashStep) {
    if (z > ROAD_A.z1 + 0.5 || z + 2 < ROAD_A.z0 - 0.5) flatQuad(midB - 0.07, midB + 0.07, z, z + 2.2, MY, MARK);
  }
  // crosswalks at the crossing mouths (pedestrians step across bars that run along the traffic)
  zebraBars(-4.4, midA, false, 2.2, 6.3); // across street A east of the crossing, at the near corner
  zebraBars(midB, -4.0, true, 2.2, 6.3); // across street B south of the crossing, in front of the café's left corner
  zebraBars(midB, -14.0, true, 2.2, 6.3); // across street B north of the crossing
  zebraBars(-14.4, midA, false, 2.2, 6.3); // across street A west of the crossing

  // ---------- buildings ----------
  // Kenney buildings face +Z (checked in the screenshots); yaw turns the front toward the street.
  // Every building near the café gets its own mesh and a bounding box (`blockers`), so the overview can hide the ones
  // that stand between its camera and the café room (see updateView).
  const blockers = []; // { bucket, box, h, onlyOverview }
  let bldN = 0;
  function row({ pool, from, to, axis, face, neigh = false, seedBase, heights, gap = 0.25, setback = 0, tall = false }) {
    // axis 'x': buildings in a line along x, facade on the line z = face.z facing face.dir (+1 = +Z, -1 = -Z)
    // axis 'z': a line along z, facade at x = face.x facing face.dir (+1 = +X, -1 = -X)
    // tall: real-size neighbours, 6-9 m high and 5-8 m wide (width held to that range by a mild stretch)
    let cursor = from;
    const dir = to > from ? 1 : -1;
    let i = 0;
    while ((to - cursor) * dir > 4) {
      const key = pool[Math.floor(hash(i + seedBase, 3) * pool.length)];
      let spec;
      if (tall) {
        const raw = pieces.get(key).box.getSize(new THREE.Vector3());
        const h = 6 + hash(i + seedBase, 5) * 3;
        spec = { w: clamp(raw.x / raw.y * h, 5, 8), h };
      } else spec = { h: heights[Math.floor(hash(i + seedBase, 5) * heights.length)] };
      const s = sizeOf(key, spec);
      const w = s.raw.x * s.sx, d = s.raw.z * s.sz;
      const mid = cursor + dir * w / 2;
      const off = d / 2 + setback;
      const px = axis === 'x' ? mid : face.x - face.dir * off;
      const pz = axis === 'x' ? face.z - face.dir * off : mid;
      const hw = (axis === 'x' ? w : d) / 2, hd = (axis === 'x' ? d : w) / 2;
      const near = Math.hypot(px - 0.9, pz - 0.1) < 34; // could stand between the overview camera and the café
      const folder = key.split('/')[0];
      const bucket = neigh ? `neigh:${bldN}` : near ? `tex:${folder}:b${bldN}` : null;
      if (bucket) blockers.push({ bucket, x0: px - hw, x1: px + hw, z0: pz - hd, z1: pz + hd, h: spec.h, onlyOverview: neigh && !walk });
      bldN++;
      put(key, spec, px, pz, { yaw: axis === 'x' ? (face.dir > 0 ? 0 : Math.PI) : (face.dir > 0 ? Math.PI / 2 : -Math.PI / 2), bucket });
      cursor += dir * (w + gap);
      i++;
    }
  }
  const SHOP_H = [7.5, 9, 7, 8.5, 6.5, 8, 7.2];
  const HOUSE_H = [6.5, 7.5, 6, 8, 7];
  const far = light ? 32 : 48;
  // far side of street A (east of the north branch of B), and west of it
  row({ pool: COMMERCIAL, from: -3.6, to: far, axis: 'x', face: { z: WALK_A.far, dir: 1 }, seedBase: 0, heights: SHOP_H });
  row({ pool: COMMERCIAL, from: -15.6, to: -far, axis: 'x', face: { z: WALK_A.far, dir: 1 }, seedBase: 40, heights: SHOP_H });
  // far side of street B: houses with a little front yard further south, shops near the crossing
  row({ pool: COMMERCIAL, from: -15.2, to: 6, axis: 'z', face: { x: WALK_B.far, dir: 1 }, seedBase: 80, heights: SHOP_H });
  row({ pool: HOUSES, from: 6.3, to: far, axis: 'z', face: { x: WALK_B.far, dir: 1 }, seedBase: 120, heights: HOUSE_H, setback: 1.6 });
  // neighbours continuing the café's own row, at real size (2-3 storeys); each in its own mesh. In the plain café they are drawn
  // only in the overview (from the seat the café walls hide them), where the ones in the way of the camera are taken away; in the
  // story walk (opts.walk) they are always drawn, or the street beside the café is an empty lot on the way in and out
  const NEIGH = ['a', 'g', 'h', 'i', 'k'].map((k) => `commercial/commercial_building-${k}`);
  row({ pool: NEIGH, from: 6.0, to: far - 8, axis: 'x', face: { z: WALK_A.near, dir: -1 }, neigh: true, tall: true, seedBase: 160 });
  row({ pool: NEIGH, from: 6.2, to: far - 8, axis: 'z', face: { x: WALK_B.near, dir: -1 }, neigh: true, tall: true, seedBase: 200 });

  // the café's own upper storey (outside faces only, y 2.8 up, so nothing of it shows from inside); hidden in the overview
  {
    const UP = 3.2, TOP = 2.8 + UP, WALLC = 0xe9d6ab, TEAL = 0x2f6b62, GLASS = 0x41525c;
    wallQuad('-z', CZ0, CX0, CX1, 2.8, TOP, WALLC, 'upper'); // front (toward street A)
    wallQuad('-x', CX0, CZ0, CZ1, 2.8, TOP, WALLC, 'upper'); // left (toward street B)
    wallQuad('+z', CZ1, CX0, CX1, 2.8, TOP, WALLC, 'upper'); // back
    wallQuad('+x', CX1, CZ0, CZ1, 2.8, TOP, WALLC, 'upper'); // right
    const roof = new THREE.PlaneGeometry(CX1 - CX0, CZ1 - CZ0);
    roof.rotateX(-Math.PI / 2); roof.translate((CX0 + CX1) / 2, TOP, (CZ0 + CZ1) / 2);
    vcAdd(roof, 0xb9a98a, 'upper');
    wallQuad('-z', CZ0 - 0.01, CX0, CX1, 2.8, 3.25, TEAL, 'upper'); // sign band over the shopfront
    wallQuad('-x', CX0 - 0.01, CZ0, CZ1, 2.8, 3.25, TEAL, 'upper');
    // upstairs windows: warm lamplight behind the glass (a few a shade dimmer), a cross of frame, a sill
    const LIT = [0xffcf7e, 0xf9bd68, 0xffd98f, 0xf2b25e];
    let wn = 0;
    for (let x = CX0 + 1.5; x < CX1 - 0.9; x += 2.0) { // windows, front
      wallQuad('-z', CZ0 - 0.02, x - 0.55, x + 0.55, 3.6, 5.1, LIT[wn++ % 4], 'upper');
      wallQuad('-z', CZ0 - 0.03, x - 0.03, x + 0.03, 3.6, 5.1, 0x6b4a32, 'upper');
      wallQuad('-z', CZ0 - 0.03, x - 0.55, x + 0.55, 4.32, 4.38, 0x6b4a32, 'upper');
      boxAdd(1.3, 0.08, 0.25, x, 3.56, CZ0 - 0.1, 0xd8c8a4, 'upper');
    }
    for (let z = CZ0 + 1.4; z < CZ1 - 0.9; z += 2.0) { // windows, left
      wallQuad('-x', CX0 - 0.02, z - 0.55, z + 0.55, 3.6, 5.1, LIT[wn++ % 4], 'upper');
      wallQuad('-x', CX0 - 0.03, z - 0.03, z + 0.03, 3.6, 5.1, 0x6b4a32, 'upper');
      wallQuad('-x', CX0 - 0.03, z - 0.55, z + 0.55, 4.32, 4.38, 0x6b4a32, 'upper');
      boxAdd(0.25, 0.08, 1.3, CX0 - 0.1, 3.56, z, 0xd8c8a4, 'upper');
    }
    boxAdd(CX1 - CX0 + 0.5, 0.22, CZ1 - CZ0 + 0.5, (CX0 + CX1) / 2, TOP + 0.11, (CZ0 + CZ1) / 2, 0xd8c8a4, 'upper'); // cornice
  }

  // ---------- sidewalk furniture ----------
  const treeKinds = ['nature/nature_tree_default', 'nature/nature_tree_fat', 'nature/nature_tree_oak'];
  const LEAVES = [0x5f9a56, 0x7ba84e, 0x4f8c5f, 0x9bab4a, 0x68a05a];
  let treeN = 0;
  const nearProps = [];
  const tree = (x, z, h) => {
    const k = treeKinds[Math.floor(hash(treeN, 11) * treeKinds.length)];
    const near = x > -11 && x < 16 && z > -11 && z < 14; // own mesh so the overview can hide it when it blocks the view
    if (near) nearProps.push({ x, z, h, key: 'sway:t' + treeN });
    put(k, { h }, x, z, { bucket: near ? 'sway:t' + treeN : 'sway', swayPhase: hash(treeN, 7) * 6.28, yaw: hash(treeN, 9) * 6.28, leaf: LEAVES[treeN % LEAVES.length] });
    treeN++;
  };
  let lampN = 0;
  const lampPost = (x, z, yawToRoad) => {
    const near = x > -11 && x < 16 && z > -11 && z < 14;
    const key = 'tex:roads:lamp' + lampN++;
    if (near) nearProps.push({ x, z, h: 4.6, key });
    put('roads/roads_light-curved', { h: 4.6 }, x, z, { yaw: yawToRoad, bucket: near ? key : null });
  };
  const step = light ? 2 : 1;
  // street A near sidewalk (z = -5.35): trees and lamps along the kerb
  for (let x = 12.7; x < far - 6; x += 8.5 * step) tree(x, -5.2, 5.5 + hash(x, 1) * 1.6);
  for (let x = -1.2; x < far - 6; x += 13 * step) lampPost(x, -5.45, Math.PI); // arm reaches over the road (-Z)
  for (let x = 3.0; x < far - 6; x += 9 * step) tree(x, -14.2, 5.5 + hash(x, 2) * 1.6); // far sidewalk A
  for (let x = 7.5; x < far - 6; x += 13 * step) lampPost(x, -12.95, 0);
  for (let x = -22; x > -far + 6; x -= 9 * step) tree(x, -13.8, 5.5 + hash(x, 3) * 1.5);
  // street B near sidewalk (x = -5.75)
  for (let z = -0.6; z < far - 6; z += 8.5 * step) tree(-5.85, z, 5.5 + hash(z, 4) * 1.6);
  for (let z = 4.8; z < far - 6; z += 13 * step) lampPost(-5.9, z, -Math.PI / 2);
  for (let z = -1.5; z < far - 6; z += 9 * step) tree(-14.4, z, 5.5 + hash(z, 5) * 1.6);
  for (let z = 2.5; z < far - 6; z += 13 * step) lampPost(-13.3, z, Math.PI / 2);
  for (let z = -20; z > -far + 6; z -= 9 * step) tree(-4.9, z, 5.5 + hash(z, 6) * 1.5);

  // traffic lights and signs at the crossing
  put('roads/roads_traffic-light', { h: 3.9 }, -5.7, -5.15, { yaw: Math.PI });
  put('roads/roads_traffic-light', { h: 3.9 }, -13.5, -13.1, { yaw: 0 });
  put('roads/roads_road-sign-stop', { h: 2.4 }, -5.65, -13.0, { yaw: Math.PI / 2 });
  put('roads/roads_road-sign-street', { h: 2.7 }, -13.55, -5.2, { yaw: -Math.PI / 2 });

  // in front of the café: planters, bushes, flowers, a short awning over the windows and one over the door, and a
  // terrace table with a small parasol at the wall (the walk-up keeps to z -4.6 and past, see path.js)
  put('suburban/suburban_planter', { d: 0.95 }, -4.2, -3.72);
  put('nature/nature_pot_large', { w: 0.8 }, -1.95, -3.7);
  put('nature/nature_flower_redA', { h: 0.55 }, -1.95, -3.7, { y: 0.28 });
  put('nature/nature_plant_bushLarge', { w: 1.1 }, -1.1, -3.7, { leaf: 0x5f9a56 });
  put('nature/nature_plant_bush', { w: 1.0 }, 1.15, -3.7, { leaf: 0x5f9a56 });
  put('nature/nature_pot_large', { w: 0.8 }, 1.95, -3.7);
  put('nature/nature_flower_yellowA', { h: 0.5 }, 1.95, -3.7, { y: 0.28 });
  put('nature/nature_plant_bushLarge', { w: 1.2 }, 5.9, -3.7, { leaf: 0x5f9a56 });
  // flower pots either side of the door, beside the lamp
  put('nature/nature_pot_large', { w: 0.6 }, -2.15, -3.58);
  put('nature/nature_flower_yellowA', { h: 0.45 }, -2.15, -3.58, { y: 0.21 });
  put('nature/nature_pot_large', { w: 0.6 }, -3.9, -3.58);
  put('nature/nature_flower_redA', { h: 0.5 }, -3.9, -3.58, { y: 0.21 });
  put('commercial/commercial_detail-awning', { w: 4.5, h: 0.34, d: 0.75 }, 0.05, -3.6, { y: 2.5, yaw: Math.PI });
  put('commercial/commercial_detail-awning', { w: 1.5, h: 0.34, d: 0.7 }, -3.0, -3.58, { y: 2.38, yaw: Math.PI });
  put('commercial/commercial_detail-parasol-a', { w: 1.35, h: 2.3, d: 1.35 }, 3.6, -3.8);
  put('cafe/tableRound', { d: 0.75, h: 0.7 }, 3.6, -3.8);
  put('cafe/chair', { h: 0.85 }, 2.85, -3.8, { yaw: Math.PI / 2 });
  put('cafe/chair', { h: 0.85 }, 4.35, -3.8, { yaw: -Math.PI / 2 });
  // flowers and bushes along the far shops
  if (!light) {
    for (let x = 2; x < 30; x += 6.5) put('nature/nature_plant_bush', { w: 1.1 }, x, -14.9, { leaf: 0x68a05a });
    for (let z = 8; z < 36; z += 7.5) put('nature/nature_pot_large', { w: 0.8 }, -15.2, z);
  }
  // a fence piece or two in front of the houses on street B
  for (let z = 7; z < 14; z += 1.9) put('suburban/suburban_fence', { w: 1.9, h: 1.0, d: 0.12 }, -15.7, z, { yaw: Math.PI / 2 });
  put('nature/nature_plant_bushLarge', { w: 1.4 }, -16.4, 10, { leaf: 0x5f9a56 });

  // back yards of the café's own lot (shown in the overview, where the neighbouring row is taken away)
  {
    const FENCE = 0xa4764c;
    const fenceRun = (x0, z0, x1, z1) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.6));
      for (let i = 0; i <= n; i++) boxAdd(0.1, 1.05, 0.1, x0 + (x1 - x0) * i / n, 0.52, z0 + (z1 - z0) * i / n, FENCE, 'yard');
      boxAdd(Math.abs(x1 - x0) + 0.1, 0.08, Math.abs(z1 - z0) + 0.1, (x0 + x1) / 2, 0.85, (z0 + z1) / 2, FENCE, 'yard');
      boxAdd(Math.abs(x1 - x0) + 0.1, 0.08, Math.abs(z1 - z0) + 0.1, (x0 + x1) / 2, 0.45, (z0 + z1) / 2, FENCE, 'yard');
    };
    fenceRun(5.62, -3.0, 5.62, 4.7); // right of the café
    fenceRun(-3.4, 4.72, 5.62, 4.72); // behind the café
    const yardTree = (x, z, h, k) => put(treeKinds[k % 3], { h }, x, z, { bucket: 'yard', yaw: k, leaf: LEAVES[k % LEAVES.length] });
    [[8.6, 1.2, 5.4], [14, -0.4, 6.2], [20.5, 2.2, 5.6], [27, 0.2, 6.4]].forEach(([x, z, h], k) => yardTree(x, z, h, k));
    [[0.8, 15.5, 5.8], [3.4, 19, 5.4], [0.6, 24, 6.2], [2.0, 30.5, 5.6]].forEach(([x, z, h], k) => yardTree(x, z, h, k + 7));
    for (let x = 6.4; x < 24; x += 3.1) put('nature/nature_plant_bushLarge', { w: 1.1 }, x, 4.2, { bucket: 'yard', leaf: 0x5f9a56 });
    for (let z = 6.2; z < 24; z += 3.3) put('nature/nature_plant_bush', { w: 1.0 }, 2.4, z, { bucket: 'yard', leaf: 0x68a05a });
  }

  // parked cars at the kerbs (each scaled to real metres: about 4.3 m long)
  const carAt = (kind, x, z, yaw, size) => put(kind, { w: size[0], h: size[1], d: size[2] }, x, z, { yaw, y: roadY });
  carAt('cars/cars_sedan', 7.2, ROAD_A.z1 - 1.15, Math.PI / 2, [1.8, 1.5, 4.3]); // street A near kerb, nose east
  carAt('cars/cars_taxi', 0.8, ROAD_A.z0 + 1.15, -Math.PI / 2, [1.85, 1.6, 4.5]); // street A far kerb
  carAt('cars/cars_van', ROAD_B.x1 - 1.2, 0.8, 0, [1.95, 1.9, 4.9]); // street B near kerb, nose +Z... toward the café's back
  if (!light) carAt('cars/cars_suv-luxury', ROAD_B.x0 + 1.2, 6, Math.PI, [1.9, 1.7, 4.7]); // street B far kerb

  // ---------- the café front: sign, hanging blade sign, door lantern ----------
  // One atlas canvas holds the fascia board and the blade sign (original art: a cup on teal and gold). They join the
  // upper-storey meshes (hidden in the overview, where the front wall is cut away).
  const signCv = document.createElement('canvas');
  signCv.width = 1024; signCv.height = 512;
  const sg = signCv.getContext('2d');
  const drawCup = (g, cx, cy, sz, col, steam) => {
    g.save();
    g.translate(cx, cy);
    g.fillStyle = col; g.strokeStyle = col; g.lineWidth = sz * 0.09; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-sz * 0.5, -sz * 0.22); g.lineTo(sz * 0.5, -sz * 0.22); g.lineTo(sz * 0.36, sz * 0.32); g.quadraticCurveTo(0, sz * 0.46, -sz * 0.36, sz * 0.32); g.closePath(); g.fill();
    g.beginPath(); g.arc(sz * 0.56, -sz * 0.02, sz * 0.2, -1.2, 1.2); g.stroke(); // handle
    g.beginPath(); g.moveTo(-sz * 0.66, sz * 0.46); g.lineTo(sz * 0.66, sz * 0.46); g.stroke(); // saucer
    if (steam) for (const dx of [-0.22, 0.02, 0.26]) { // steam
      g.beginPath(); g.moveTo(sz * dx, -sz * 0.34); g.bezierCurveTo(sz * (dx - 0.16), -sz * 0.5, sz * (dx + 0.16), -sz * 0.62, sz * dx, -sz * 0.8); g.stroke();
    }
    g.restore();
  };
  { // fascia board: x 0..1024, y 0..160
    sg.fillStyle = '#1d4a44'; sg.fillRect(0, 0, 1024, 160);
    sg.strokeStyle = '#d9a441'; sg.lineWidth = 8; sg.strokeRect(10, 10, 1004, 140);
    sg.strokeStyle = '#f6e3b4'; sg.lineWidth = 3; sg.strokeRect(24, 24, 976, 112);
    drawCup(sg, 120, 84, 62, '#f6d58a', false);
    drawCup(sg, 904, 84, 62, '#f6d58a', false);
    sg.fillStyle = '#f6e3b4'; sg.textAlign = 'center'; sg.textBaseline = 'middle';
    sg.font = 'bold 104px Georgia, "Times New Roman", serif';
    sg.letterSpacing = '22px';
    sg.fillText('CAFÉ', 524, 88);
    // blade sign: x 0..320, y 192..512
    sg.fillStyle = '#1d4a44'; sg.fillRect(0, 192, 320, 320);
    sg.strokeStyle = '#d9a441'; sg.lineWidth = 12; sg.strokeRect(10, 202, 300, 300);
    sg.strokeStyle = '#f6e3b4'; sg.lineWidth = 4; sg.strokeRect(28, 220, 264, 264);
    drawCup(sg, 160, 372, 128, '#f6d58a', true);
  }
  const signTex = new THREE.CanvasTexture(signCv);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.magFilter = THREE.NearestFilter;
  signTex.minFilter = THREE.LinearMipmapLinearFilter;
  maps.signs = signTex;
  // a plane facing +x / -x / -z with its uv pointing at a rectangle of the atlas (x0, y0, w, h in canvas pixels)
  const signPlane = (facing, pos, a0, a1, y0, y1, rect) => {
    const g = new THREE.PlaneGeometry(a1 - a0, y1 - y0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (rect[0] + uv.getX(i) * rect[2]) / 1024, 1 - (rect[1] + (1 - uv.getY(i)) * rect[3]) / 512);
    g.rotateY({ '+x': Math.PI / 2, '-x': -Math.PI / 2, '-z': Math.PI }[facing]);
    const am = (a0 + a1) / 2, ym = (y0 + y1) / 2;
    if (facing === '-z') g.translate(am, ym, pos); else g.translate(pos, ym, am);
    bucketAdd('tex:signs', clean(g, IDENT, { textured: true, color: null, sway: null, boost: 1.5 }));
  };
  {
    const CX0 = -3.6, CZ0 = -3.2;
    signPlane('-z', CZ0 - 0.04, -2.35, 2.55, 2.86, 3.5, [0, 0, 1024, 160]); // fascia over the shopfront awning
    boxAdd(4.96, 0.05, 0.1, 0.1, 3.52, CZ0 - 0.05, 0xd9a441, 'upper');
    // blade sign at the left corner, standing out from the front wall
    const bx = CX0 + 0.3;
    signPlane('+x', bx, CZ0 - 1.0, CZ0 - 0.2, 3.0, 3.8, [0, 192, 320, 320]);
    signPlane('-x', bx - 0.002, CZ0 - 1.0, CZ0 - 0.2, 3.0, 3.8, [0, 192, 320, 320]);
    boxAdd(0.05, 0.05, 1.05, bx, 3.86, CZ0 - 0.55, 0x2a2520, 'upper'); // bracket arm
    // lantern by the door
    boxAdd(0.13, 0.22, 0.13, -3.78, 1.95, CZ0 - 0.1, 0xfff0c0);
    boxAdd(0.17, 0.025, 0.17, -3.78, 2.075, CZ0 - 0.1, 0x3a3128);
    boxAdd(0.17, 0.025, 0.17, -3.78, 1.825, CZ0 - 0.1, 0x3a3128);
  }

  // ---------- the chalk A-board of the story walk (static; its front face is where the street title lands) ----------
  if (signWords) {
    const S = CHALK_SIGN, foot = S.d / 2, lean = Math.asin(foot / S.h);
    const panel = (sgn) => { // sgn +1 = the +X leg, -1 = the -X leg; the tops meet at x = S.x
      const g = new THREE.BoxGeometry(0.04, S.h, S.w);
      g.translate(0, S.h / 2, 0); g.rotateZ(sgn * lean); g.translate(S.x + sgn * foot, 0, S.z);
      vcAdd(g, 0xa7754a);
    };
    panel(1); panel(-1);
    boxAdd(0.1, 0.05, S.w + 0.04, S.x, S.h * Math.cos(lean), S.z, 0x7d5636); // top bar
    boxAdd(2 * foot * 0.9, 0.03, 0.05, S.x, 0.35, S.z, 0x3a2618); // spreader bar between the panels
    try { await Promise.race([document.fonts.load('700 100px Fredoka'), new Promise((r) => setTimeout(r, 3000))]); } catch { /* fallback font */ }
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 840;
    signCanvas = cv;
    const cx = cv.getContext('2d');
    const FONT = (px) => `700 ${px}px Fredoka, "Trebuchet MS", sans-serif`;
    // the largest font size (at most maxPx) at which some split of the words into at most maxLines lines fits maxW
    const fitLines = (ctx, text, maxW, maxLines, maxPx) => {
      const words = text.split(/\s+/).filter(Boolean);
      const splits = []; // every way to cut the word list into 1..maxLines runs
      const cut = (from, left, acc) => {
        if (from === words.length) { splits.push(acc); return; }
        if (left === 0) return;
        for (let to = from + 1; to <= words.length; to++) cut(to, left - 1, [...acc, words.slice(from, to).join(' ')]);
      };
      cut(0, maxLines, []);
      let best = null;
      for (let px = maxPx; px >= 8 && !best; px -= 2) {
        ctx.font = FONT(px);
        const ok = splits.filter((ls) => ls.every((l) => ctx.measureText(l).width <= maxW));
        if (ok.length) best = { lines: ok.sort((a, b) => a.length - b.length)[0], px };
      }
      return best || { lines: [text], px: 8 };
    };
    cx.fillStyle = '#26302b'; cx.fillRect(0, 0, 512, 840);
    cx.fillStyle = 'rgba(246,241,228,0.05)';
    for (let i = 0; i < 40; i++) { // faint chalk smudges
      cx.save();
      cx.translate(hash(i, 21) * 512, hash(i, 22) * 840);
      cx.rotate((hash(i, 23) - 0.5) * 1.2);
      cx.fillRect(-60 - hash(i, 24) * 60, -6, 120 + hash(i, 25) * 120, 12 + hash(i, 26) * 10);
      cx.restore();
    }
    cx.textAlign = 'center'; cx.textBaseline = 'top';
    const t = fitLines(cx, signWords.title, 440, 2, 190);
    cx.fillStyle = '#f6f1e4'; cx.font = FONT(t.px);
    let y = 50;
    for (const l of t.lines) { cx.fillText(l, 256, y); y += t.px * 1.0; }
    y += 28; // hand-drawn underline, one slightly curved stroke
    cx.strokeStyle = '#f6f1e4'; cx.lineWidth = 10; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(106, y); cx.quadraticCurveTo(256, y + 12, 406, y - 4); cx.stroke();
    y += 40;
    if (signWords.sub) {
      const u = fitLines(cx, signWords.sub, 420, 2, 100);
      cx.fillStyle = '#f2c9a0'; cx.font = FONT(u.px);
      for (const l of u.lines) { cx.fillText(l, 256, y); y += u.px * 1.0; }
    }
    if (800 - y >= 150) drawCup(cx, 256, (y + 800) / 2, 110, '#f6f1e4', true);
    cx.fillStyle = 'rgba(38,48,43,0.55)';
    for (let i = 0; i < 1400; i++) cx.fillRect(hash(i, 31) * 512, hash(i, 32) * 840, 3, 3); // chalk grain
    const chalkTex = new THREE.CanvasTexture(cv);
    chalkTex.colorSpace = THREE.SRGBColorSpace;
    chalkTex.magFilter = THREE.NearestFilter;
    chalkTex.minFilter = THREE.LinearMipmapLinearFilter;
    maps.chalk = chalkTex;
    const face = (sgn) => {
      const g = new THREE.PlaneGeometry(S.w - 0.1, S.h - 0.1);
      g.rotateY(sgn * Math.PI / 2); g.translate(sgn * 0.024, S.h / 2, 0); g.rotateZ(sgn * lean); g.translate(S.x + sgn * foot, 0, S.z);
      if (sgn > 0) { const p = g.attributes.position; signCorners = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); }
      bucketAdd('tex:chalk', clean(g, IDENT, { textured: true, color: null, sway: null, boost: 1.5 }));
    };
    face(1); face(-1);
  }

  // ---------- soft sprites (one transparent atlas): clouds, the low sun, pools of warm light ----------
  const fxCv = document.createElement('canvas');
  fxCv.width = 512; fxCv.height = 512;
  const fg = fxCv.getContext('2d');
  const cloud = (ox, oy, seed) => { // 256 x 128 cumulus: bumpy top, flat warm underside
    const c2 = document.createElement('canvas'); c2.width = 256; c2.height = 128;
    const g = c2.getContext('2d');
    g.filter = 'blur(2px)';
    g.fillStyle = '#fff3e0';
    const n = 9;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), hump = Math.sin(Math.PI * f);
      const r = 14 + 22 * hump * (0.7 + 0.5 * hash(i, seed));
      g.beginPath(); g.arc(30 + f * 196, 100 - r * 0.9, r, 0, Math.PI * 2); g.fill();
    }
    g.fillRect(24, 84, 208, 18);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-atop'; // peach and rose toward the bottom
    const gr = g.createLinearGradient(0, 30, 0, 104);
    gr.addColorStop(0, 'rgba(255,250,240,0)'); gr.addColorStop(0.55, 'rgba(250,206,160,0.55)'); gr.addColorStop(1, 'rgba(226,150,130,0.9)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    g.globalCompositeOperation = 'destination-in'; // flat feathered base
    const al = g.createLinearGradient(0, 0, 0, 128);
    al.addColorStop(0, 'rgba(0,0,0,1)'); al.addColorStop(0.78, 'rgba(0,0,0,0.95)'); al.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = al; g.fillRect(0, 0, 256, 128);
    fg.drawImage(c2, ox, oy);
  };
  cloud(0, 0, 1); cloud(256, 0, 2); cloud(0, 128, 3); cloud(256, 128, 4);
  const glowAt = (ox, oy, r, stops) => { // radial sprite in a 256 x 256 cell
    const gr = fg.createRadialGradient(ox + 128, oy + 128, 0, ox + 128, oy + 128, r);
    for (const [e, col] of stops) gr.addColorStop(e, col);
    fg.fillStyle = gr; fg.fillRect(ox, oy, 256, 256);
  };
  glowAt(0, 256, 128, [[0, 'rgba(255,222,150,0.85)'], [0.45, 'rgba(255,205,130,0.4)'], [1, 'rgba(255,190,110,0)']]); // warm pool
  glowAt(256, 256, 128, [[0, 'rgba(255,248,222,1)'], [0.12, 'rgba(255,236,190,0.95)'], [0.3, 'rgba(255,206,140,0.5)'], [1, 'rgba(255,180,110,0)']]); // low sun
  const fxTex = new THREE.CanvasTexture(fxCv);
  fxTex.colorSpace = THREE.SRGBColorSpace;
  const fxRect = (g, col, row) => { // point a plane's uv at cell (col, row) of the 2 x 2 grid of 256 cells
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / 2, 1 - (row + 1 - uv.getY(i)) / 2);
    return g;
  };
  const fxSky = []; // geometry for the transparent sky sprites (no fog)
  const fxNear = []; // pools of warm light (fog on)
  {
    const SKY_R = 232;
    const place = (g, az, el, w, h) => { // a w x h plane on the sky at azimuth az, elevation el (radians), facing the origin
      const o = new THREE.Object3D();
      o.position.set(Math.cos(el) * Math.cos(az) * SKY_R, Math.sin(el) * SKY_R, Math.cos(el) * Math.sin(az) * SKY_R);
      o.lookAt(0, 0, 0);
      o.updateMatrix();
      g.scale(w, h, 1);
      g.applyMatrix4(o.matrix);
      return g;
    };
    const clouds = light ? 6 : 12;
    for (let i = 0; i < clouds; i++) {
      const az = Math.PI + (i / clouds - 0.5) * Math.PI * 2 + hash(i, 21) * 0.25; // all round the sky
      const el = (9 + hash(i, 22) * 24) * Math.PI / 180;
      const w = 90 + hash(i, 23) * 70;
      const k = i % 4;
      fxSky.push(place(fxRect(new THREE.PlaneGeometry(1, 1), k % 2, k >> 1), az, el, w, w * 0.5));
    }
    // the low sun, ahead and to the left when walking west along street A (same side as the baked light)
    fxSky.push(place(fxRect(new THREE.PlaneGeometry(1, 1), 1, 1), Math.atan2(0.5, -0.72), 21 * Math.PI / 180, 120, 120));
    const pool = (x, z, w, d) => { // warm light on the pavement from the shopfront
      const g = fxRect(new THREE.PlaneGeometry(w, d), 0, 1);
      g.rotateX(-Math.PI / 2); g.translate(x, 0.012, z);
      fxNear.push(g);
    };
    pool(0.1, -4.45, 5.4, 2.6); // from the big windows
    pool(-3.0, -4.3, 2.2, 1.9); // from the door and its lantern
    const lamp = fxRect(new THREE.PlaneGeometry(0.5, 0.5), 0, 1); // glow round the lantern, facing the street
    lamp.rotateY(Math.PI); lamp.translate(-3.78, 1.95, -3.34);
    fxNear.push(lamp);
  }
  const fxMat = (fog) => new THREE.MeshBasicMaterial({ map: fxTex, transparent: true, depthWrite: false, fog });
  const fxSkyMesh = new THREE.Mesh(mergeGeometries(fxSky, false), fxMat(false));
  fxSkyMesh.renderOrder = -9; fxSkyMesh.frustumCulled = false;
  const fxNearMesh = new THREE.Mesh(mergeGeometries(fxNear, false), fxMat(true));
  fxNearMesh.renderOrder = 2; fxNearMesh.frustumCulled = false;
  group.add(fxSkyMesh, fxNearMesh);

  // ---------- skyline silhouette (far, hazy) ----------
  for (let i = 0; i < (light ? 26 : 44); i++) {
    const a = (i / (light ? 26 : 44)) * Math.PI * 2 + hash(i, 1) * 0.1;
    const r = 112 + hash(i, 2) * 22;
    const w = 8 + hash(i, 3) * 14, h = 16 + hash(i, 4) * 34, d = 10 + hash(i, 5) * 8;
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateY(-a);
    g.translate(Math.cos(a) * r, h / 2 - KERB, Math.sin(a) * r);
    vcAdd(g, i % 3 === 0 ? 0x7f98a4 : i % 3 === 1 ? 0x93a0a6 : 0x889fb0);
  }

  // ---------- turn the buckets into meshes ----------
  const uT = { value: 0 };
  const makeMaterial = (key) => {
    if (key === 'vc' || key === 'yard' || key === 'upper') return new THREE.MeshBasicMaterial({ vertexColors: true });
    if (key === 'sway' || key.startsWith('sway:')) {
      const m = new THREE.MeshBasicMaterial({ vertexColors: true });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uT = uT;
        sh.vertexShader = 'attribute vec2 aSway;\nuniform float uT;\n' + sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.x += sin(uT * 1.3 + aSway.x) * aSway.y * 0.22;
           transformed.z += cos(uT * 1.0 + aSway.x * 1.7) * aSway.y * 0.15;`);
      };
      return m;
    }
    const folder = key.replace(/^tex:/, '').replace(/:.*$/, '');
    return new THREE.MeshBasicMaterial({ map: maps[folder] || null, vertexColors: true });
  };
  const meshes = {}; // base key -> meshes
  for (const [key, cells] of buckets) {
    const mat = makeMaterial(key.startsWith('neigh') ? 'tex:commercial' : key);
    meshes[key] = [];
    for (const [cell, geos] of cells) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
      mesh.name = `outdoor-${key}-${cell}`;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      meshes[key].push(mesh);
    }
  }
  // ---------- the moving cars of the street clip (story walk): one non-merged car per car source in street.json ----------
  // Placed every frame by carPoseAt(source, ts) with ts = the street sound's clock, so the picture and the sound agree.
  const CAR_SIZE = { cars_sedan: [1.8, 1.5, 4.3], cars_taxi: [1.85, 1.6, 4.5], cars_van: [1.95, 1.9, 4.9] };
  const movingCars = [];
  const carMats = {};
  for (const src of (opts.street ? opts.street.sources : []).filter((s) => s.kind === 'car')) {
    const key = 'cars/' + src.model;
    const size = CAR_SIZE[src.model];
    if (!pieces.has(key) || !size) continue;
    const { parts, box } = pieces.get(key);
    const { sx, sy, sz } = sizeOf(key, { w: size[0], h: size[1], d: size[2] });
    const c = box.getCenter(new THREE.Vector3());
    const M = new THREE.Matrix4().makeScale(sx, sy, sz).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    const root = new THREE.Group();
    root.name = 'street-' + src.id;
    for (const p of parts) {
      const k = p.textured ? 'tex:' + p.folder : 'vc';
      const mat = carMats[k] || (carMats[k] = makeMaterial(k));
      const mesh = new THREE.Mesh(clean(p.geo, M.clone().multiply(p.matrix), { textured: p.textured, color: p.color }), mat);
      mesh.frustumCulled = false;
      root.add(mesh);
    }
    root.visible = false;
    group.add(root);
    movingCars.push({ src, root });
  }
  function poseCars(ts) {
    for (const { src, root } of movingCars) {
      const p = carPoseAt(src, ts);
      root.visible = p.visible;
      root.position.set(p.x, roadY, p.z);
      root.rotation.y = p.yaw;
    }
  }

  // the dome and haze: warm late-afternoon, matching the café palette
  const HAZE = 0xe9cfa6;
  const dome = new THREE.Mesh(
    (() => {
      const g = new THREE.SphereGeometry(300, 28, 18);
      const p = g.attributes.position, c = new Float32Array(p.count * 3);
      const stops = [[0.0, 0xefc896], [0.06, 0xeccfa2], [0.2, 0xd2c9ab], [0.45, 0x9bb7bb], [0.75, 0x74a4b8], [1.0, 0x5d93ae]].map(([e, h]) => [e, new THREE.Color(h)]);
      const col = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const e = clamp(p.getY(i) / 300, 0, 1);
        let k = 0;
        while (k < stops.length - 2 && e > stops[k + 1][0]) k++;
        const f = clamp((e - stops[k][0]) / (stops[k + 1][0] - stops[k][0]), 0, 1);
        col.copy(stops[k][1]).lerp(stops[k + 1][1], f);
        c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    })(),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);
  scene.fog = new THREE.Fog(HAZE, 24, 165);

  // ---------- passers-by (the café's own character builder) ----------
  const { makeCharacter } = createCharacterFactory(THREE);
  const WALK_Y = 0.62; // hip height of a standing character (same as people.js)
  // a looping route: polyline, speed, optional stops {at: distance, dur, face (yaw), phone}; a pure function of t
  function loopRoute({ pts, speed, off = 0, stops = [] }) {
    const seg = [];
    let total = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      seg.push({ a: pts[i], b: pts[i + 1], l, s: total });
      total += l;
    }
    const walkT = total / speed;
    const stopT = stops.reduce((a, s) => a + s.dur, 0);
    const period = walkT + stopT;
    const at = (d) => {
      let k = 0;
      while (k < seg.length - 1 && d > seg[k].s + seg[k].l) k++;
      const sg = seg[k], f = clamp((d - sg.s) / sg.l, 0, 1);
      return { x: sg.a[0] + (sg.b[0] - sg.a[0]) * f, z: sg.a[1] + (sg.b[1] - sg.a[1]) * f, yaw: Math.atan2(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) };
    };
    return (t) => {
      const u = (((t + off) % period) + period) % period;
      let d = 0, moving = true, stop = null, tin = 0;
      let rest = u;
      const sorted = [...stops].sort((p, q) => p.at - q.at);
      let cursor = 0; // distance already covered by earlier segments of the timeline
      for (const s of sorted) {
        const toStop = (s.at - cursor) / speed;
        if (rest < toStop) { d = cursor + rest * speed; rest = -1; break; }
        rest -= toStop; cursor = s.at;
        if (rest < s.dur) { d = s.at; moving = false; stop = s; tin = rest; rest = -1; break; }
        rest -= s.dur;
      }
      if (rest >= 0) d = cursor + rest * speed;
      const p = at(Math.min(d, total));
      let yaw = p.yaw, phone = 0;
      if (stop) {
        const e = smooth(tin / 0.6) * (1 - smooth((tin - (stop.dur - 0.6)) / 0.6));
        yaw = lerpAngle(p.yaw, stop.face, e);
        phone = stop.phone ? e : 0;
      }
      return { x: p.x, z: p.z, yaw, walking: moving ? 1 : 0, phone };
    };
  }
  const passerDefs = [
    { id: 'p1', skin: 0xe8b894, shirt: 0x5b7fa6, hair: 0x2a1c14, hairStyle: 'short', pants: 0x3a3328, seed: 11, route: { pts: [[40, -13.9], [-40, -13.9]], speed: 1.25, off: 12.4 } },
    { id: 'p2', skin: 0xc68642, shirt: 0xd4a24a, hair: 0x1b1411, hairStyle: 'bun', pants: 0x3d3a4a, seed: 12, route: { pts: [[-16, -13.3], [40, -13.3]], speed: 1.0, off: 4.5, stops: [{ at: 18.5, dur: 9, face: Math.PI, phone: true }] } },
    { id: 'p3', skin: 0xf4d3b6, shirt: 0x8f4a40, hair: 0xb07a3a, hairStyle: 'cap', capColor: 0x35506b, pants: 0x2d3a4a, seed: 13, route: { pts: [[-4.55, 36], [-4.55, -40]], speed: 1.3, off: 12.2 } },
    { id: 'p4', skin: 0x8d5a3c, shirt: 0x7a9a5a, hair: 0x111111, hairStyle: 'short', pants: 0x4a3f33, seed: 14, route: { pts: [[-14.4, -40], [-14.4, 36]], speed: 1.15, off: 30 } },
    // near sidewalk of street A, ahead of the walk-up: starts 44 m east, is 0 m from the café's east end at t = 0 and
    // turns onto the crossing at x = -4.4 before the visitor gets there (lane z = -4.2, the visitor keeps to z <= -4.6)
    { id: 'p6', skin: 0xd9a47c, shirt: 0xc7603f, hair: 0x3a2518, hairStyle: 'bun', pants: 0x394a5a, seed: 16, route: { pts: [[44, -4.2], [-4.4, -4.2], [-4.4, -13.7], [-4.4, -30]], speed: 1.05, off: 41.9 } },
    { id: 'p5', skin: 0xf1c9a5, shirt: 0xb9a07c, hair: 0x6a3f22, hairStyle: 'bun', pants: 0x5a4a3a, seed: 15, route: { pts: [[-40, -3.9], [-5.5, -3.9], [-5.5, 36]], speed: 1.15, off: 22 } },
  ];
  const active = light ? passerDefs.filter((d) => ['p2', 'p3', 'p5', 'p6'].includes(d.id)) : passerDefs;
  const passers = active.map((d) => {
    const c = makeCharacter(d);
    c.legsSeat.visible = false;
    c.route = loopRoute(d.route);
    group.add(c.root);
    return c;
  });
  function poseOne(c, t) {
    const s = c.route(t);
    const ph = t * 8.6 + c.seed;
    const w = s.walking;
    c.root.position.set(s.x, 0, s.z);
    c.root.rotation.y = s.yaw;
    c.rig.position.y = WALK_Y + w * Math.abs(Math.sin(ph)) * 0.035;
    c.rig.rotation.z = w * Math.sin(ph) * 0.1;
    c.legs[0].rotation.x = w * Math.sin(ph) * 0.7;
    c.legs[1].rotation.x = -w * Math.sin(ph) * 0.7;
    c.torso.scale.set(1, 1 + 0.018 * Math.sin(2 * Math.PI * 0.32 * t + c.seed), 1);
    c.arms[0].rotation.set(-0.12 - 0.8 * w * Math.sin(ph) * 0.8, 0, 0.12);
    c.arms[1].rotation.set(-0.12 + 0.8 * w * Math.sin(ph) * 0.8, 0, -0.12);
    if (s.phone > 0) { // looks down at a phone held in the right hand
      c.arms[1].rotation.set(-1.25 * s.phone - 0.12 * (1 - s.phone), 0, -0.12);
      c.arms[0].rotation.set(-0.12, 0, 0.12);
      c.head.rotation.set(0.45 * s.phone, 0, 0);
    } else c.head.rotation.set(0.04 * Math.sin(ph * 0.5), 0, 0);
  }

  // ---------- a gull circling over the street: three flat shapes, wings flapping (a pure function of t) ----------
  const bird = new THREE.Group();
  {
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff4e2, side: THREE.DoubleSide });
    const dark = new THREE.MeshBasicMaterial({ color: 0x7a7468, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat);
    body.scale.set(0.6, 0.6, 1.5);
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.25, 1.1, 0, -0.05, 0, 0, -0.3, 0.7, 0, 0.05, 1.1, 0, -0.05, 0.7, 0, -0.45]), 3));
    wingGeo.setIndex([0, 1, 2]);
    const mk = (m, sx) => {
      const w = new THREE.Group();
      const mesh = new THREE.Mesh(wingGeo, m);
      mesh.scale.x = sx;
      w.add(mesh);
      return w;
    };
    bird.userData.wings = [mk(mat, 1), mk(mat, -1)];
    bird.add(body, ...bird.userData.wings);
    bird.scale.setScalar(1.5);
    group.add(bird);
  }
  function poseBird(t) {
    const w = 0.21, a = t * w; // a circle of 19 m round a point over the road, about 30 s a lap
    const cx = -2, cz = -9.5, R = 19;
    const x = cx + R * Math.cos(a), z = cz + R * Math.sin(a);
    bird.position.set(x, 9.5 + 1.1 * Math.sin(a * 2.3), z);
    bird.rotation.set(0.12 * Math.cos(a * 2.3), -a, -0.18); // nose along the circle (counter-clockwise seen from above)
    const f = Math.sin(t * 7.5);
    bird.userData.wings[0].rotation.z = 0.5 * f;
    bird.userData.wings[1].rotation.z = -0.5 * f;
  }

  // ---------- per-frame update: a pure function of t ----------
  function update(t, ts = 0) { // t: the visual clock; ts: the street clip's clock (street sound time), for the moving cars
    uT.value = t;
    poseCars(ts);
    for (const c of passers) poseOne(c, t);
    poseBird(t);
  }
  update(0);

  // overview only: the café's neighbours and fenced back yards (neither can be seen from the seat, walls are opaque)
  nearProps.forEach((p) => { p.mesh = (meshes[p.key] || [])[0]; });
  blockers.forEach((b) => { b.meshes = meshes[b.bucket] || []; });
  let overviewOn = false;
  // does the segment from (ax, ay, az) to (bx, by, bz) cross the box? (slab test)
  function segHitsBox(ax, ay, az, bx, by, bz, x0, x1, y1, z0, z1) {
    let t0 = 0, t1 = 1;
    const slab = (a, d, lo, hi) => {
      if (Math.abs(d) < 1e-9) return a >= lo && a <= hi;
      let u = (lo - a) / d, v = (hi - a) / d;
      if (u > v) { const k = u; u = v; v = k; }
      t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      return t0 <= t1;
    };
    return slab(ax, bx - ax, x0, x1) && slab(ay, by - ay, 0, y1) && slab(az, bz - az, z0, z1);
  }
  // points the camera must be able to see: the room centre, its corners (pulled in a little) and the seat
  const SEE = [[0.9, 0.3, 0.1], [-3.4, 0.3, -3.0], [5.2, 0.3, -3.0], [-3.4, 0.3, 4.4], [5.2, 0.3, 4.4], [0, 0.3, 0], [0.9, 1.5, 0.1]];
  const PAD = 0.4; // keeps a building whose corner grazes the view out of the frame too
  // overview, per frame from the camera position: a tree or lamp standing between the camera and the café room is hidden;
  // so is any building (neighbour or across the street) whose padded box the camera-to-room segments cross
  function updateView(camera) {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const tx = 0.9, tz = 0.1; // room centre
    for (const p of nearProps) {
      if (!p.mesh) continue;
      let hide = false;
      if (overviewOn) {
        const dx = tx - cx, dz = tz - cz, l2 = dx * dx + dz * dz;
        const s = clamp(((p.x - cx) * dx + (p.z - cz) * dz) / l2, 0, 1);
        const d = Math.hypot(cx + dx * s - p.x, cz + dz * s - p.z);
        const rayY = cy * (1 - s);
        hide = (s < 0.97 && d < 3.2 && rayY < p.h + 1.5) || p.z > -4.5; // props beside and behind the café stay out of the frame
      }
      p.mesh.visible = !hide;
    }
    for (const b of blockers) {
      let hide = false;
      if (overviewOn) {
        for (const [px, py, pz] of SEE) {
          if (segHitsBox(cx, cy, cz, px, py, pz, b.x0 - PAD, b.x1 + PAD, b.h + 0.5, b.z0 - PAD, b.z1 + PAD)) { hide = true; break; }
        }
      }
      for (const m of b.meshes) m.visible = b.onlyOverview ? overviewOn && !hide : !hide;
    }
  }
  function setOverview(on) {
    overviewOn = on;
    blockers.forEach((b) => b.meshes.forEach((m) => { m.visible = b.onlyOverview ? on : true; }));
    (meshes.upper || []).forEach((m) => { m.visible = !on; }); // the café's own upper storey would cover the cutaway
    (meshes['tex:signs'] || []).forEach((m) => { m.visible = !on; }); // and so would its signs
    (meshes.yard || []).forEach((m) => { m.visible = on; });
  }
  setOverview(false);

  // Where the chalk sign's front face is on screen, as { x, y, w, h } in stage pixels (the box around its four corners), or
  // null: no sign in this build, or a corner is behind the camera. cafe.js calls it after the camera has moved.
  const _v = new THREE.Vector3();
  function signRect(camera, W, H) {
    if (!signCorners) return null;
    camera.updateMatrixWorld();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of signCorners) {
      _v.copy(c).project(camera);
      if (!(_v.z > -1 && _v.z < 1)) return null;
      const x = (_v.x * 0.5 + 0.5) * W, y = (-_v.y * 0.5 + 0.5) * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // The chalk sign's front face as four screen points { tl, tr, br, bl } in stage pixels, or null: no sign, a corner behind the
  // camera, or the face seen from behind (its corners no longer run clockwise on screen). Runs only on the street beat on phones.
  function signQuad(camera, W, H) {
    if (!signCorners) return null;
    camera.updateMatrixWorld();
    const q = [];
    for (const c of signCorners) {
      _v.copy(c).project(camera);
      if (!(_v.z > -1 && _v.z < 1)) return null;
      q.push({ x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H });
    }
    const tl = q[0], tr = q[1], br = q[3], bl = q[2], ring = [tl, tr, br, bl];
    let area = 0;
    for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; area += (a.x * b.y - b.x * a.y) / 2; }
    return area > 0 ? { tl, tr, br, bl } : null;
  }

  return { group, update, setOverview, updateView, meshes, signRect, signQuad, signCanvas };
}
