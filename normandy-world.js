// Normandy toon world: villages along the real road (normandy-villages.json), farms,
// and lots of small props — all baked into a few merged vertex-coloured meshes per
// 600 m tile (Messenger-style: flat colours from a palette, merged geometry,
// few draw calls, outlines only near the camera).
import * as THREE from 'three';
import { toonMat, makeOutline } from './normandy-toon.js';
import { placeIGNBuildings, addLanes, addIGNLandmarks } from './normandy-ign-build.js';
import { addBroglieMairie } from './broglie-mairie.js';

let seed = 4242;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = (a) => a[Math.floor(rand() * a.length) % a.length];
const lin = (hex) => new THREE.Color(hex); // sRGB hex -> linear (ColorManagement)

const K = {
  wall: [0xf6eedb, 0xf3e1cc, 0xf8ebc4, 0xfbf7ef, 0xf1d9c4, 0xe9e4d2],
  pastel: [0xf3d3c8, 0xd9e6c8, 0xf6e3a8],
  beam: [0x6a4330, 0x5a3a2c, 0x7a4a32, 0x4f5d6a],
  roofSlate: [0x56657a, 0x4c596c, 0x63708a],
  roofTile: [0xa9573e, 0xb4683f, 0x8f4a36],
  thatch: [0xc89a52, 0xd0a65e, 0xbf9150],
  stone: [0xd8c9a8, 0xcdbd9c, 0xe0d3b6],
  shutter: [0x4f86b5, 0x5a9a6e, 0xb94a3e, 0x6b8fb8, 0xe0e4e8, 0x2f6f63],
  door: [0x4c7a5a, 0x8a3b2e, 0x3f6694, 0x6a4330],
  glass: 0x3f6f9a, frame: 0xfbfaf4, chimney: 0xb4644a, ridge: 0x5d8a3c,
  wood: 0x9a7350, woodDark: 0x6e5038, white: 0xf4f1ea, straw: 0xe2c46a, strawDark: 0xc9a54e,
  cowWhite: 0xf5f1e8, cowBrown: 0x7a4a2e, cowPink: 0xe7a9a0, green: 0x4f9a3e, grass: 0x6fb64c,
  flower: [0xe8423a, 0xfaf6ee, 0xf2c94c, 0x6f7fe0, 0xc069c8, 0xf08fb0],
  cloth: [0xffffff, 0xf3a6a0, 0x8cc4ec, 0xf6dc78, 0xa8d8a0],
  bike: [0xd9412f, 0x2f6fc0, 0x2e9e6e, 0xf0b432, 0x333a44],
};

// ---------- geometry builder (local space, non-indexed, flat normals) ----------
export class B {
  constructor() { this.p = []; this.n = []; this.c = []; this.d = []; }
  // push a THREE geometry with colour; outline direction from part centre
  geo(g, color, mat = null, smooth = false) {
    const gg = g.index ? g.toNonIndexed() : g;
    if (mat) gg.applyMatrix4(mat);
    if (!gg.attributes.normal || !smooth) gg.computeVertexNormals();
    gg.computeBoundingBox(); const ctr = gg.boundingBox.getCenter(new THREE.Vector3());
    const P = gg.attributes.position, N = gg.attributes.normal, col = lin(color);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      this.p.push(x, y, z); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(col.r, col.g, col.b);
      let dx = x - ctr.x, dy = y - ctr.y, dz = z - ctr.z; const L = Math.hypot(dx, dy, dz) || 1; this.d.push(dx / L, dy / L, dz / L);
    }
    return this;
  }
  // fast path: writes the 12 triangles directly (thousands of boxes per load)
  box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    const col = lin(color), hw = w / 2, hh = h / 2, hd = d / 2;
    let R = null;
    if (rx || ry || rz) R = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))).elements;
    const tf = (a, b, c) => R ? [R[0] * a + R[3] * b + R[6] * c, R[1] * a + R[4] * b + R[7] * c, R[2] * a + R[5] * b + R[8] * c] : [a, b, c];
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [nx, ny, nz] of faces) {
      const u = nx ? [0, 1, 0] : [1, 0, 0], v = nz ? [0, 1, 0] : [0, 0, 1];
      const corner = (su, sv) => [nx * hw + (u[0] * su + v[0] * sv) * hw, ny * hh + (u[1] * su + v[1] * sv) * hh, nz * hd + (u[2] * su + v[2] * sv) * hd];
      let q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      // winding: counter-clockwise seen from outside
      const e1 = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], e2 = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (cr[0] * nx + cr[1] * ny + cr[2] * nz < 0) q = [q[0], q[3], q[2], q[1]];
      const N = tf(nx, ny, nz);
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const [lx, ly, lz] = q[i], P = tf(lx, ly, lz);
        const ux = lx / (hw || 1), uy = ly / (hh || 1), uz = lz / (hd || 1), L = Math.hypot(ux, uy, uz) || 1;
        const D = tf(ux / L, uy / L, uz / L);
        this.p.push(P[0] + x, P[1] + y, P[2] + z); this.n.push(N[0], N[1], N[2]); this.c.push(col.r, col.g, col.b); this.d.push(D[0], D[1], D[2]);
      }
    }
    return this;
  }
  cyl(r0, r1, h, seg, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    return this.geo(new THREE.CylinderGeometry(r0, r1, h, seg), color, m);
  }
  blob(r, x, y, z, color, sy = 1, detail = 0) {
    const g = new THREE.IcosahedronGeometry(r, detail); g.scale(1, sy, 1); g.translate(x, y, z);
    return this.geo(g, color, null, detail > 0);
  }
  // gable roof prism, ridge along X, base centred at (x,y,z)
  gable(w, h, d, x, y, z, color) {
    const v = [-w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, 0, d / 2, -w / 2, 0, d / 2, -w / 2, h, 0, w / 2, h, 0];
    const tri = [0, 4, 5, 0, 5, 1, 3, 2, 5, 3, 5, 4, 0, 3, 4, 1, 5, 2];
    const pos = []; for (const i of tri) pos.push(v[i * 3] + x, v[i * 3 + 1] + y, v[i * 3 + 2] + z);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return this.geo(g, color);
  }
  get tris() { return this.p.length / 9; }
}

