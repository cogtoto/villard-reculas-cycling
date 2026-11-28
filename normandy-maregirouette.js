// La Mare-Girouette (Le Beuron): the long half-timbered house and garden where the
// Normandy ride starts, modelled from Vincent's two photos in the route's toon style
// (flat palette vertex colours, merged geometry, inverted-hull outlines), plus the
// ~15 s intro flyover played before the ride really starts.
import * as THREE from 'three';
import { toonMat, makeOutline } from './normandy-toon.js';
import { B, Baker } from './normandy-world.js';

let seed = 1907;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const R = (a, b) => a + (b - a) * rnd();

// palette sampled from the photos (sRGB), nudged to the route's pastel toon look
const C = {
  render: 0xf0e2c2, renderBack: 0xe8d8b8, timber: 0x4a3326, slate: 0x687075, slateLine: 0x585f63,
  slateLight: 0x7a8286, moss: 0x80866a, moss2: 0x75806a, ridge: 0x474c4f,
  brick: 0xa5513a, brickDark: 0x7e3a2a, plinth: 0x9a5c46, flint: 0xcbc3b2, flint2: 0x8f8b85,
  shutter: 0x2f7550, slat: 0x225a3c, frame: 0xf7f5ef, glass: 0x38505f, interior: 0x2c2522,
  door: 0x6f2e22, doorDark: 0x55231a, skyFrame: 0x8b9195,
  ivy: 0x5d9a34, ivy2: 0x86b83f, ivyDark: 0x3e7a2b,
  wLeaf: 0x9ccc60, wLeaf2: 0x80b850, wFlower: 0xa597dd, wFlower2: 0x8c7dd0, wTrunk: 0x6f6255,
  gravel: 0xd2c4a4, gravel2: 0xc4b592, lawn: 0x92cf62, lawn2: 0x9bd56b, soil: 0x5e4432,
  hedge: 0x2e6934, hedge2: 0x3a7a3a, shrub: 0x3f7f36, shrub2: 0x4f9140, shrub3: 0x5ea24a,
  irisLeaf: 0x5fa04b, iris: 0x6a5ccf, fern: 0x72b04b, purple: 0x9a5bc0, rose: 0xd8566a,
  daisy: 0xfbfaf4, yellow: 0xf2c94c, poppy: 0xe0412f,
  post: 0xd8d4ca, wire: 0x9ea6a8, gateWood: 0x9a9284,
  bench: 0x9b9283, teal: 0x3f9e96, chair: 0xf3f1ea, tableGreen: 0x2f6b50,
  trunk: 0x6e5a48, leaf: 0x5f9f3e, leaf2: 0x8fc45a, leaf3: 0x4b8a38,
  dogTan: 0xc98745, dogBlack: 0x2b2522, dogWhite: 0xf6f1e6, dogEar: 0x8a5428, collar: 0x2f5fb0, nose: 0x1d1a19,
};

// house dimensions (m): long façade along local X, front faces local +Z
const W = 18, D = 7, H = 5.0, RH = 3.0, BEAM = 2.95, PL = 0.55;
const ZF = D / 2;           // front wall plane
const FENCE_Z = ZF + 3.4;   // low fence in front of the gravel terrace

// append src (local) into dst with a Y rotation + translation (same convention as Baker.add)
function ap(dst, src, x, y, z, rot = 0, s = 1) {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  for (let i = 0; i < src.p.length; i += 3) {
    const lx = src.p[i] * s, ly = src.p[i + 1] * s, lz = src.p[i + 2] * s;
    dst.p.push(x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs);
    dst.n.push(src.n[i] * cs + src.n[i + 2] * sn, src.n[i + 1], -src.n[i] * sn + src.n[i + 2] * cs);
    dst.d.push(src.d[i] * cs + src.d[i + 2] * sn, src.d[i + 1], -src.d[i] * sn + src.d[i + 2] * cs);
    dst.c.push(src.c[i], src.c[i + 1], src.c[i + 2]);
  }
}
const squash = (b, r, x, y, z, color, sx, sy, sz, detail = 1) => {
  const g = new THREE.IcosahedronGeometry(r, detail); g.scale(sx, sy, sz); g.translate(x, y, z);
  return b.geo(g, color, null, true);
};
const cone = (b, r, h, x, y, z, color, down = false, seg = 5) => {
  const g = new THREE.ConeGeometry(r, h, seg); if (down) g.rotateX(Math.PI); g.translate(x, y, z);
  return b.geo(g, color);
};
// thin bar between two points in the XY plane of a façade (z fixed)
const barXY = (b, x0, y0, x1, y1, z, t, color, depth = 0.08) => {
  const L = Math.hypot(x1 - x0, y1 - y0);
  b.box(L + t * 0.6, t, depth, (x0 + x1) / 2, (y0 + y1) / 2, z, color, 0, 0, Math.atan2(y1 - y0, x1 - x0));
};

// ---------------------------------------------------------------- the house
function shutterPanel(b, x, y, z, w, h) {
  b.box(w, h, 0.06, x, y, z, C.shutter);
  for (let k = 0; k < 6; k++) b.box(w * 0.8, 0.04, 0.03, x, y - h * 0.4 + (k * h * 0.8) / 5, z + 0.04, C.slat); // louvres
}
function frontWindow(b, x, y, w, h, mode) {
  const z = ZF + 0.06;
  if (mode === 'closed') { shutterPanel(b, x - w * 0.27, y, z + 0.02, w * 0.52, h + 0.1); shutterPanel(b, x + w * 0.27, y, z + 0.02, w * 0.52, h + 0.1); return; }
  b.box(w + 0.16, h + 0.16, 0.06, x, y, z, C.frame);
  b.box(w - 0.06, h - 0.06, 0.07, x, y, z + 0.015, C.glass);
  b.box(0.06, h, 0.09, x, y, z + 0.03, C.frame);
  for (const fy of [-h / 6, h / 6]) b.box(w, 0.05, 0.09, x, y + fy, z + 0.03, C.frame);
  shutterPanel(b, x - w * 0.82, y, z + 0.02, w * 0.52, h + 0.1); shutterPanel(b, x + w * 0.82, y, z + 0.02, w * 0.52, h + 0.1);
}
function frontDoor(b, x, w, h, kind) {
  const z = ZF + 0.05, y = PL + h / 2;
  b.box(w + 0.22, h + 0.12, 0.07, x, y + 0.04, z, C.timber);
  if (kind === 'opening') {
    b.box(w, h, 0.06, x, y, z + 0.01, C.interior);
    b.box(w * 0.08, h, 0.08, x - w * 0.46, y, z + 0.03, C.door);
    shutterPanel(b, x - w * 0.82, y, z + 0.02, w * 0.55, h); shutterPanel(b, x + w * 0.82, y, z + 0.02, w * 0.55, h);
  } else {
    b.box(w, h, 0.08, x, y, z + 0.02, C.door);
    b.box(w * 0.62, h * 0.36, 0.09, x, y + h * 0.22, z + 0.03, C.glass);
    for (const fy of [-h * 0.12, h * 0.05]) b.box(w * 0.8, 0.05, 0.1, x, y + fy, z + 0.04, C.doorDark);
    if (kind === 'shutters') { shutterPanel(b, x - w * 0.82, y, z + 0.02, w * 0.55, h); shutterPanel(b, x + w * 0.82, y, z + 0.02, w * 0.55, h); }
  }
}
function ivyPatch(b, x0, x1, y0, y1, n, z = ZF + 0.14, side = 'front') {
  for (let i = 0; i < n; i++) {
    const x = R(x0, x1), y = R(y0, y1), r = R(0.22, 0.42), col = [C.ivy, C.ivy2, C.ivyDark, C.ivy][i % 4];
    if (side === 'front') squash(b, r, x, y, z - 0.04 + R(0, 0.06), col, 1.1, 1, 0.3);
    else squash(b, r, side * (W / 2 + 0.14 + R(0, 0.08)), y, x, col, 0.38, 1, 1.1);
  }
}