// ---------- tile baker ----------
export class Baker {
  constructor(tile = 600) { this.tile = tile; this.tiles = new Map(); this.tris = 0; }
  bucket(x, z, kind) {
    const k = `${Math.floor(x / this.tile)},${Math.floor(z / this.tile)}`;
    let t = this.tiles.get(k); if (!t) { t = {}; this.tiles.set(k, t); }
    return t[kind] || (t[kind] = { p: [], n: [], c: [], d: [] });
  }
  add(b, x, y, z, rotY, kind, s = 1) {
    const T = this.bucket(x, z, kind), cs = Math.cos(rotY), sn = Math.sin(rotY);
    const { p, n, c, d } = b;
    for (let i = 0; i < p.length; i += 3) {
      const lx = p[i] * s, ly = p[i + 1] * s, lz = p[i + 2] * s;
      T.p.push(x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs);
      T.n.push(n[i] * cs + n[i + 2] * sn, n[i + 1], -n[i] * sn + n[i + 2] * cs);
      T.d.push(d[i] * cs + d[i + 2] * sn, d[i + 1], -d[i] * sn + d[i + 2] * cs);
      T.c.push(c[i], c[i + 1], c[i + 2]);
    }
    this.tris += p.length / 9;
  }
  build(scene, mat, opts = {}) {
    const KIND = opts.kinds || { big: { far: 2200, shadow: true, outline: true }, det: { far: 430, shadow: false, outline: false }, small: { far: 520, shadow: false, outline: true }, tiny: { far: 260, shadow: false, outline: false } };
    const chunks = [];
    for (const t of this.tiles.values()) for (const [kind, a] of Object.entries(t)) {
      if (!a.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(a.c, 3));
      g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(a.d, 3));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat), cfg = KIND[kind]; mesh.name = (opts.name || 'world') + '-' + kind;
      mesh.castShadow = cfg.shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      const ch = { mesh, far: cfg.far, center: g.boundingSphere.center, radius: g.boundingSphere.radius, ol: null };
      if (cfg.outline) { ch.ol = makeOutline(mesh); ch.ol.matrixAutoUpdate = false; scene.add(ch.ol); }
      chunks.push(ch);
    }
    (window._coastUpdaters = window._coastUpdaters || []).push((camera) => {
      const cp = camera.position;
      for (const ch of chunks) {
        const dd = Math.max(0, Math.hypot(ch.center.x - cp.x, ch.center.z - cp.z) - ch.radius);
        ch.mesh.visible = dd < ch.far;
        if (ch.ol) ch.ol.visible = dd < 380;
      }
    });
    return chunks.length;
  }
}