export function buildHouse() {
  const b = new B();
  // walls, gable triangles (render), plinth of brick with flint panels
  b.box(W, H - 0.3, D, 0, 0.3 + (H - 0.3) / 2, 0, C.render);
  b.gable(W, RH, D, 0, H, 0, C.render);
  b.box(W + 0.08, PL + 1.2, D + 0.08, 0, (PL - 1.2) / 2, 0, C.plinth);
  for (let x = -W / 2 + 0.5; x < W / 2 - 0.4; x += R(0.9, 1.5)) {
    const w = R(0.45, 0.85);
    b.box(w, 0.26, 0.04, x, R(0.16, 0.36), ZF + 0.06, rnd() < 0.6 ? C.flint : C.flint2);
  }
  // ---- front façade timbers (from the frontal photo)
  const z = ZF + 0.035, T = C.timber;
  const up = [ // upper windows (x, mode)
    [-7.9, 'closed'], [-4.6, 'closed'], [0.1, 'open'], [4.1, 'closed'], [7.2, 'open']];
  const ground = [ // ground-floor openings: x, width, height, kind
    [-8.3, 0.9, 1.3, 'window'], [-6.35, 0.95, 2.0, 'door'], [-4.35, 1.1, 1.95, 'opening'],
    [0.1, 1.0, 1.95, 'shutters'], [2.6, 0.9, 2.0, 'door'], [6.2, 0.9, 1.3, 'window']];
  const upW = 1.0, upH = 1.25, upY = 4.0;
  const blockedUp = (x) => up.some(([ox]) => Math.abs(x - ox) < upW / 2 + 0.15);
  const blockedGr = (x) => ground.some(([ox, w]) => Math.abs(x - ox) < w / 2 + 0.15);
  // sill, mid beam (sablière), top plate, corner posts
  b.box(W + 0.04, 0.16, 0.09, 0, PL + 0.05, z, T);
  b.box(W + 0.04, 0.24, 0.1, 0, BEAM, z + 0.01, T);
  b.box(W + 0.04, 0.18, 0.1, 0, H - 0.06, z, T);
  for (const sx of [-1, 1]) b.box(0.24, H - PL, 0.1, sx * (W / 2 - 0.1), (H + PL) / 2, z + 0.005, T);
  // studs every ~0.62 m, skipping openings; posts framing every opening
  for (let x = -W / 2 + 0.55; x < W / 2 - 0.3; x += 0.62) {
    if (!blockedGr(x)) b.box(0.15, BEAM - PL - 0.1, 0.08, x, (BEAM + PL) / 2, z, T);
    if (!blockedUp(x)) b.box(0.15, H - BEAM - 0.15, 0.08, x, (H + BEAM) / 2, z, T);
  }
  for (const [ox] of up) for (const s of [-1, 1]) b.box(0.15, H - BEAM - 0.15, 0.085, ox + s * (upW / 2 + 0.08), (H + BEAM) / 2, z, T);
  for (const [ox] of up) b.box(upW + 0.3, 0.13, 0.085, ox, upY - upH / 2 - 0.12, z, T);
  for (const [ox, w, h, k] of ground) {
    for (const s of [-1, 1]) b.box(0.15, BEAM - PL - 0.1, 0.085, ox + s * (w / 2 + 0.1), (BEAM + PL) / 2, z, T);
    if (k === 'window') b.box(w + 0.32, 0.13, 0.085, ox, 1.36, z, T); else b.box(w + 0.32, 0.13, 0.085, ox, PL + h + 0.1, z, T);
  }
  // braces: upper struts and the St Andrew's crosses right of the white window; ground inverted V
  const yb = BEAM + 0.1, yt = H - 0.12, gb = PL + 0.1, gt = BEAM - 0.1;
  const diag = (x0, x1, y0, y1, dir) => dir === '/' ? barXY(b, x0, y0, x1, y1, z + 0.005, 0.14, T) : barXY(b, x0, y1, x1, y0, z + 0.005, 0.14, T);
  for (const [x0, x1, d] of [[-6.8, -6.0, '/'], [-3.8, -2.9, '\\'], [-1.5, -0.8, '/'], [8.0, 8.8, '\\']]) diag(x0, x1, yb, yt, d);
  for (const [x0, x1] of [[0.95, 2.25], [2.25, 3.45], [5.0, 6.4]]) { diag(x0, x1, yb, yt, '/'); diag(x0, x1, yb, yt, '\\'); }
  for (const [x0, x1, d] of [[-3.7, -2.75, '/'], [-2.75, -1.8, '\\'], [3.3, 4.2, '/'], [7.0, 7.9, '\\'], [-1.2, -0.5, '/']]) diag(x0, x1, gb, gt, d);
  // windows, doors, shutters
  for (const [x, mode] of up) frontWindow(b, x, upY, upW, upH, mode);
  for (const [x, w, h, k] of ground) {
    if (k === 'window') frontWindow(b, x, PL + 1.0 + h / 2 - 0.1, w, h, 'open');
    else frontDoor(b, x, w, h, k);
  }
  // ---- back façade (simpler: studs, two beams, a few windows)
  const zb = -ZF - 0.035;
  b.box(W + 0.04, 0.24, 0.1, 0, BEAM, zb, T); b.box(W + 0.04, 0.18, 0.1, 0, H - 0.06, zb, T); b.box(W + 0.04, 0.16, 0.09, 0, PL + 0.05, zb, T);
  const backWin = [-5.5, -0.5, 4.5];
  for (let x = -W / 2 + 0.5; x < W / 2 - 0.3; x += 0.75) {
    if (!backWin.some((o) => Math.abs(x - o) < 0.7)) { b.box(0.15, BEAM - PL - 0.1, 0.08, x, (BEAM + PL) / 2, zb, T); b.box(0.15, H - BEAM - 0.15, 0.08, x, (H + BEAM) / 2, zb, T); }
  }
  for (const x of backWin) for (const y of [1.6, 4.0]) {
    b.box(1.06, 1.26, 0.06, x, y, zb - 0.03, C.frame); b.box(0.92, 1.12, 0.07, x, y, zb - 0.045, C.glass);
  }
  // ---- gable ends: posts, beams, a small window on the right gable
  for (const sx of [-1, 1]) {
    const xg = sx * (W / 2 + 0.035);
    b.box(0.1, 0.24, D + 0.04, xg, BEAM, 0, T); b.box(0.1, 0.18, D + 0.04, xg, H - 0.06, 0, T);
    for (let zz = -D / 2 + 1.1; zz < D / 2 - 0.5; zz += 1.2) {
      b.box(0.08, BEAM - PL - 0.1, 0.15, xg, (BEAM + PL) / 2, zz, T);
      b.box(0.08, H - BEAM - 0.15, 0.15, xg, (H + BEAM) / 2, zz, T);
      const top = H + RH * (1 - Math.abs(zz) / (D / 2)) - 0.2;
      if (top > H + 0.4) b.box(0.08, top - H, 0.15, xg, (top + H) / 2, zz, T);
    }
    b.box(0.1, 0.16, D * 0.7, xg, H + RH * 0.42, 0, T);
  }
  b.box(0.06, 1.0, 0.8, W / 2 + 0.06, H + 1.0, 0, C.frame); b.box(0.07, 0.86, 0.66, W / 2 + 0.08, H + 1.0, 0, C.glass);
  // ---- roof: two slate slabs with an overhang, slate courses, moss, ridge, skylights
  const ov = 0.45, zE = ZF + ov, yE = H - 0.25, a = Math.atan2(RH + 0.25, zE), L = Math.hypot(zE, RH + 0.25);
  const slope = (f, side, n = 0.1) => ({ y: yE + (RH + 0.25) * f + Math.cos(a) * n, z: side * (zE * (1 - f) + Math.sin(a) * n) });
  for (const side of [1, -1]) {
    const m = slope(0.5, side, 0.1);
    b.box(W + 0.8, 0.2, L + 0.12, 0, m.y, m.z, C.slate, side * a, 0, 0);
    for (let k = 1; k < 9; k++) { const p = slope(k / 9, side, 0.205); b.box(W + 0.78, 0.02, 0.06, 0, p.y, p.z, C.slateLine, side * a, 0, 0); }
    for (let k = 0; k < 40; k++) {
      const p = slope(R(0.05, 0.92), side, 0.21), w = R(0.3, 1.1), d = R(0.2, 0.5);
      b.box(w, 0.025, d, R(-W / 2, W / 2), p.y, p.z, [C.moss, C.moss2, C.slateLight][k % 3], side * a, 0, 0);
    }
  }
  b.box(W + 0.85, 0.22, 0.34, 0, H + RH + 0.08, 0, C.ridge);
  for (const [x, f] of [[-3.6, 0.62], [7.4, 0.7]]) {
    const p = slope(f, 1, 0.22), q = slope(f, 1, 0.26);
    b.box(0.66, 0.06, 0.82, x, p.y, p.z, C.skyFrame, a, 0, 0); b.box(0.52, 0.06, 0.66, x, q.y, q.z, C.glass, a, 0, 0);
  }
  // tall red-brick chimney on the front slope, just below the ridge, centre-left
  const cx = -1.4, cz = 0.75, cyb = H + RH - 1.3, cyt = H + RH + 1.7;
  b.box(0.95, cyt - cyb, 0.7, cx, (cyt + cyb) / 2, cz, C.brick);
  for (let y = cyb + 1.1; y < cyt - 0.2; y += 0.32) b.box(0.97, 0.03, 0.72, cx, y, cz, C.brickDark);
  b.box(1.08, 0.16, 0.82, cx, cyt + 0.02, cz, C.brickDark);
  // ---- ivy (left end, as in both photos) and on the right part
  ivyPatch(b, -7.25, -5.2, 2.5, 4.9, 48);          // main column between the two left windows…
  ivyPatch(b, -7.4, -6.95, 0.3, 2.6, 16);         // …running down left of the red door
  ivyPatch(b, -9.0, -7.0, 2.4, 3.3, 16);           // garland over the left ground window
  ivyPatch(b, -9.0, -8.65, 0.3, 2.4, 12);            // down the left corner
  ivyPatch(b, 4.9, 5.7, 3.1, 4.9, 7);              // between the crosses (evening photo)
  ivyPatch(b, 8.2, 8.95, 3.0, 4.9, 6);             // right corner
  ivyPatch(b, -D / 2 + 0.3, D / 2 - 0.3, 0.3, 4.8, 55, 0, -1); // left gable mostly covered
  return b;
}

// ---------------------------------------------------------------- props
function bench() {
  const b = new B();
  b.box(1.6, 0.06, 0.45, 0, 0.45, 0, C.bench); b.box(1.6, 0.42, 0.05, 0, 0.75, -0.21, C.bench);
  for (const y of [0.62, 0.86]) b.box(1.6, 0.03, 0.07, 0, y, -0.18, C.wire);
  for (const x of [-0.72, 0.72]) for (const zz of [-0.18, 0.18]) b.box(0.07, 0.45, 0.07, x, 0.22, zz, C.bench);
  return b;
}
function chair(col) {
  const b = new B();
  b.box(0.48, 0.06, 0.46, 0, 0.44, 0, col); b.box(0.48, 0.5, 0.05, 0, 0.72, -0.22, col, -0.12, 0, 0);
  for (const x of [-0.2, 0.2]) { b.box(0.05, 0.05, 0.42, x, 0.62, 0.02, col); for (const zz of [-0.2, 0.2]) b.box(0.05, 0.44, 0.05, x, 0.22, zz, col); }
  return b;
}
function lowTable(col, round = false) {
  const b = new B();
  if (round) b.cyl(0.6, 0.6, 0.05, 10, 0, 0.72, 0, col); else b.box(1.3, 0.05, 0.6, 0, 0.7, 0, col);
  for (const x of round ? [-0.35, 0.35] : [-0.55, 0.55]) for (const zz of [-0.22, 0.22]) b.box(0.05, 0.7, 0.05, x, 0.35, zz, col);
  return b;
}
function tree(b, x, y, z, h, r, cols) {
  b.cyl(0.18, 0.3, h * 0.55, 6, x, y + h * 0.27, z, C.trunk);
  squash(b, r, x, y + h * 0.62, z, cols[0], 1, 0.85, 1);
  squash(b, r * 0.7, x + r * 0.55, y + h * 0.5, z + r * 0.2, cols[1], 1, 0.85, 1);
  squash(b, r * 0.7, x - r * 0.5, y + h * 0.55, z - r * 0.3, cols[2] || cols[1], 1, 0.85, 1);
  squash(b, r * 0.62, x, y + h * 0.82, z, cols[1], 1, 0.85, 1);
}

// the beagle (tan, black saddle, white legs/chest/muzzle, blue collar) — parts so the
// head and tail can move during the intro
function dogParts() {
  const body = new B(), head = new B(), tail = new B();
  body.box(0.26, 0.24, 0.56, 0, 0.38, 0, C.dogTan);
  body.box(0.28, 0.12, 0.38, 0, 0.47, -0.04, C.dogBlack);
  body.box(0.2, 0.08, 0.5, 0, 0.27, 0.02, C.dogWhite);
  body.box(0.2, 0.2, 0.08, 0, 0.36, 0.28, C.dogWhite);           // chest
  for (const x of [-0.08, 0.08]) for (const zz of [-0.2, 0.2]) {
    body.box(0.08, 0.28, 0.08, x, 0.14, zz, C.dogWhite);
    body.box(0.09, 0.08, 0.09, x, 0.3, zz, C.dogTan);
  }
  body.box(0.17, 0.16, 0.14, 0, 0.5, 0.29, C.dogTan, -0.5, 0, 0); // neck
  body.box(0.2, 0.045, 0.06, 0, 0.5, 0.33, C.collar, -0.5, 0, 0);
  // head (pivot at the neck: local origin)
  head.box(0.2, 0.19, 0.2, 0, 0.06, 0.06, C.dogTan);
  head.box(0.05, 0.16, 0.2, 0, 0.12, 0.08, C.dogWhite);            // white blaze
  head.box(0.13, 0.1, 0.14, 0, 0.0, 0.2, C.dogWhite);              // muzzle
  head.box(0.06, 0.045, 0.04, 0, 0.04, 0.28, C.nose);
  for (const s of [-1, 1]) {
    head.box(0.04, 0.2, 0.12, s * 0.12, 0.0, 0.04, C.dogEar, 0, 0, s * 0.12);
    head.box(0.035, 0.035, 0.02, s * 0.055, 0.1, 0.165, C.nose);
  }
  // tail (pivot at the base), sabre-shaped, white tip
  tail.box(0.05, 0.26, 0.05, 0, 0.13, 0, C.dogTan, 0, 0, 0);
  tail.box(0.055, 0.09, 0.055, 0, 0.3, 0, C.dogWhite);
  return { body, head, tail };
}
function meshFromB(b, mat, parent, outline = true) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
  g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(b.d, 3));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  if (outline) { const o = makeOutline(m); o.position.set(0, 0, 0); o.quaternion.identity(); o.matrixAutoUpdate = true; m.add(o); }
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- site + garden
// Finds a flat plot next to the first metres of the road (Le Beuron), facing the road.
function chooseSite(track, terrain) {
  const { pts, cum, length } = track;
  const along = (d) => {
    const dd = Math.max(0, Math.min(length, d));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= dd) lo = m; else hi = m; }
    const A = pts[lo], Bp = pts[hi], s = cum[hi] - cum[lo] || 1, t = (dd - cum[lo]) / s;
    const tx = (Bp.x - A.x) / s, tz = (Bp.z - A.z) / s, ex = d - dd; // linear extrapolation before km 0
    return { x: A.x + (Bp.x - A.x) * t + tx * ex, z: A.z + (Bp.z - A.z) * t + tz * ex, tx, tz };
  };
  const OFF = 31.5;
  let best = null;
  for (const sd of [1, -1]) for (let dc = -30; dc <= 90; dc += 3) {
    const p = along(dc), Nx = -p.tz * sd, Nz = p.tx * sd;
    const x = p.x + Nx * OFF, z = p.z + Nz * OFF, rot = Math.atan2(-Nx, -Nz);
    const cs = Math.cos(rot), sn = Math.sin(rot);
    let ok = true, hmin = Infinity, hmax = -Infinity;
    for (let lx = -18; lx <= 16 && ok; lx += 2) for (let lz = -12; lz <= 23; lz += 2) {
      const wx = x + lx * cs + lz * sn, wz = z - lx * sn + lz * cs;
      if (terrain.distTo(wx, wz) < Math.min(7, OFF - lz - 1.5)) { ok = false; break; }
      if (Math.abs(lx) < 11 && lz > -5 && lz < 9) { const h = terrain.heightAt(wx, wz); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
    }
    if (!ok) continue;
    // path (local x = +13.5) should reach the road just ahead of the start line
    const pathD = dc + 13.5 * (cs * p.tx - sn * p.tz);
    const score = (hmax - hmin) * 4 + Math.abs(pathD - 6) * 0.08 + (dc < 0 ? 2 : 0);
    if (!best || score < best.score) best = { x, z, rot, score, dc, sd, pathD, drop: hmax - hmin };
  }
  return best;
}