// ---------- buildings (local: width w along X, depth d along Z, front faces +Z) ----------
function windowAt(b, x, y, zf, w, h, shutter, side = 'z') {
  // white frame, blue glass, pane cross, two shutters — slightly proud of the wall
  const o = 0.06;
  if (side === 'z') {
    b.box(w + 0.2, h + 0.2, 0.06, x, y, zf + o, K.frame);
    b.box(w, h, 0.07, x, y, zf + o + 0.02, K.glass);
    b.box(0.07, h, 0.08, x, y, zf + o + 0.04, K.frame);
    if (shutter) { b.box(w * 0.5, h + 0.1, 0.06, x - w * 0.78, y, zf + o, shutter); b.box(w * 0.5, h + 0.1, 0.06, x + w * 0.78, y, zf + o, shutter); }
  } else {
    b.box(0.06, h + 0.2, w + 0.2, zf + o, y, x, K.frame);
    b.box(0.07, h, w, zf + o + 0.02, y, x, K.glass);
  }
}
function roofAndChimney(b, w, d, h, roofCol, roofH, chimneyAt, chimCol = K.chimney) {
  b.gable(w * 1.12, roofH, d * 1.2, 0, h, 0, roofCol);
  if (chimneyAt) b.box(0.75, roofH * 0.6 + 1.0, 0.75, chimneyAt * w * 0.32, h + roofH * 0.45 + 0.4, -d * 0.12, chimCol);
}
function timbered(w, d, h) {
  const b = new B(), wall = pick(K.wall), beam = pick(K.beam), sh = rand() < 0.6 ? pick(K.shutter) : null;
  b.box(w, h, d, 0, h / 2, 0, wall);
  b.box(w + 0.1, 0.5, d + 0.1, 0, 0.25, 0, 0xb9ad98); // stone plinth
  const zf = d / 2, bt = 0.18;
  for (const s of [1, -1]) {
    const z = s * (zf + 0.04);
    const nPost = Math.max(3, Math.round(w / 1.3));
    for (let i = 0; i <= nPost; i++) b.box(bt, h - 0.5, 0.08, -w / 2 + (i / nPost) * w, (h + 0.5) / 2, z, beam);
    b.box(w, bt, 0.08, 0, h * 0.55, z, beam); b.box(w, bt, 0.08, 0, h - 0.08, z, beam); b.box(w, bt, 0.08, 0, 0.55, z, beam);
    // braces
    const L = Math.hypot(w / nPost, h * 0.42);
    b.box(bt, L, 0.08, -w / 2 + w / nPost / 2, h * 0.77, z, beam, 0, 0, Math.atan2(w / nPost, h * 0.42));
    b.box(bt, L, 0.08, w / 2 - w / nPost / 2, h * 0.77, z, beam, 0, 0, -Math.atan2(w / nPost, h * 0.42));
  }
  for (const s of [1, -1]) { const x = s * (w / 2 + 0.04); b.box(0.08, h - 0.5, bt, x, (h + 0.5) / 2, 0, beam); b.box(0.08, bt, d, x, h * 0.55, 0, beam); b.box(0.08, h - 0.5, bt, x, (h + 0.5) / 2, d / 2 - 0.1, beam); b.box(0.08, h - 0.5, bt, x, (h + 0.5) / 2, -d / 2 + 0.1, beam); }
  windowAt(b, -w * 0.28, h * 0.78, zf, 0.8, 0.9, sh); windowAt(b, w * 0.28, h * 0.78, zf, 0.8, 0.9, sh);
  windowAt(b, -w * 0.3, h * 0.32, zf, 0.9, 1.0, sh);
  b.box(1.0, 1.9, 0.08, w * 0.15, 0.95 + 0.25, zf + 0.06, pick(K.door));
  return b;
}
function makeHouse(type) {
  let b, w, d, h;
  if (type === 'thatch') {
    w = 8 + rand() * 3; d = 5 + rand(); h = 2.7 + rand() * 0.3;
    b = timbered(w, d, h);
    const rh = d * 0.95, col = pick(K.thatch);
    b.gable(w * 1.16, rh, d * 1.34, 0, h - 0.2, 0, col);
    b.box(w * 1.12, 0.45, 0.9, 0, h - 0.2 + rh - 0.1, 0, K.ridge); // planted iris ridge
    b.box(0.8, 1.6, 0.8, w * 0.36, h + rh * 0.75, 0, K.chimney);
  } else if (type === 'stone') {
    w = 10 + rand() * 4; d = 6 + rand(); h = 4.6 + rand() * 0.8;
    b = new B(); const st = pick(K.stone), sh = pick(K.shutter);
    b.box(w, h, d, 0, h / 2, 0, st);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let y = 0.4; y < h; y += 0.9) b.box(0.5, 0.42, 0.5, sx * (w / 2 - 0.22), y, sz * (d / 2 - 0.22), 0xefe6d2); // quoins
    for (const x of [-0.33, 0, 0.33]) { windowAt(b, x * w, h * 0.72, d / 2, 0.9, 1.2, sh); if (x) windowAt(b, x * w, h * 0.3, d / 2, 0.9, 1.2, sh); }
    b.box(1.1, 2.1, 0.08, 0, 1.05, d / 2 + 0.06, pick(K.door));
    roofAndChimney(b, w, d, h, pick(K.roofSlate), d * 0.62, 0);
    b.box(0.8, 1.8, 0.9, w * 0.47, h + 1.6, 0, 0xcdbd9c); b.box(0.8, 1.8, 0.9, -w * 0.47, h + 1.6, 0, 0xcdbd9c);
  } else if (type === 'barn') {
    w = 13 + rand() * 4; d = 7 + rand() * 1.5; h = 4.2 + rand() * 0.6;
    b = new B(); const wc = rand() < 0.5 ? 0x8a4f3a : 0x7a6a58;
    b.box(w, h, d, 0, h / 2, 0, wc);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 1.0) b.box(0.08, h, 0.06, x, h / 2, d / 2 + 0.03, 0x5a3a2c); // planks
    b.box(3.6, 3.4, 0.1, 0, 1.7, d / 2 + 0.07, 0x5a3a2c);
    b.box(3.4, 0.12, 0.12, 0, 1.7, d / 2 + 0.13, 0xd8c9a8, 0, 0, 0.75); b.box(3.4, 0.12, 0.12, 0, 1.7, d / 2 + 0.13, 0xd8c9a8, 0, 0, -0.75);
    b.gable(w * 1.06, d * 0.5, d * 1.16, 0, h, 0, pick(K.roofTile));
  } else {
    w = 7.5 + rand() * 2.5; d = 5 + rand() * 1.3; h = 3.4 + rand() * 0.8;
    b = timbered(w, d, h);
    roofAndChimney(b, w, d, h, rand() < 0.55 ? pick(K.roofSlate) : pick(K.roofTile), d * 0.72, rand() < 0.5 ? 1 : -1);
  }
  return { b, w, d, h };
}

// ---------- props ----------
const P = {};
function buildProps() {
  let b;
  // 3 m post-and-rail fence segment along X (wood / white stud-farm fence)
  for (const [k, c] of [['fenceWood', K.wood], ['fenceWhite', K.white]]) {
    b = new B(); b.box(0.14, 1.2, 0.14, -1.5, 0.6, 0, c); b.box(3.0, 0.12, 0.07, 0, 0.95, 0, c); b.box(3.0, 0.12, 0.07, 0, 0.5, 0, c); P[k] = b;
  }
  b = new B(); for (let x = -1.3; x <= 1.31; x += 0.52) b.box(0.09, 0.95, 0.04, x, 0.47, 0, K.white); b.box(2.8, 0.08, 0.05, 0, 0.7, -0.03, K.white); b.box(2.8, 0.08, 0.05, 0, 0.3, -0.03, K.white); P.picket = b;
  // five-bar gate with posts
  b = new B(); b.box(0.22, 1.5, 0.22, -1.8, 0.75, 0, K.woodDark); b.box(0.22, 1.5, 0.22, 1.8, 0.75, 0, K.woodDark);
  for (let i = 0; i < 5; i++) b.box(3.4, 0.09, 0.06, 0, 0.3 + i * 0.22, 0, K.white);
  b.box(0.09, 1.0, 0.06, 0, 0.74, 0, K.white); b.box(0.08, 1.4, 0.06, 0, 0.74, 0.02, K.white, 0, 0, 1.05); P.gate = b;
  // mailboxes
  P.mail = [0xf2c230, 0x3f7a4a, 0xc0392b].map((c) => { const m = new B(); m.box(0.08, 1.0, 0.08, 0, 0.5, 0, K.woodDark); m.box(0.42, 0.34, 0.3, 0, 1.15, 0, c); m.box(0.3, 0.04, 0.02, 0, 1.22, 0.16, 0x333a44); return m; });
  // bench
  b = new B(); b.box(1.6, 0.07, 0.42, 0, 0.45, 0, 0x5a9a6e); b.box(1.6, 0.36, 0.06, 0, 0.75, -0.2, 0x5a9a6e, -0.15);
  for (const x of [-0.7, 0.7]) { b.box(0.06, 0.45, 0.4, x, 0.22, 0, 0x333a44); } P.bench = b;
  // bikes (leaning: built upright, tilted in placement via rz)
  P.bike = K.bike.map((c) => { const m = new B(); const tz = 0.18;
    for (const x of [-0.52, 0.52]) m.geo(new THREE.TorusGeometry(0.33, 0.035, 4, 12), 0x2b2f36, new THREE.Matrix4().makeRotationZ(tz).setPosition(x, 0.35, 0));
    m.box(1.0, 0.05, 0.05, 0, 0.62, 0, c, 0, 0, tz); m.box(0.05, 0.5, 0.05, -0.15, 0.48, 0, c, 0, 0, 0.35 + tz); m.box(0.7, 0.05, 0.05, -0.2, 0.36, 0, c, 0, 0, -0.55 + tz);
    m.box(0.25, 0.05, 0.12, -0.25, 0.86, 0, 0x2b2f36, 0, 0, tz); m.box(0.05, 0.05, 0.5, 0.42, 0.95, 0, 0x2b2f36); m.box(0.25, 0.18, 0.3, 0.58, 0.82, 0, 0xf6e3a8);
    return m; });
  // washing line
  b = new B(); b.box(0.08, 2.0, 0.08, -2.4, 1.0, 0, K.woodDark); b.box(0.08, 2.0, 0.08, 2.4, 1.0, 0, K.woodDark); b.box(4.8, 0.02, 0.02, 0, 1.85, 0, 0xdddddd);
  for (let i = 0; i < 5; i++) { const ww = 0.5 + rand() * 0.4; b.box(ww, 0.6 + rand() * 0.4, 0.03, -1.8 + i * 0.9, 1.5 - rand() * 0.15, 0, pick(K.cloth)); } P.washing = b;
  // woodpile
  b = new B(); for (let r = 0; r < 3; r++) for (let i = 0; i < 6 - r; i++) b.cyl(0.14, 0.14, 1.0, 6, -0.75 + i * 0.3 + r * 0.15, 0.15 + r * 0.26, 0, i % 2 ? 0x9a6a44 : 0x8a5c3a, Math.PI / 2); P.wood = b;
  // round bale + haystack + milk churns
  b = new B(); b.cyl(0.75, 0.75, 1.2, 10, 0, 0.75, 0, K.straw, Math.PI / 2); b.cyl(0.55, 0.55, 1.22, 10, 0, 0.75, 0, K.strawDark, Math.PI / 2); P.bale = b;
  b = new B(); b.blob(2.0, 0, 1.5, 0, K.straw, 1.1, 1); b.blob(1.2, 0, 3.3, 0, K.strawDark, 0.9, 1); P.stack = b;
  b = new B(); for (const x of [-0.25, 0.25]) { b.cyl(0.18, 0.2, 0.6, 8, x, 0.3, 0, 0xc9d2da); b.cyl(0.1, 0.12, 0.14, 8, x, 0.66, 0, 0xc9d2da); } P.churn = b;
  // hollyhocks against a wall
  b = new B(); for (const x of [-0.4, 0, 0.45]) { const hh = 1.6 + rand() * 0.6; b.box(0.05, hh, 0.05, x, hh / 2, 0, 0x4f9a3e); for (let y = 0.7; y < hh; y += 0.25) b.blob(0.11, x, y, 0.05, pick([0xf08fb0, 0xe8423a, 0xfaf6ee, 0xc069c8])); } P.hollyhock = b;
  // Normande cow: white with brown patches and "spectacles"
  b = new B(); const cw = K.cowWhite, cb = K.cowBrown;
  b.box(1.7, 0.75, 0.72, 0, 1.0, 0, cw);
  b.box(0.7, 0.5, 0.74, 0.3, 1.12, 0, cb); b.box(0.45, 0.4, 0.74, -0.55, 0.95, 0, cb);
  b.box(0.45, 0.42, 0.38, 1.05, 1.18, 0, cw); b.box(0.2, 0.12, 0.4, 1.12, 1.3, 0, cb); b.box(0.12, 0.2, 0.32, 1.3, 1.05, 0, K.cowPink);
  b.box(0.08, 0.08, 0.6, 1.0, 1.42, 0, 0xe8e2d0); b.box(0.12, 0.08, 0.12, 0.95, 1.38, 0.25, cb); b.box(0.12, 0.08, 0.12, 0.95, 1.38, -0.25, cb);
  for (const [x, z] of [[0.62, 0.24], [0.62, -0.24], [-0.62, 0.24], [-0.62, -0.24]]) b.box(0.15, 0.65, 0.15, x, 0.32, z, cw);
  b.box(0.25, 0.12, 0.3, -0.1, 0.6, 0, K.cowPink); b.box(0.05, 0.6, 0.05, -0.88, 0.85, 0, cw);
  P.cow = b;
  // grazing variant (head down)
  b = new B(); b.box(1.7, 0.75, 0.72, 0, 1.0, 0, cw); b.box(0.7, 0.5, 0.74, -0.2, 1.12, 0, cb);
  b.box(0.42, 0.38, 0.36, 1.0, 0.55, 0, cw, 0, 0, -0.9); b.box(0.2, 0.12, 0.38, 1.05, 0.66, 0, cb); b.box(0.12, 0.18, 0.3, 1.12, 0.3, 0, K.cowPink);
  for (const [x, z] of [[0.62, 0.24], [0.62, -0.24], [-0.62, 0.24], [-0.62, -0.24]]) b.box(0.15, 0.65, 0.15, x, 0.32, z, cw);
  P.cowGraze = b;
  // wildflower tufts (tiny bucket, no outline)
  P.flowers = [0, 1, 2, 3, 4, 5].map((i) => { const m = new B(); m.blob(0.35, 0, 0.15, 0, K.grass, 0.5); const c = K.flower[i];
    for (let k = 0; k < 5; k++) { const a = rand() * 6.28, r = 0.1 + rand() * 0.3, hh = 0.35 + rand() * 0.35; m.blob(0.08, Math.cos(a) * r, hh, Math.sin(a) * r, c); }
    if (i === 1) m.blob(0.05, 0, 0.5, 0, 0xf2c94c); return m; });
  // French milestone (borne) : white with red top
  b = new B(); b.box(0.5, 0.7, 0.25, 0, 0.35, 0, 0xf4f1ea); b.cyl(0.25, 0.25, 0.25, 8, 0, 0.7, 0, 0xd9412f, Math.PI / 2); P.borne = b;
  // wayside calvary cross on a stone base
  b = new B(); b.box(1.2, 0.6, 1.2, 0, 0.3, 0, 0xcdbd9c); b.box(0.2, 3.2, 0.2, 0, 2.2, 0, 0x6e5038); b.box(1.3, 0.18, 0.18, 0, 3.0, 0, 0x6e5038); P.cross = b;
  // well
  b = new B(); b.cyl(0.9, 0.95, 0.8, 10, 0, 0.4, 0, 0xcdbd9c); b.box(0.12, 1.6, 0.12, -0.75, 1.4, 0, K.woodDark); b.box(0.12, 1.6, 0.12, 0.75, 1.4, 0, K.woodDark); b.gable(1.9, 0.6, 1.3, 0, 2.2, 0, K.roofTile[0]); P.well = b;
}