export function addMareGirouette(scene, track, terrain) {
  const site = chooseSite(track, terrain);
  if (!site) { console.warn('Mare-Girouette: no free plot near the start'); return null; }
  const { x: X, z: Z, rot } = site, cs = Math.cos(rot), sn = Math.sin(rot);
  const W2 = (lx, lz) => ({ x: X + lx * cs + lz * sn, z: Z - lx * sn + lz * cs });
  const groundW = (lx, lz) => { const w = W2(lx, lz); return terrain.heightAt(w.x, w.z); };
  let base = Infinity; for (const [lx, lz] of [[0, 0], [W / 2, ZF], [-W / 2, ZF], [W / 2, -ZF], [-W / 2, -ZF], [0, ZF], [0, -ZF]]) base = Math.min(base, groundW(lx, lz));
  base -= 0.12;
  const gy = (lx, lz) => groundW(lx, lz) - base;
  const roadClear = (lx, lz, m = 4.6) => { const w = W2(lx, lz); return terrain.distTo(w.x, w.z) > m; };

  // reserve the plot so the generated village / trees / hedges keep out
  terrain.reserved = terrain.reserved || [];
  for (let lx = -16; lx <= 14; lx += 7.5) for (let lz = -9; lz <= 22; lz += 7.75) { const w = W2(lx, lz); terrain.reserved.push({ x: w.x, z: w.z, r: 5.6, home: true }); }

  const bake = new Baker(100000);
  const house = buildHouse();
  bake.add(house, X, base, Z, rot, 'big');

  const g = new B(), tiny = new B(), flat = new B();
  const put = (src, lx, lz, r = 0, s = 1, into = g) => ap(into, src, lx, gy(lx, lz) - 0.02, lz, r, s);
  // ---- flat decals following the ground (lawn stripes, gravel terrace, path, flower bed soil)
  const quad = (b, q, col, lift) => {
    const c = new THREE.Color(col), yy = q.map(([lx, lz]) => gy(lx, lz) + lift);
    for (const i of [0, 2, 1, 0, 3, 2]) { b.p.push(q[i][0], yy[i], q[i][1]); b.n.push(0, 1, 0); b.c.push(c.r, c.g, c.b); b.d.push(0, 1, 0); }
  };
  const strip = (b, line, width, col, lift, col2 = null) => {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L;
      const w0 = typeof width === 'function' ? width(i / (line.length - 1)) : width, w1 = typeof width === 'function' ? width((i + 1) / (line.length - 1)) : width;
      quad(b, [[ax + nx * w0 / 2, az + nz * w0 / 2], [bx + nx * w1 / 2, bz + nz * w1 / 2], [bx - nx * w1 / 2, bz - nz * w1 / 2], [ax - nx * w0 / 2, az - nz * w0 / 2]], col2 && i % 2 ? col2 : col, lift);
    }
  };
  const lawnZ1 = 24.6;
  for (let lx = -15; lx < 13; lx += 2) for (let lz = FENCE_Z; lz < lawnZ1; lz += 2) {
    if (!roadClear(lx + 1, lz + 1, 5.2) || !roadClear(lx + 1, lz + 2.2, 5.2)) continue;
    quad(flat, [[lx, lz], [lx + 2, lz], [lx + 2, lz + 2], [lx, lz + 2]], (Math.floor((lx + 15) / 2) % 2) ? C.lawn : C.lawn2, 0.1);
  }
  for (let lx = -15.2; lx < 12.2; lx += 0.9) { if (roadClear(lx, 25.3, 4.4)) squash(g, R(0.62, 0.78), lx, gy(lx, 25.3) + 0.55, 25.3 + R(-0.08, 0.08), lx % 1.8 < 0.9 ? C.hedge2 : C.shrub, 1.15, 0.95, 0.9, 0); }
  quad(flat, [[-9.7, ZF + 0.05], [9.3, ZF + 0.05], [9.3, FENCE_Z], [-9.7, FENCE_Z]], C.gravel, 0.13);
  const pathLine = [[9.7, 1.6], [12.7, 4.2], [13.6, 9], [13.9, 15], [13.9, 22], [13.7, 28], [13.6, 34]].filter(([lx, lz]) => roadClear(lx, lz, 3.6));
  strip(flat, pathLine, 2.6, C.gravel, 0.14, C.gravel2);
  // curved flower bed in the lawn (evening photo, foreground)
  const bed = []; for (let i = 0; i <= 14; i++) { const t = i / 14, ang = Math.PI * (0.92 - 0.8 * t); bed.push([-3.5 + Math.cos(ang) * 8.5, 9.8 + Math.sin(ang) * 5.2]); }
  strip(flat, bed, (t) => 0.8 + 2.2 * Math.sin(Math.PI * Math.min(1, t * 1.1)), C.soil, 0.15);

  // ---- terrace furniture (frontal photo): bench, teal table, white chair, teal chair
  put(bench(), -2.6, ZF + 1.2, 0); put(lowTable(C.teal), -0.7, ZF + 1.45, 0);
  put(chair(C.chair), 0.75, ZF + 1.5, -0.35); put(chair(C.teal), 1.8, ZF + 1.7, -0.6);
  // green table and white chairs on the lawn, left (evening photo)
  put(lowTable(C.tableGreen, true), -11.5, 10.5, 0);
  for (const [dx, dz, r] of [[-0.9, 0.2, Math.PI / 2], [0.9, -0.1, -Math.PI / 2], [0.1, 0.95, Math.PI], [0.2, -0.95, 0]]) put(chair(C.chair), -11.5 + dx, 10.5 + dz, r);
  // ---- low fence: stone posts, wire mesh, grey wooden gate on the left
  const fencePosts = [];
  for (let lx = -9.6; lx <= 9.25; lx += 2.37) fencePosts.push([lx, FENCE_Z]);
  for (const lx of [-9.6, 9.25]) for (const lz of [ZF + 0.9, ZF + 2.2]) fencePosts.push([lx, lz]);
  for (const [lx, lz] of fencePosts) if (lx < -8.95 || lx > -7.8 || lz < FENCE_Z) g.box(0.15, 1.2, 0.15, lx, gy(lx, lz) + 0.5, lz, C.post);
  g.box(0.15, 1.2, 0.15, -7.85, gy(-7.85, FENCE_Z) + 0.5, FENCE_Z, C.post);
  const gate = new B(); gate.box(1.0, 0.07, 0.05, 0.5, 0.95, 0, C.gateWood); gate.box(1.0, 0.07, 0.05, 0.5, 0.25, 0, C.gateWood);
  gate.box(0.07, 0.8, 0.05, 0.96, 0.6, 0, C.gateWood); barXY(gate, 0.05, 0.25, 0.95, 0.95, 0, 0.06, C.gateWood, 0.05);
  put(gate, -9.55, FENCE_Z, 0.55);
  const wire = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), r = Math.atan2(z1 - z0, x1 - x0);
    for (const h of [0.15, 0.55, 0.95]) tiny.box(L, 0.025, 0.025, (x0 + x1) / 2, gy((x0 + x1) / 2, (z0 + z1) / 2) + h, (z0 + z1) / 2, C.wire, 0, -r, 0);
    for (let s = 0.2; s < L; s += 0.3) { const lx = x0 + (x1 - x0) * s / L, lz = z0 + (z1 - z0) * s / L; tiny.box(0.018, 0.82, 0.018, lx, gy(lx, lz) + 0.55, lz, C.wire); }
  };
  wire(-7.85, FENCE_Z, 9.25, FENCE_Z); wire(-9.6, ZF + 0.2, -9.6, FENCE_Z); wire(9.25, ZF + 0.2, 9.25, FENCE_Z);
  // tall grasses and flowers along the fence (outside), as in the frontal photo
  for (let lx = -9.4; lx < 9.2; lx += R(0.3, 0.9)) {
    const lz = FENCE_Z + R(0.2, 1.0), sc = R(0.6, 1.2);
    if (rnd() < 0.6) squash(g, R(0.14, 0.26) * sc, lx, gy(lx, lz) + 0.12 * sc, lz, [C.shrub3, C.irisLeaf, C.fern][Math.floor(rnd() * 3)], 1.3, 0.9, 1.1, 0);
    for (let j = 0; j < 3; j++) { const hh = R(0.35, 0.75) * sc; cone(tiny, 0.03, hh, lx + R(-0.2, 0.2), gy(lx, lz) + hh / 2, lz + R(-0.2, 0.2), j % 2 ? C.irisLeaf : C.shrub3, false, 3); }
    if (rnd() < 0.3) squash(tiny, 0.06, lx + 0.1, gy(lx, lz) + R(0.45, 0.7), lz, [C.daisy, C.poppy, C.purple][Math.floor(rnd() * 3)], 1, 1, 1, 0);
  }
  // ---- wisteria in front of the right part of the house (trunks, leafy canopy, purple racemes)
  for (const tx of [1.6, 4.3]) {
    const tz = ZF + 2.4;
    g.cyl(0.07, 0.11, 2.2, 5, tx, gy(tx, tz) + 1.1, tz, C.wTrunk, 0.05, 0, 0.08);
    g.cyl(0.05, 0.06, 2.4, 5, tx - 0.6, gy(tx, tz) + 2.15, tz - 0.2, C.wTrunk, 0, 0, Math.PI / 2 - 0.15);
  }
  for (let i = 0; i < 70; i++) {
    const lx = R(-0.4, 5.8), lz = ZF + R(1.4, 3.0), y = gy(lx, lz) + R(1.3, 3.1) - Math.abs(lx - 2.7) * 0.12;
    squash(g, R(0.24, 0.42), lx, y, lz, [C.wLeaf, C.wLeaf2, C.shrub3][i % 3], 1.2, 0.75, 1, 0);
  }
  for (let i = 0; i < 55; i++) { // hanging lavender racemes: three little beads each
    const lx = R(-0.5, 5.9), lz = ZF + R(1.1, 3.3), y = gy(lx, lz) + R(1.2, 2.6), col = i % 2 ? C.wFlower : C.wFlower2;
    squash(g, 0.11, lx, y, lz, col, 1, 1.1, 1, 0); squash(g, 0.085, lx, y - 0.16, lz, col, 1, 1.1, 1, 0); squash(g, 0.06, lx, y - 0.29, lz, col, 1, 1.1, 1, 0);
  }
  // ---- big rounded shrubs front-right, tall hedge on the left, trees around
  for (const [lx, lz, r, h] of [[7.0, 10.3, 2.0, 2.4], [9.5, 9.7, 2.4, 2.8], [9.9, 5.8, 1.55, 2.2]]) {
    const y = gy(lx, lz);
    squash(g, r, lx, y + h * 0.5, lz, C.shrub, 1, h / (2 * r) * 1.4, 1);
    squash(g, r * 0.6, lx - r * 0.35, y + h * 0.9, lz + r * 0.3, C.shrub2, 1, 0.8, 1);
    squash(g, r * 0.45, lx + r * 0.4, y + h * 0.75, lz + r * 0.45, C.shrub3, 1, 0.8, 1);
  }
  for (let lz = -9; lz <= 23; lz += 1.25) { if (!roadClear(-15.6, lz, 6)) continue; squash(g, R(1.05, 1.3), -15.6 + R(-0.2, 0.2), gy(-15.6, lz) + 1.7, lz, lz % 2.5 ? C.hedge : C.hedge2, 1, 1.55, 1); }
  for (const [lx, lz, h, r, cols] of [[-11, -10, 9, 3.4, [C.leaf, C.leaf2, C.leaf3]], [13.5, -7, 11, 3.0, [C.leaf2, C.leaf, C.leaf3]], [16.5, 2, 8, 2.6, [C.leaf, C.leaf3]], [-18.5, 19, 10, 3.6, [C.leaf3, C.leaf2, C.leaf]], [3, -12, 10, 3.5, [C.leaf, C.leaf2]]]) {
    if (roadClear(lx, lz, r + 4)) tree(g, lx, gy(lx, lz), lz, h, r, cols);
  }
  // ---- flower bed planting: irises, ferns, purple columbines, a rose bush
  for (let i = 0; i < 150; i++) {
    const t = rnd(), k = Math.min(bed.length - 2, Math.floor(t * (bed.length - 1))), f = t * (bed.length - 1) - k;
    const [ax, az] = bed[k], [bx, bz] = bed[k + 1], wdt = 0.8 + 2.2 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    const L = Math.hypot(bx - ax, bz - az) || 1, off = R(-0.45, 0.45) * wdt;
    const lx = ax + (bx - ax) * f - (bz - az) / L * off, lz = az + (bz - az) * f + (bx - ax) / L * off, y = gy(lx, lz) + 0.1;
    const kind = rnd();
    if (kind < 0.4) { // iris clump: sword leaves + a few blue-violet flowers
      for (let j = 0; j < 6; j++) { const hh = R(0.45, 0.8); cone(tiny, 0.035, hh, lx + R(-0.18, 0.18), y + hh / 2, lz + R(-0.18, 0.18), j % 2 ? C.irisLeaf : C.fern, false, 3); }
      if (rnd() < 0.6) { tiny.box(0.02, 0.9, 0.02, lx, y + 0.45, lz, C.irisLeaf); squash(tiny, 0.065, lx, y + R(0.88, 1.0), lz, C.iris, 1, 1.3, 1, 0); }
    } else if (kind < 0.7) { for (let j = 0; j < 3; j++) squash(g, R(0.2, 0.32), lx + R(-0.2, 0.2), y + 0.2, lz + R(-0.2, 0.2), j ? C.fern : C.shrub3, 1, 0.9, 1, 0); }
    else if (kind < 0.93) { tiny.box(0.025, 0.7, 0.025, lx, y + 0.35, lz, C.irisLeaf); squash(tiny, 0.06, lx, y + R(0.7, 0.85), lz, rnd() < 0.7 ? C.purple : C.iris, 1, 1, 1, 0); squash(g, 0.22, lx, y + 0.12, lz, C.shrub3, 1.2, 0.7, 1.2, 0); }
    else { squash(g, 0.45, lx, y + 0.45, lz, C.shrub2, 1, 1, 1); for (let j = 0; j < 4; j++) tiny.box(0.1, 0.1, 0.1, lx + R(-0.3, 0.3), y + R(0.5, 0.85), lz + R(-0.3, 0.3), C.rose); }
  }
  // daisies dotted over the lawn
  for (let i = 0; i < 420; i++) {
    const lx = R(-14.5, 12.5), lz = R(FENCE_Z + 0.5, lawnZ1);
    if (!roadClear(lx, lz, 5.6)) continue;
    tiny.box(0.08, 0.03, 0.08, lx, gy(lx, lz) + 0.16, lz, rnd() < 0.9 ? C.daisy : C.yellow);
  }
  bake.add(g, X, base, Z, rot, 'small');
  bake.add(tiny, X, base, Z, rot, 'tiny');
  bake.add(flat, X, base, Z, rot, 'flat');
  const mat = toonMat({ vertexColors: true });
  bake.build(scene, mat, { kinds: {
    big: { far: 2200, shadow: true, outline: true }, small: { far: 900, shadow: true, outline: true },
    tiny: { far: 320, shadow: false, outline: false }, flat: { far: 900, shadow: false, outline: false } } });

  // ---- the beagle on the lawn in front of the flower bed, looking towards the camera of the evening photo
  const dog = new THREE.Group(), parts = dogParts();
  meshFromB(parts.body, mat, dog);
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.56, 0.36); dog.add(headPivot); meshFromB(parts.head, mat, headPivot);
  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0.46, -0.27); tailPivot.rotation.x = -0.55; dog.add(tailPivot); meshFromB(parts.tail, mat, tailPivot);
  const dl = { x: -3.2, z: 17.4 }, dw = W2(dl.x, dl.z);
  dog.position.set(dw.x, terrain.heightAt(dw.x, dw.z) + 0.02, dw.z);
  dog.rotation.y = rot - 0.85;
  scene.add(dog);
  let wag = 0;
  const dogUpdate = (dt, camPos) => {
    wag += dt;
    tailPivot.rotation.z = Math.sin(wag * 11) * 0.45;
    if (camPos) { // head follows the camera a little
      const lp = dog.worldToLocal(camPos.clone());
      const yaw = THREE.MathUtils.clamp(Math.atan2(lp.x, lp.z), -0.8, 0.8);
      headPivot.rotation.y += (yaw - headPivot.rotation.y) * Math.min(1, dt * 3);
    }
  };
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { dog.visible = Math.hypot(dog.position.x - cam.position.x, dog.position.z - cam.position.z) < 300; });

  const info = { x: X, z: Z, rot, base, site, local: W2, groundAt: groundW, dog: { pos: dog.position, update: dogUpdate }, tris: bake.tris };
  terrain.home = info;
  console.log('Mare-Girouette:', JSON.stringify({ dc: site.dc, side: site.sd, pathD: site.pathD.toFixed(1), drop: site.drop.toFixed(2), tris: bake.tris }));
  return info;
}