// ---------- world ----------
// spatial hash of circles (houses / reserved plots) so 'is this spot free' stays cheap with ~3000 real buildings
class CircleGrid {
  constructor(cell = 48) { this.cell = cell; this.m = new Map(); this.all = []; }
  add(h) {
    const c = this.cell, r = h.r || 0; this.all.push(h);
    for (let i = Math.floor((h.x - r) / c); i <= Math.floor((h.x + r) / c); i++) for (let j = Math.floor((h.z - r) / c); j <= Math.floor((h.z + r) / c); j++) { const k = i * 100003 + j; let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(h); }
  }
  hit(x, z, r) {
    const c = this.cell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      const l = this.m.get(i * 100003 + j); if (!l) continue;
      for (const h of l) if (Math.hypot(h.x - x, h.z - z) < (h.r || 0) + r) return true;
    }
    return false;
  }
}

export function addNormandyWorld(scene, track, terrain, villagesData = [], ign = null) {
  buildProps();
  const { pts, cum, length } = track;
  const along = (d) => {
    d = Math.max(0, Math.min(length, d));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const A = pts[lo], Bp = pts[hi], s = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / s;
    const tx = (Bp.x - A.x) / s, tz = (Bp.z - A.z) / s;
    return { x: A.x + (Bp.x - A.x) * t, z: A.z + (Bp.z - A.z) * t, tx, tz, nx: -tz, nz: tx };
  };
  const bake = new Baker(600), houses = (terrain.reserved || []).map((r) => ({ ...r, type: 'reserved' })), stats = { buildings: 0, props: {} };
  const grid = new CircleGrid(); for (const h of houses) grid.add(h);
  const count = (k) => { stats.props[k] = (stats.props[k] || 0) + 1; };
  const free = (x, z, r) => !grid.hit(x, z, r);
  const addHouse = (h) => { houses.push(h); grid.add(h); };
  terrain.nearHouse = (x, z, pad = 2) => grid.hit(x, z, pad);
  // real side lanes first (buildings, fences, trees keep off them)
  const lanes = ign && ign.lanes ? addLanes(scene, ign, terrain) : null;
  if (lanes) { stats.lanes = lanes.stats; terrain.onLane = lanes.hit; }
  const blocked = (x, z) => (terrain.wet && terrain.wet(x, z, 0.6)) || (lanes && lanes.hit(x, z, 0.3)) || (terrain.noProps && terrain.noProps(x, z));
  const ground = (x, z, w, d, rot) => {
    let y = Infinity; const c = Math.cos(rot), s = Math.sin(rot);
    for (const [lx, lz] of [[0, 0], [w / 2, d / 2], [-w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]]) y = Math.min(y, terrain.heightAt(x + lx * c + lz * s, z - lx * s + lz * c));
    return y;
  };
  const prop = (b, x, z, rot, kind, name, s = 1, dy = 0) => { if (blocked(x, z)) return; bake.add(b, x, terrain.heightAt(x, z) - 0.05 + dy, z, rot, kind, s); count(name); };
  // local offset from a building frame
  const loc = (h, lx, lz) => ({ x: h.x + lx * Math.cos(h.rot) + lz * Math.sin(h.rot), z: h.z - lx * Math.sin(h.rot) + lz * Math.cos(h.rot) });

  const placeBuilding = (type, x, z, rot, opts = {}) => {
    const { b, w, d, h } = makeHouse(type);
    const r = Math.hypot(w, d) * 0.5 + 1.5;
    if (!free(x, z, r) || terrain.distTo(x, z) < r + 3.2 || terrain.slopeAt(x, z) > 0.3) return null;
    const y = ground(x, z, w, d, rot) - 0.2;
    bake.add(b, x, y, z, rot, 'big');
    const H = { x, z, y, rot, w, d, h, r, type }; addHouse(H); stats.buildings++;
    return H;
  };
  // garden dressing around a house (front faces the road)
  const dress = (H, roadSide) => {
    if (H.type === 'barn') return;
    if (rand() < 0.55) { const p = loc(H, H.w * 0.5 + 0.5, H.d * 0.2); prop(pick(P.bike), p.x, p.z, H.rot + Math.PI / 2, 'small', 'bike'); }
    if (rand() < 0.5) { const p = loc(H, -H.w * 0.1, H.d / 2 + 0.45); prop(P.hollyhock, p.x, p.z, H.rot, 'small', 'hollyhock'); }
    if (rand() < 0.4) { const p = loc(H, 0, -H.d / 2 - 5); prop(P.washing, p.x, p.z, H.rot, 'small', 'washing'); }
    if (rand() < 0.4) { const p = loc(H, -H.w / 2 - 0.6, -H.d * 0.1); prop(P.wood, p.x, p.z, H.rot + Math.PI / 2, 'small', 'woodpile'); }
    if (roadSide) {
      // picket fence along the front garden + mailbox by the gate
      const fz = H.d / 2 + 3.2;
      for (let lx = -H.w / 2; lx < H.w / 2 - 1; lx += 2.8) { if (Math.abs(lx + 1.4) < 1.0) continue; const p = loc(H, lx + 1.4, fz); if (terrain.distTo(p.x, p.z) > 4.2) prop(P.picket, p.x, p.z, H.rot, 'small', 'picket'); }
      const m = loc(H, 1.6, fz + 0.3); if (terrain.distTo(m.x, m.z) > 3.6) prop(pick(P.mail), m.x, m.z, H.rot, 'small', 'mailbox');
      for (let k = 0; k < 3; k++) { const p = loc(H, (rand() - 0.5) * H.w, fz - 0.8); prop(pick(P.flowers), p.x, p.z, rand() * 6, 'tiny', 'flowers', 1.3); }
    }
  };

  // ----- villages from the real village list (entry/exit km) -----
  const villageRanges = [];
  const churchSites = [];
  if (ign && ign.b) {
    // real buildings at their IGN BD TOPO positions (replaces the procedural villages and farms)
    for (const v of villagesData) villageRanges.push([v.entry_km * 1000 - 30, Math.max(v.exit_km * 1000 + 30, v.entry_km * 1000 + 200)]);
    // keep the village sign spots clear (both sides, entries and exits)
    for (const v of villagesData) for (const d of [v.entry_km * 1000 || 35, v.exit_km * 1000]) { const p = along(d); for (const sd of [1, -1]) addHouse({ x: p.x + p.nx * sd * 4.5, z: p.z + p.nz * sd * 4.5, r: 2.6, type: 'sign' }); }
    stats.landmarks = addIGNLandmarks({ bake, addHouse }, ign, terrain);
    stats.broglieMairie = addBroglieMairie(scene, ign, terrain);
    stats.ign = placeIGNBuildings({ bake, road: terrain.roadQ, addHouse }, ign, terrain, { lanes });
    stats.buildings = stats.ign.placed;
    for (const H of houses) {
      if (!H.ign || (H.kind !== 'H' && H.kind !== 'M') || H.w > 24) continue;
      const dr = terrain.distTo(H.x, H.z);
      if (dr < 45) dress(H, rand() < 0.75);
      else if (dr < 110 && rand() < 0.25) dress(H, false);
    }
    // no parked cars on the Normandy route (they did not fit the painted look)
    // benches in the villages
    for (const [d0, d1] of villageRanges) for (let d = d0; d < d1; d += 70 + rand() * 60) for (const sd of [1, -1]) {
      if (rand() > 0.3) continue;
      const q = along(d), bx = q.x + q.nx * sd * 4.4, bz = q.z + q.nz * sd * 4.4;
      if (terrain.distTo(bx, bz) > 3.9 && free(bx, bz, 1)) prop(P.bench, bx, bz, Math.atan2(-q.nx * sd, -q.nz * sd), 'small', 'bench');
    }
  }
  for (const v of (ign && ign.b) ? [] : villagesData) {
    const d0 = v.entry_km * 1000 - 60, d1 = Math.max(v.exit_km * 1000 + 60, d0 + 260);
    villageRanges.push([d0, d1]);
    // church first (landmark), mid-village, 30-45 m off the road
    const mid = along((d0 + d1) / 2);
    for (let t = 0; t < 30; t++) {
      const sd = rand() < 0.5 ? 1 : -1, off = 30 + rand() * 18, dd = (d0 + d1) / 2 + (rand() - 0.5) * 120, p = along(dd);
      const x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off;
      if (terrain.distTo(x, z) < 24 || terrain.slopeAt(x, z) > 0.2 || !free(x, z, 16) || churchSites.some((c) => Math.hypot(c.x - x, c.z - z) < 600)) continue;
      const rot = Math.atan2(p.tx, p.tz) + (rand() - 0.5) * 0.4; // nave roughly parallel to the road
      churchSites.push({ x, z, rot }); addHouse({ x, z, r: 15, type: 'church' });
      const w = loc({ x, z, rot }, 9, -16); prop(P.well, w.x, w.z, rot, 'small', 'well');
      break;
    }
    void mid;
    for (const sd of [1, -1]) {
      for (let d = d0; d < d1; d += 13 + rand() * 9) {
        const p = along(d), off = 11 + rand() * 7, x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off;
        const rot = Math.atan2(-p.nx * sd, -p.nz * sd) + (rand() - 0.5) * 0.12; // facing the road
        const r = rand(), type = r < 0.5 ? 'timber' : r < 0.72 ? 'stone' : r < 0.9 ? 'thatch' : 'barn';
        const H = placeBuilding(type, x, z, rot);
        if (H) dress(H, true);
        if (rand() < 0.12) { const q = along(d + 6), bx = q.x + q.nx * sd * 4.4, bz = q.z + q.nz * sd * 4.4; if (terrain.distTo(bx, bz) > 3.9 && free(bx, bz, 1)) prop(P.bench, bx, bz, Math.atan2(-q.nx * sd, -q.nz * sd), 'small', 'bench'); }
      }
    }
  }
  const inVillage = (d) => villageRanges.some(([a, b]) => d >= a && d <= b);

  // ----- farms and isolated cottages between villages -----
  for (let d = 500; d < length - 300; d += 900 + rand() * 1300) {
    if (inVillage(d) || (ign && ign.b)) continue;
    const p = along(d), sd = rand() < 0.5 ? 1 : -1, off = 30 + rand() * 40;
    const x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off, rot = Math.atan2(-p.nx * sd, -p.nz * sd) + (rand() - 0.5) * 0.3;
    if (rand() < 0.3) { const H = placeBuilding(rand() < 0.5 ? 'thatch' : 'timber', x, z, rot); if (H) dress(H, false); continue; }
    const F = placeBuilding(rand() < 0.6 ? 'stone' : 'timber', x, z, rot);
    if (!F) continue;
    dress(F, false);
    const bp = loc(F, F.w / 2 + 10, -8), barn = placeBuilding('barn', bp.x, bp.z, F.rot + Math.PI / 2);
    const yard = loc(F, -F.w / 2 - 9, -6);
    if (free(yard.x, yard.z, 3)) prop(P.stack, yard.x, yard.z, rand() * 6, 'big', 'haystack');
    const ch = loc(F, 2.5, F.d / 2 + 4); prop(P.churn, ch.x, ch.z, F.rot, 'small', 'churn');
    void barn;
    // farm gate on the road side
    const g = along(d + (rand() - 0.5) * 20), gx = g.x + g.nx * sd * 6.2, gz = g.z + g.nz * sd * 6.2;
    if (terrain.distTo(gx, gz) > 5) { prop(P.gate, gx, gz, Math.atan2(g.tx, g.tz) + Math.PI / 2, 'small', 'gate'); }
  }

  // ----- roadside: fence stretches, milestones, calvaries, wildflowers -----
  const fenceStretch = (d, sd) => { const k = Math.floor(d / 260); const h = Math.sin(k * 91.7 + sd * 13.1) * 43758.5453; return (h - Math.floor(h)) < 0.22; };
  terrain.fenceAt = (d, sd) => inVillage(d) || fenceStretch(d, sd); // vegetation: no road hedge there
  for (const sd of [1, -1]) {
    for (let d = 0; d < length; d += 3) {
      if (inVillage(d)) continue;
      const p = along(d);
      if (fenceStretch(d, sd)) {
        const x = p.x + p.nx * sd * 6.0, z = p.z + p.nz * sd * 6.0;
        if (terrain.distTo(x, z) > 5 && free(x, z, 1)) prop(Math.floor(d / 260) % 3 === 0 ? P.fenceWhite : P.fenceWood, x, z, Math.atan2(p.tx, p.tz) - Math.PI / 2, 'small', 'fence');
      }
      if (rand() < 0.42) {
        const off = 3.5 + rand() * 0.9, x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off;
        if (terrain.distTo(x, z) > 3.3) prop(pick(P.flowers), x, z, rand() * 6.28, 'tiny', 'flowers', 0.8 + rand() * 0.5);
      }
    }
  }
  for (let d = 1000; d < length; d += 1000) { const p = along(d), x = p.x + p.nx * 3.9, z = p.z + p.nz * 3.9; if (terrain.distTo(x, z) > 3.6) prop(P.borne, x, z, Math.atan2(p.tx, p.tz) + Math.PI / 2, 'small', 'milestone'); }
  for (let d = 2300; d < length; d += 3100 + rand() * 1500) { if (inVillage(d)) continue; const p = along(d), sd = rand() < 0.5 ? 1 : -1, x = p.x + p.nx * sd * 8, z = p.z + p.nz * sd * 8; if (terrain.distTo(x, z) > 6 && free(x, z, 2)) prop(P.cross, x, z, Math.atan2(p.tx, p.tz), 'big', 'calvary'); }

  // ----- cows in pastures, bales in harvested wheat fields -----
  let herds = 0, bales = 0;
  for (let t = 0; t < 4000 && herds < 70; t++) {
    const p = along(rand() * length), sd = rand() < 0.5 ? 1 : -1, off = 18 + rand() * 120;
    const x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off, zc = terrain.classify(x, z);
    if ((zc !== 'pasture' && zc !== 'meadow') || terrain.fieldKind(x, z) !== 'grass' || terrain.distTo(x, z) < 14 || !free(x, z, 8)) continue;
    const n = 2 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const cx = x + (rand() - 0.5) * 22, cz = z + (rand() - 0.5) * 22;
      if (terrain.classify(cx, cz) === 'hedgerow' || terrain.distTo(cx, cz) < 10 || terrain.slopeAt(cx, cz) > 0.3) continue;
      prop(rand() < 0.5 ? P.cow : P.cowGraze, cx, cz, rand() * 6.28, 'big', 'cow', 0.95 + rand() * 0.1);
    }
    herds++;
    if (herds <= 12) (stats.herdAt = stats.herdAt || []).push([Math.round(x), Math.round(z)]);
  }
  for (let t = 0; t < 5000 && bales < 260; t++) {
    const p = along(rand() * length), sd = rand() < 0.5 ? 1 : -1, off = 14 + rand() * 260;
    const x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off;
    if (terrain.fieldKind(x, z) !== 'wheat' || terrain.classify(x, z) === 'hedgerow' || terrain.distTo(x, z) < 10 || !free(x, z, 3)) continue;
    prop(P.bale, x, z, rand() * 6.28, 'big', 'bale'); bales++;
  }

  terrain.houses = houses.filter((h) => h.type !== 'church' && h.type !== 'reserved' && h.type !== 'car' && h.type !== 'chateau' && h.type !== 'sign');
  terrain.allHouses = houses;
  terrain.inVillage = inVillage;
  const chunks = bake.build(scene, toonMat({ vertexColors: true }));
  stats.chunks = chunks; stats.tris = Math.round(bake.tris);
  if (localStorage.getItem('vv.debug') === '1') { window._normandyWorld = { houses, churchSites, stats }; }
  return { stats, churchSites };
}