// ---------------------------------------------------------------- intro flyover
// Keyframes in the house frame: [time s, camera (lx, height above ground, lz), target (lx, h, lz)].
const KEYS = [
  [0.0, [-34, 26, 52], [0, 3, 2]],      // high establishing shot from over the road
  [3.0, [-22, 9, 34], [-1, 3.2, 1]],    // descending, 3/4 view of the façade (evening photo)
  [5.5, [-10, 1.8, 23], [0.5, 2.8, 0]], // the evening photo's viewpoint
  [8.0, [-4.3, 0.75, 19.8], [-3.2, 0.5, 17.4]], // down to the beagle and the flower bed
  [10.5, [0.0, 1.6, 12.8], [0.0, 2.7, 0]],  // the frontal photo: terrace, bench, wisteria
  [12.6, [3, 7.5, 23], null],            // crane up over the garden, turning towards the rider on the road
];
export function createIntro({ home, track, camera, sampleTrack, groundAt, duration = 15, onDone, keep = null }) {
  const w = (k) => { const p = home.local(k[0], k[2]); return new THREE.Vector3(p.x, home.groundAt(k[0], k[2]) + k[1], p.z); };
  const s0 = sampleTrack(track, 0), ah = sampleTrack(track, 15).pos;
  const endCam = new THREE.Vector3(s0.pos.x - s0.dir.x * 9, s0.pos.y + 4, s0.pos.z - s0.dir.z * 9);
  if (groundAt) endCam.y = Math.max(endCam.y, groundAt(endCam.x, endCam.z) + 2.5);
  const endLook = new THREE.Vector3(ah.x, ah.y + 1, ah.z);
  const times = KEYS.map((k) => k[0] * duration / 15).concat([duration]);
  const riderLook = new THREE.Vector3(s0.pos.x + s0.dir.x * 4, s0.pos.y + 1, s0.pos.z + s0.dir.z * 4);
  const P = KEYS.map((k) => w(k[1])).concat([endCam]), T = KEYS.map((k) => (k[2] ? w(k[2]) : riderLook)).concat([endLook]);
  const cr = (arr, i, u) => { // Catmull-Rom through the keys
    const p0 = arr[Math.max(0, i - 1)], p1 = arr[i], p2 = arr[Math.min(arr.length - 1, i + 1)], p3 = arr[Math.min(arr.length - 1, i + 2)];
    const u2 = u * u, u3 = u2 * u, out = new THREE.Vector3();
    for (const ax of ['x', 'y', 'z']) out[ax] = 0.5 * (2 * p1[ax] + (-p0[ax] + p2[ax]) * u + (2 * p0[ax] - 5 * p1[ax] + 4 * p2[ax] - p3[ax]) * u2 + (-p0[ax] + 3 * p1[ax] - 3 * p2[ax] + p3[ax]) * u3);
    return out;
  };
  // overlay: title + skip hint (English UI)
  const ov = document.createElement('div');
  ov.id = 'home-intro';
  ov.innerHTML = '<div class="hi-title">La Mare-Girouette</div><div class="hi-sub">Le Beuron · Normandy</div><div class="hi-skip">Click or press any key to skip ▸</div>';
  const st = document.createElement('style');
  st.textContent = `#home-intro{position:fixed;inset:0;z-index:50;pointer-events:none;font-family:system-ui,sans-serif;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.45)}
#home-intro .hi-title{position:absolute;left:6vw;bottom:16vh;font-size:clamp(28px,4.4vw,64px);font-weight:800;letter-spacing:.5px;transition:opacity .8s}
#home-intro .hi-sub{position:absolute;left:6.2vw;bottom:11.5vh;font-size:clamp(14px,1.6vw,24px);opacity:.92;transition:opacity .8s}
#home-intro .hi-skip{position:absolute;right:3vw;bottom:4vh;font-size:15px;background:rgba(30,40,48,.55);padding:8px 14px;border-radius:18px}
#home-intro.bars:before,#home-intro.bars:after{content:'';position:absolute;left:0;right:0;height:7vh;background:#141a1f}
#home-intro.bars:before{top:0}#home-intro.bars:after{bottom:0}`;
  // cinematic: hide the ride HUD (panels, minimap, buttons) while the intro plays
  const hidden = [];
  for (const el of document.body.children) if (el !== keep && el.tagName !== 'SCRIPT' && el.style.visibility !== 'hidden') { hidden.push(el); el.style.visibility = 'hidden'; }
  document.head.appendChild(st); document.body.appendChild(ov); ov.classList.add('bars');
  const intro = { t: 0, paused: false, done: false, duration };
  const finish = () => {
    if (intro.done) return; intro.done = true;
    removeEventListener('keydown', skip, true); removeEventListener('pointerdown', skip, true);
    ov.remove(); st.remove(); for (const el of hidden) el.style.visibility = '';
    if (onDone) onDone();
  };
  const skip = (e) => { if (intro.t < 0.4) return; if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; finish(); };
  addEventListener('keydown', skip, true); addEventListener('pointerdown', skip, true);
  intro.skip = finish;
  intro.update = (dt) => {
    if (intro.done) return false;
    if (!intro.paused) intro.t += dt;
    const t = Math.min(intro.t, duration);
    let i = 0; while (i < times.length - 2 && t > times[i + 1]) i++;
    let u = (t - times[i]) / (times[i + 1] - times[i]);
    if (i === 0) u = u * u * (2 - u) * 0.999 + 0.001 * u;      // ease-in at the very start
    if (i === times.length - 2) u = 1 - (1 - u) * (1 - u);     // ease-out onto the rider
    const pos = cr(P, i, u), look = cr(T, i, u);
    const gmin = (groundAt ? groundAt(pos.x, pos.z) : home.groundAt(0, 0)) + 0.45;
    if (pos.y < gmin) pos.y = gmin;
    camera.position.copy(pos); camera.lookAt(look);
    home.dog.update(dt, camera.position);
    const title = ov.querySelector('.hi-title'), sub = ov.querySelector('.hi-sub');
    const vis = t > 0.6 && t < duration - 3.5 ? 1 : 0; title.style.opacity = sub.style.opacity = vis;
    if (t > duration - 1.6) ov.classList.remove('bars');
    if (intro.t >= duration && !intro.paused) finish();
    return true;
  };
  return intro;
}
