// La Mare-Girouette (Le Beuron): the long half-timbered house and garden where the
// Normandy ride starts, modelled from Vincent's two photos in the route's toon style
// (flat palette vertex colours, merged geometry, inverted-hull outlines), plus the
// ~15 s intro flyover played before the ride really starts.
import * as THREE from 'three';
import { toonMat, makeOutline, outlineMaterial } from './normandy-toon.js';
import { B, Baker } from './normandy-world.js';
import { MARE_FOOTPRINT } from './normandy-chemin-lys.js';

let seed = 1907;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const R = (a, b) => a + (b - a) * rnd();

// palette sampled from the photos (sRGB), nudged to the route's pastel toon look
const C = {
  render: 0xfcf9ef, renderBack: 0xf4eedf, renderStain: 0xeee6d2, renderStain2: 0xe6dcc4, timber: 0x4a3326, slate: 0x7d878d, slateLine: 0x6b747a,
  slateLight: 0x93a0a6, fascia: 0x6d6e6b, moss: 0x80866a, moss2: 0x75806a, ridge: 0x474c4f,
  brick: 0xa5513a, brickDark: 0x7e3a2a, plinth: 0x9a5c46, flint: 0xcbc3b2, flint2: 0x8f8b85,
  shutter: 0x3a7b58, slat: 0x2b6343, frame: 0xf7f5ef, glass: 0x6b8a9c, glassDark: 0x3d5566, interior: 0x2c2522,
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
  appleTrunk: 0x6a5344, appleLeaf: 0x5f9a38, appleLeaf2: 0x7eb44a, appleLeaf3: 0x4e862f,
  appleRed: 0xc43c32, appleRed2: 0xd15a3a, appleGreen: 0x7daa3e,
  rhodo: 0x24582c, rhodo2: 0x326838, rhodo3: 0x1b4a24,
  rhodoPink: 0xea7aa8, rhodoPink2: 0xf39dbe, rhodoPink3: 0xd45d92,
  dogTan: 0xbf7a38, dogBlack: 0x2b2522, dogWhite: 0xf6f1e6, dogEar: 0x8a5428, collar: 0x2f5fb0, nose: 0x1d1a19,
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


// ---------------------------------------------------------------- roof geometry + slate skin
const ROOF = (() => {
  const ov = 0.45, zE = ZF + ov, yE = H - 0.25, a = Math.atan2(RH + 0.25, zE), L = Math.hypot(zE, RH + 0.25);
  const slope = (f, side, n = 0.1) => ({ y: yE + (RH + 0.25) * f + Math.cos(a) * n, z: side * (zE * (1 - f) + Math.sin(a) * n) });
  return { ov, zE, yE, a, L, slope };
})();

// Slate skin, drawn on a canvas: staggered courses of slates with soft colour variation, lighter worn
// patches, then moss and lichen as many small clumps clustered by a cheap value noise (not flat blobs).
// u runs along the ridge (0..1 over W+0.8 m), v from eaves (0, canvas bottom) to ridge (1, canvas top).
export function makeSlateTexture(seedBase = 77) {
  let sd = seedBase; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const CW = 2048, CH = 640, cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const g = cv.getContext('2d');
  const rows = 26, rh = CH / rows, sw = 36;                       // 0.2 m courses, 0.34 m slates
  g.fillStyle = '#6f797f'; g.fillRect(0, 0, CW, CH);
  for (let row = 0; row < rows; row++) {
    const y = CH - (row + 1) * rh, off = (row % 2) * sw / 2 + r() * 3;
    for (let x = -sw; x < CW + sw; x += sw) {
      const wdt = sw - 1 + (r() - 0.5) * 3, hs = 0.5 + r() * 0.5;
      const L = 56 + (r() - 0.5) * 11 + (r() < 0.12 ? 8 : 0) - (r() < 0.1 ? 7 : 0), hue = 203 + (r() - 0.5) * 12, sat = 7 + r() * 5;
      g.fillStyle = `hsl(${hue},${sat}%,${L}%)`; g.fillRect(x + off, y, wdt, rh + 2);
      const gr = g.createLinearGradient(0, y, 0, y + rh);               // slate overlaps: dark under the next course, light lip
      gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.55, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(20,28,34,${0.32 + 0.1 * hs})`);
      g.fillStyle = gr; g.fillRect(x + off, y, wdt, rh + 2);
      g.fillStyle = 'rgba(25,32,38,0.38)'; g.fillRect(x + off + wdt - 1.5, y, 1.5, rh);   // vertical joint
      if (r() < 0.05) { g.fillStyle = 'rgba(25,32,38,0.4)'; g.fillRect(x + off + wdt * 0.2, y + rh * 0.2, 1.4, rh * 0.5); } // hairline crack
    }
  }
  // value noise for clustering
  const N = 64, grid = Array.from({ length: (N + 1) * (N + 1) }, () => r());
  const noise = (u, v, f) => { const x = u * f, y = v * f, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const h = (i, j) => grid[((j % N) * (N + 1) + (i % N))]; return (h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy; };
  const layer = (n, colors, minN, rmin, rmax, bias, alpha) => {
    for (let i = 0; i < n; i++) {
      const x = r() * CW, y = r() * CH, u = x / CW, v = 1 - y / CH, nz = noise(u, v, 5) * 0.65 + noise(u, v, 13) * 0.35;
      const lowBoost = bias === 'low' ? (1 - v) : bias === 'high' ? v : 0.5;      // moss gathers low on the slope / near the ridge
      if (nz * (0.6 + lowBoost * 0.8) < minN) continue;
      const rr = rmin + r() * (rmax - rmin), c = colors[Math.floor(r() * colors.length)];
      const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, c + Math.round(alpha * 255).toString(16).padStart(2, '0')); gr.addColorStop(1, c + '00');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rr * (0.9 + r() * 0.6), rr * (0.55 + r() * 0.4), 0, 0, 6.3); g.fill();
    }
  };
  layer(900, ['#aeb7ba', '#b9c0be', '#9fa9ad'], 0.35, 6, 22, 'mid', 0.28);                 // pale weathering
  layer(90, ['#6f7f50', '#7f8d58'], 0.5, 28, 60, 'low', 0.22);                                 // broad soft moss stains
  layer(1500, ['#6d7d4e', '#7a8a55', '#5f7344', '#85925e'], 0.42, 4, 14, 'low', 0.65);     // moss clumps     // moss clumps
  layer(2200, ['#c8c28a', '#b8b48a', '#d6cf9a', '#cdbf7a'], 0.50, 1.4, 4.2, 'mid', 0.85);  // crusty yellow-green lichen spots
  layer(700, ['#e8e6dc', '#d9dad0'], 0.50, 1.2, 3.2, 'mid', 0.8);                           // grey-white lichen
  layer(260, ['#d58f3c', '#cc8a3a'], 0.55, 1.0, 2.4, 'high', 0.8);                          // orange lichen near the ridge
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 70; i++) {                                                             // rain streaks / dark stains
    const x = r() * CW, y = r() * CH * 0.8, h = 60 + r() * 220, gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, 'rgba(120,125,125,0)'); gr.addColorStop(0.5, 'rgba(135,140,140,0.22)'); gr.addColorStop(1, 'rgba(120,125,125,0)');
    g.fillStyle = gr; g.fillRect(x, y, 4 + r() * 10, h);
  }
  g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// One geometry for both roof pitches: a slightly raised skin over the slabs, UV'd for the texture above.
export function buildRoofSkin() {
  const { slope } = ROOF, pos = [], nor = [], uv = [], dir = [], idx = [];
  const n = 0.185, x0 = -(W + 0.78) / 2, x1 = (W + 0.78) / 2;
  for (const side of [1, -1]) {
    const e = slope(-0.002, side, n), t = slope(1.0, side, n);
    const base = pos.length / 3;
    const q = [[x0, e.y, e.z, 0, 0], [x1, e.y, e.z, 1, 0], [x1, t.y, t.z, 1, 1], [x0, t.y, t.z, 0, 1]];
    const nl = new THREE.Vector3(x1 - x0, 0, 0).cross(new THREE.Vector3(0, t.y - e.y, t.z - e.z)).normalize().multiplyScalar(side === 1 ? 1 : 1);
    if (nl.y < 0) nl.negate();
    for (const [x, y, z, u, v] of q) { pos.push(x, y, z); nor.push(nl.x, nl.y, nl.z); uv.push(side === 1 ? u : 1 - u, v); dir.push(nl.x, nl.y, nl.z); }
    // wind CCW seen from the side the normal points to
    const A = new THREE.Vector3(...q[0].slice(0, 3)), Bv = new THREE.Vector3(...q[1].slice(0, 3)), Cv = new THREE.Vector3(...q[2].slice(0, 3));
    const fn = Bv.clone().sub(A).cross(Cv.clone().sub(A));
    if (fn.dot(nl) > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(dir, 3));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- the house
function shutterPanel(b, x, y, z, w, h) {
  // open shutter swung flat against the wall: boards, 2 rails, louvre slats
  const lim = W / 2 - 0.06;
  const lo = Math.max(x - w / 2, -lim), hi = Math.min(x + w / 2, lim);
  if (hi - lo < 0.12) return;
  x = (lo + hi) / 2; w = hi - lo;
  b.box(w, h, 0.05, x, y, z, C.shutter);
  b.box(w, 0.09, 0.07, x, y + h / 2 - 0.1, z + 0.01, C.slat); b.box(w, 0.09, 0.07, x, y - h / 2 + 0.1, z + 0.01, C.slat);
  for (let k = 0; k < 5; k++) b.box(w * 0.8, 0.035, 0.03, x, y - h * 0.34 + (k * h * 0.68) / 4, z + 0.04, C.slat); // louvres
}
function frontWindow(b, x, y, w, h, back = false) {
  // window with the glass visible and both shutters folded back flat on the wall
  const z = ZF + 0.06;
  b.box(w + 0.16, h + 0.16, 0.06, x, y, z, C.frame);
  b.box(w - 0.06, h - 0.06, 0.07, x, y, z + 0.015, C.glassDark);
  for (const gx of [-w / 4, w / 4]) for (const gy2 of [-h / 3, 0, h / 3]) b.box(w / 2 - 0.1, h / 3 - 0.07, 0.075, x + gx, y + gy2, z + 0.02, C.glass); // lit panes
  b.box(0.06, h, 0.09, x, y, z + 0.03, C.frame);
  for (const fy of [-h / 6, h / 6]) b.box(w, 0.05, 0.09, x, y + fy, z + 0.03, C.frame);
  b.box(w + 0.3, 0.05, 0.14, x, y - h / 2 - 0.1, z + 0.05, C.frame); // sill
  shutterPanel(b, x - w * 0.83, y, z + 0.02, w * 0.52, h + 0.1); shutterPanel(b, x + w * 0.83, y, z + 0.02, w * 0.52, h + 0.1);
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
    [-7.9, 'open'], [-4.6, 'open'], [0.1, 'open'], [4.1, 'open'], [7.2, 'open']];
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
  for (const [x] of up) frontWindow(b, x, upY, upW, upH);
  for (const [x, w, h, k] of ground) {
    if (k === 'window') frontWindow(b, x, PL + 1.0 + h / 2 - 0.1, w, h);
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
    b.box(1.06, 1.26, 0.06, x, y, zb - 0.03, C.frame); b.box(0.92, 1.12, 0.07, x, y, zb - 0.045, C.glassDark);
    b.box(0.4, 1.0, 0.075, x - 0.22, y, zb - 0.05, C.glass); b.box(0.4, 1.0, 0.075, x + 0.22, y, zb - 0.05, C.glass); b.box(0.05, 1.12, 0.09, x, y, zb - 0.06, C.frame);
    for (const sx of [-1, 1]) { const sw = 0.52, cx = x + sx * 0.83; b.box(sw, 1.3, 0.05, cx, y, zb - 0.045, C.shutter); b.box(sw, 0.08, 0.07, cx, y + 0.55, zb - 0.05, C.slat); b.box(sw, 0.08, 0.07, cx, y - 0.55, zb - 0.05, C.slat); for (let k = 0; k < 5; k++) b.box(sw * 0.8, 0.035, 0.03, cx, y - 0.42 + k * 0.21, zb - 0.07, C.slat); }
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
    b.box(0.1, 0.16, D * 0.5, xg, H + RH * 0.33, 0, T);
  }
  b.box(0.06, 1.0, 0.8, W / 2 + 0.06, H + 1.0, 0, C.frame); b.box(0.07, 0.86, 0.66, W / 2 + 0.08, H + 1.0, 0, C.glass);
  for (const sz of [-0.62, 0.62]) { b.box(0.05, 1.05, 0.4, W / 2 + 0.07, H + 1.0, sz, C.shutter); for (let k = 0; k < 4; k++) b.box(0.03, 0.035, 0.32, W / 2 + 0.1, H + 0.65 + k * 0.23, sz, C.slat); }
  // ---- roof: two thick slate slabs (the textured slate skin is a separate mesh), eaves, verges, ridge, skylights
  const { ov, zE, yE, a, L, slope } = ROOF;
  for (const side of [1, -1]) {
    const m = slope(0.5, side, 0.08);
    b.box(W + 0.8, 0.2, L + 0.12, 0, m.y, m.z, C.slate, side * a, 0, 0);                    // slab, top face just under the skin
    const e = slope(0.0, side, 0.0), e2 = slope(0.012, side, -0.045);
    b.box(W + 0.82, 0.11, 0.05, 0, e2.y, e2.z + side * 0.03, C.fascia, side * a, 0, 0);     // eaves board / fascia under the lower row of slates
    for (const sx of [-1, 1]) {                                                                // verge boards on the gable ends
      const v = slope(0.5, side, 0.12);
      b.box(0.06, 0.12, L + 0.1, sx * (W / 2 + 0.43), v.y, v.z, C.fascia, side * a, 0, 0);
    }
    for (let k = 0; k < 7; k++) { const q = slope(0.04, side, -0.06); b.box(0.09, 0.14, 0.5, -W / 2 + 0.6 + k * (W - 1.2) / 6, q.y - 0.06, q.z - side * 0.12, C.fascia, side * a, 0, 0); } // rafter tails
  }
  // ridge: rolled ridge tiles + light mortar bedding
  b.cyl(0.2, 0.2, W + 0.85, 6, 0, H + RH + 0.12, 0, C.ridge, 0, 0, Math.PI / 2);
  b.box(W + 0.85, 0.05, 0.1, 0, H + RH + 0.31, 0, C.slateLight);
  for (const [x, f] of [[-3.6, 0.62], [7.4, 0.7]]) {
    const p = slope(f, 1, 0.22), q = slope(f, 1, 0.26);
    b.box(0.66, 0.06, 0.82, x, p.y, p.z, C.skyFrame, a, 0, 0); b.box(0.52, 0.06, 0.66, x, q.y, q.z, C.glassDark, a, 0, 0);
  }
  // tall red-brick chimney on the front slope, just below the ridge, centre-left
  const cx = -1.4, cz = 0.75, cyb = H + RH - 1.3, cyt = H + RH + 1.7;
  b.box(0.95, cyt - cyb, 0.7, cx, (cyt + cyb) / 2, cz, C.brick);
  for (let y = cyb + 1.1; y < cyt - 0.2; y += 0.32) b.box(0.97, 0.03, 0.72, cx, y, cz, C.brickDark);
  b.box(1.08, 0.16, 0.82, cx, cyt + 0.02, cz, C.brickDark);
  b.box(1.0, 0.07, 0.74, cx, cyt + 0.13, cz, C.slateLight);
  for (const dx of [-0.2, 0.2]) b.cyl(0.11, 0.13, 0.34, 6, cx + dx, cyt + 0.3, cz, C.brickDark);
  b.box(1.1, 0.2, 0.1, cx, cyb + 0.1, cz + 0.4, C.slateLine, a, 0, 0); // lead flashing at the foot
  // ---- ivy (left end, as in both photos) and on the right part
  ivyPatch(b, -6.75, -5.75, 2.5, 4.9, 40);          // main column between the two left windows (shutters stay visible)…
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

// Low-poly Normandy orchard apple tree: short trunk, rounded spreading crown,
// a few red and green apples. Merged into the house bakers (no extra draw calls).
function appleTree(b, tiny, x, y, z, variant = 0) {
  const s = variant ? 1 : -1;
  b.cyl(0.13, 0.21, 1.55, 6, x, y + 0.77, z, C.appleTrunk);
  b.cyl(0.07, 0.10, 0.85, 5, x + 0.22 * s, y + 1.70, z + 0.08, C.appleTrunk, 0, 0, 0.55 * s);
  b.cyl(0.07, 0.10, 0.80, 5, x - 0.18 * s, y + 1.66, z - 0.12, C.appleTrunk, 0, 0, -0.48 * s);
  // Rounder, slightly lower crown (detail 1 on the main masses so it reads as a pommier, not a flat hat).
  squash(b, 1.75, x, y + 2.85, z, C.appleLeaf, 1.12, 0.88, 1.10, 1);
  squash(b, 1.20, x + 1.00 * s, y + 2.55, z + 0.28, C.appleLeaf2, 1.05, 0.82, 1.02, 1);
  squash(b, 1.15, x - 0.95 * s, y + 2.62, z - 0.25, C.appleLeaf3, 1.04, 0.82, 1.02, 1);
  squash(b, 1.00, x + 0.12 * s, y + 3.35, z - 0.12, C.appleLeaf2, 1.0, 0.80, 1.0, 0);
  squash(b, 0.95, x - 0.45 * s, y + 2.22, z + 0.50, C.appleLeaf, 1.0, 0.78, 1.0, 0);
  squash(b, 0.85, x + 0.55 * s, y + 2.18, z - 0.45, C.appleLeaf3, 1.0, 0.78, 1.0, 0);
  // Apples hung outside the crown, mostly on the chemin side (local −Z) and the lower rim.
  const apples = variant
    ? [[1.45, 2.00, -1.15, 'r'], [-1.40, 1.95, -1.10, 'g'], [0.25, 1.82, -1.55, 'r'],
       [1.55, 2.25, -0.55, 'r'], [-1.50, 2.20, -0.50, 'g'], [0.85, 1.88, -1.40, 'r2'],
       [-0.80, 1.85, -1.45, 'g'], [1.15, 2.45, -1.20, 'r'], [-1.10, 2.40, -1.25, 'r2'],
       [0.15, 2.10, -1.65, 'g']]
    : [[-1.45, 2.00, -1.15, 'r'], [1.40, 1.95, -1.10, 'g'], [-0.25, 1.82, -1.55, 'r'],
       [-1.55, 2.25, -0.55, 'r'], [1.50, 2.20, -0.50, 'g'], [-0.85, 1.88, -1.40, 'r2'],
       [0.80, 1.85, -1.45, 'g'], [-1.15, 2.45, -1.20, 'r'], [1.10, 2.40, -1.25, 'r2'],
       [-0.15, 2.10, -1.65, 'g']];
  const col = { r: C.appleRed, r2: C.appleRed2, g: C.appleGreen };
  for (const [ax, ay, az, k] of apples) squash(tiny, 0.13, x + ax, y + ay, z + az, col[k], 1.05, 1.15, 1.0, 0);
}

// Pink rhododendron: dense dark foliage and tight pink trusses, along the wall.
function rhododendron(b, tiny, x, y, z, s = 1, variant = 0) {
  const vx = variant % 2 ? 1 : -1;
  squash(b, 0.70 * s, x, y + 0.58 * s, z, C.rhodo, 1.25, 0.90, 1.15, 0);
  squash(b, 0.50 * s, x + 0.38 * s * vx, y + 0.78 * s, z + 0.12 * s, C.rhodo2, 1.08, 0.82, 1.02, 0);
  squash(b, 0.46 * s, x - 0.34 * s * vx, y + 0.70 * s, z - 0.14 * s, C.rhodo3, 1.04, 0.82, 1.02, 0);
  squash(b, 0.36 * s, x + 0.08 * s * vx, y + 0.95 * s, z + 0.05 * s, C.rhodo2, 1.0, 0.75, 1.0, 0);
  // Clusters face the chemin (local −Z) and sit slightly proud of the foliage.
  const pinks = [
    [0.10 * vx, 1.14, -0.32, C.rhodoPink, 0.20],
    [0.34 * vx, 0.98, -0.24, C.rhodoPink2, 0.17],
    [-0.26 * vx, 1.06, -0.30, C.rhodoPink3, 0.18],
    [0.04, 0.88, -0.38, C.rhodoPink2, 0.15],
    [-0.12 * vx, 1.22, -0.20, C.rhodoPink, 0.16],
  ];
  for (const [px, py, pz, c, r] of pinks) squash(tiny, r * s, x + px * s, y + py * s, z + pz * s, c, 1.15, 0.85, 1.15, 0);
}

// The beagle: smooth ellipsoid/capsule primitives painted per vertex (white legs, chest, belly, muzzle and
// tail tip; tan head, ears and flanks; black saddle), merged into three meshes (body, head, tail) so the head
// can follow the camera and the tail can wag. Built in a frame where +Z is forward and Y is up, feet at y = 0.
const DOGC = { tan: new THREE.Color(C.dogTan), black: new THREE.Color(C.dogBlack), white: new THREE.Color(C.dogWhite),
  ear: new THREE.Color(C.dogEar), collar: new THREE.Color(C.collar), nose: new THREE.Color(C.nose), eye: new THREE.Color(0x2a1c14) };
const mix = (c0, c1, t) => c0.clone().lerp(c1, Math.min(1, Math.max(0, t)));
const sstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
// push a primitive (already positioned through m) with a per-vertex colour from colourFn(x, y, z, localNormal)
function paint(b, geo, m, colourFn) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(m);
  const P = g.attributes.position, N = g.attributes.normal; g.computeBoundingBox();
  const ctr = g.boundingBox.getCenter(new THREE.Vector3());
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), c = lin(colourFn(x, y, z));
    b.p.push(x, y, z); b.n.push(N.getX(i), N.getY(i), N.getZ(i)); b.c.push(c.r, c.g, c.b);
    b.d.push(N.getX(i), N.getY(i), N.getZ(i));
  }
}
const lin = (c) => c; // DOGC colours are THREE.Colors, already linear
let DQ = 1; // dog mesh density (1 = Mare-Girouette close-up; <1 for lighter reuses)
const ell = (b, cx, cy, cz, rx, ry, rz, fn, rotX = 0, rotZ = 0, seg = 12, rings = 9) => {
  if (DQ < 1) { seg = Math.max(6, Math.round(seg * DQ)); rings = Math.max(5, Math.round(rings * DQ)); }
  const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, rotZ)), new THREE.Vector3(rx, ry, rz));
  paint(b, new THREE.SphereGeometry(1, seg, rings), m, fn);
};
const tube = (b, r0, r1, h, cx, cy, cz, fn, rotX = 0, rotZ = 0, seg = 8) => {
  const g = new THREE.CylinderGeometry(r0, r1, h, DQ < 1 ? Math.max(6, Math.round(seg * DQ)) : seg, DQ < 1 ? 3 : 12); // r0 at the top
  paint(b, g, new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, rotZ)), new THREE.Vector3(1, 1, 1)), fn);
};
export function dogParts(quality = 1) {
  DQ = quality;
  const body = new B(), head = new B(), tail = new B();
  const { tan, black, white, ear, collar, nose, eye } = DOGC;
  // coat on the torso: white belly/chest, tan flanks and haunch, black saddle over the back, tan neck
  const coat = (x, y0, z) => {
    const y = y0 - 0.05; // the torso rides 5 cm higher on longer legs; keep the markings where they were
    let c = mix(tan, black, sstep(0.335, 0.37, y) * sstep(0.22, 0.15, z) * sstep(-0.36, -0.27, z)); // saddle over the back
    c = mix(c, white, sstep(0.235, 0.19, y));                                                            // belly
    c = mix(c, white, sstep(0.22, 0.27, z) * sstep(0.37, 0.31, y));                                      // chest + front of the shoulders
    return c;
  };
  // slim beagle build: deep but narrow chest, tucked-up waist, longer legs (was a chubby, short-legged pup)
  ell(body, 0, 0.335, 0.14, 0.088, 0.115, 0.2, coat, 0, 0, 20, 14);       // chest / ribcage
  ell(body, 0, 0.34, -0.115, 0.062, 0.078, 0.2, coat, 0, 0, 20, 14);       // tucked loin
  ell(body, 0, 0.335, -0.2, 0.078, 0.095, 0.11, coat, 0, 0, 16, 11);      // hindquarters
  ell(body, 0, 0.45, 0.275, 0.066, 0.1, 0.1, (x, y, z) => mix(tan, white, sstep(0.41, 0.35, y) * 0.9), 0.6, 0, 12, 9); // neck rising forward
  // collar (torus around the neck)
  const tm = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.485, 0.305), new THREE.Quaternion().setFromEuler(new THREE.Euler(-(Math.PI / 2 - 0.6), 0, 0)), new THREE.Vector3(1, 1, 1));
  paint(body, new THREE.TorusGeometry(0.074, 0.016, DQ < 1 ? 4 : 6, DQ < 1 ? 10 : 16), tm, () => collar);
  for (const sx of [-1, 1]) {
    // front legs: white, little round paws
    tube(body, 0.036, 0.026, 0.33, sx * 0.062, 0.165, 0.2, (x, y) => mix(white, tan, sstep(0.27, 0.32, y) * 0.8), 0, 0, 9);
    ell(body, sx * 0.062, 0.022, 0.216, 0.034, 0.024, 0.048, () => white, 0, 0, 10, 7);
    // hind legs: tan thigh, white hock and paw
    ell(body, sx * 0.08, 0.29, -0.2, 0.05, 0.11, 0.095, (x, y) => mix(white, tan, sstep(0.2, 0.3, y)), 0.15, 0, 10, 8);
    tube(body, 0.03, 0.022, 0.27, sx * 0.08, 0.135, -0.235, () => white, -0.18, 0, 8);
    ell(body, sx * 0.08, 0.022, -0.215, 0.032, 0.024, 0.048, () => white, 0, 0, 10, 7);
  }
  // head (origin at the neck top; +Z forward): domed cranium, square muzzle, nose, eyes, long floppy ears
  ell(head, 0, 0.035, 0.045, 0.076, 0.076, 0.092, (x, y, z) => mix(tan, white, sstep(0.017, 0.006, Math.abs(x)) * sstep(0.05, 0.085, y) * 0.95), 0, 0, 18, 12);
  ell(head, 0, -0.012, 0.145, 0.05, 0.042, 0.085, (x, y, z) => mix(mix(tan, white, sstep(0.012, -0.012, y)), white, sstep(0.05, 0.1, z - 0.145) * 0.5), 0, 0, 14, 9);
  ell(head, 0, 0.004, 0.228, 0.024, 0.018, 0.017, () => nose, 0, 0, 10, 7);
  for (const s of [-1, 1]) {
    ell(head, s * 0.05, 0.066, 0.12, 0.0155, 0.0155, 0.0155, () => eye, 0, 0, 8, 6);
    ell(head, s * 0.078, -0.045, 0.03, 0.016, 0.105, 0.062, (x, y) => mix(ear, black, sstep(-0.04, 0.04, y) * 0.35), 0, s * 0.1, 10, 8);
  }
  // tail (origin at the root): tapered, raised sabre: tan, black band, white tip
  tube(tail, 0.014, 0.028, 0.34, 0, 0.17, 0, (x, y) => mix(mix(tan, black, sstep(0.17, 0.2, y)), white, sstep(0.27, 0.285, y)), 0, 0, 8);
  ell(tail, 0, 0.338, 0, 0.0165, 0.03, 0.0165, () => white, 0, 0, 8, 6);
  DQ = 1;
  return { body, head, tail };
}

// thinner ink outline for small things (the generic outline has a fixed 1.2 cm offset, which swamps a muzzle)
let _dogOutline = null;
export function dogOutlineMaterial() {
  if (_dogOutline) return _dogOutline;
  const base = outlineMaterial();
  const uK = { value: 0.0015 };
  const upd = () => { uK.value = (0.9 * 2 * Math.tan(THREE.MathUtils.degToRad(30))) / Math.max(400, innerHeight); }; upd(); addEventListener('resize', upd);
  const m = new THREE.MeshBasicMaterial({ color: base.color.clone(), side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uK = uK;
    sh.vertexShader = 'attribute vec3 outlineDir;\nuniform float uK;\n' + sh.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
vec3 oDir = normalize( mat3( modelViewMatrix ) * outlineDir );
mvPosition.xyz += oDir * ( uK * -mvPosition.z + 0.0022 );
gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'dogOutline';
  return (_dogOutline = m);
}
export function meshFromB(b, mat, parent, outline = true, outMat = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
  g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(b.d, 3));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  if (outline) { const o = makeOutline(m); if (outMat) o.material = outMat; o.position.set(0, 0, 0); o.quaternion.identity(); o.matrixAutoUpdate = true; m.add(o); }
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- site + garden
// Sit the existing house model on the real IGN BD TOPO footprint on Chemin du Lys,
// rotated so the long façade matches the footprint and the detailed front (+Z) faces
// the garden, away from Chemin du Lys (the plainer back faces the lane).
function chooseSite(track, terrain) {
  const fp = MARE_FOOTPRINT;
  if (!terrain.toXZ) return null;
  const [x, z] = terrain.toXZ(fp.lon, fp.lat);
  const a = (fp.angDeg * Math.PI) / 180;
  // IGN length axis (local +X) and width axis (local +Z before a possible flip)
  const ezx = Math.sin(a), ezz = Math.cos(a);
  let tx = 0, tz = 0;
  if (track && track.pts) {
    let best = 1e9;
    for (const p of track.pts) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best) { best = d; tx = p.x - x; tz = p.z - z; }
    }
  }
  let rot = a;
  if (tx * ezx + tz * ezz > 0) rot = a + Math.PI;
  let hmin = Infinity, hmax = -Infinity;
  const cs = Math.cos(rot), sn = Math.sin(rot);
  for (const [lx, lz] of [[0, 0], [fp.L / 2, fp.W / 2], [-fp.L / 2, fp.W / 2], [fp.L / 2, -fp.W / 2], [-fp.L / 2, -fp.W / 2]]) {
    const h = terrain.heightAt(x + lx * cs + lz * sn, z - lx * sn + lz * cs);
    hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
  }
  return { x, z, rot, score: 0, dc: 0, sd: 0, pathD: 0, drop: hmax - hmin, source: fp.source, fp };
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

  // reserve the house, a narrow grass strip on the chemin side, and the garden terrace
  // (not the lane itself). Neighbouring IGN houses stay.
  terrain.reserved = terrain.reserved || [];
  for (let lx = -11; lx <= 11; lx += 5.5) for (let lz = -5; lz <= 12; lz += 5.5) { const w = W2(lx, lz); terrain.reserved.push({ x: w.x, z: w.z, r: 4.2, home: true }); }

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
  // Gravel terrace and garden fence live only on local +Z (the garden). The chemin
  // side (local -Z) is just the plain back wall meeting grass / the lane verge —
  // no paved strip, no sidewalk, no grille.
  quad(flat, [[-9.7, ZF + 0.05], [9.3, ZF + 0.05], [9.3, FENCE_Z], [-9.7, FENCE_Z]], C.gravel, 0.13);
  // The invented ~30 m dirt track is gone: the ride now starts on the real Chemin du Lys.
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
  // Keep only the garden / gable trees; the chemin side is dressed with pommiers below.
  for (const [lx, lz, h, r, cols] of [[16.5, 2, 8, 2.6, [C.leaf, C.leaf3]], [-18.5, 19, 10, 3.6, [C.leaf3, C.leaf2, C.leaf]]]) {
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
  // Chemin du Lys side (local −Z): two orchard apple trees on the grass between
  // the back wall and the lane, and pink rhododendrons along the wall base.
  // No paved strip, no fence. Placed after the garden so its rnd() sequence is unchanged.
  {
    const trees = [[-5.3, -8.2, 0], [3.3, -7.9, 1]];
    for (const [lx, lz, v] of trees) {
      if (!roadClear(lx, lz, 3.6)) continue;
      appleTree(g, tiny, lx, gy(lx, lz), lz, v);
    }
    let i = 0;
    for (let lx = -8.2; lx <= 8.25; lx += 1.35) {
      const lz = -ZF - 0.92 - (i % 2) * 0.14;
      rhododendron(g, tiny, lx, gy(lx, lz), lz, 0.95 + (i % 3) * 0.06, i);
      i++;
    }
  }
  bake.add(g, X, base, Z, rot, 'small');
  bake.add(tiny, X, base, Z, rot, 'tiny');
  bake.add(flat, X, base, Z, rot, 'flat');
  const mat = toonMat({ vertexColors: true });
  // slate skin: one textured mesh for both pitches (1 draw call; shadows received only, silhouette outlined by the slabs)
  const roofMat = toonMat({ map: makeSlateTexture(), color: 0xffffff });
  const roof = new THREE.Mesh(buildRoofSkin(), roofMat); roof.position.set(X, base, Z); roof.rotation.y = rot; roof.receiveShadow = true; roof.castShadow = false;
  scene.add(roof);
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { roof.visible = Math.hypot(X - cam.position.x, Z - cam.position.z) < 1000; });
  bake.build(scene, mat, { kinds: {
    big: { far: 2200, shadow: true, outline: true }, small: { far: 900, shadow: true, outline: true },
    tiny: { far: 320, shadow: false, outline: false }, flat: { far: 900, shadow: false, outline: false } } });

  // ---- the beagle on the lawn in front of the flower bed, looking towards the camera of the evening photo
  const dog = new THREE.Group(), parts = dogParts(), dogBody = new THREE.Group(); dog.add(dogBody); dogBody.scale.setScalar(1.25);
  const dom = dogOutlineMaterial();
  meshFromB(parts.body, mat, dogBody, true, dom);
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.525, 0.33); headPivot.rotation.x = 0.12; dogBody.add(headPivot); meshFromB(parts.head, mat, headPivot, true, dom);
  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0.385, -0.325); tailPivot.rotation.x = -0.4; dogBody.add(tailPivot); meshFromB(parts.tail, mat, tailPivot, true, dom);
  const dl = { x: -3.2, z: 8.2 }, dw = W2(dl.x, dl.z);
  dog.position.set(dw.x, terrain.heightAt(dw.x, dw.z) + 0.02, dw.z);
  dog.rotation.y = rot - 1.6;
  scene.add(dog);
  let wag = 0;
  const dogUpdate = (dt, camPos) => {
    wag += dt;
    tailPivot.rotation.z = Math.sin(wag * 11) * 0.38;
    if (camPos) { // head follows the camera a little
      const lp = dog.worldToLocal(camPos.clone());
      const yaw = THREE.MathUtils.clamp(Math.atan2(lp.x, lp.z), -0.8, 0.8);
      headPivot.rotation.y += (yaw - headPivot.rotation.y) * Math.min(1, dt * 3);
    }
  };
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { dog.visible = Math.hypot(dog.position.x - cam.position.x, dog.position.z - cam.position.z) < 300; });

  const info = { x: X, z: Z, rot, base, site, local: W2, groundAt: groundW, dog: { pos: dog.position, obj: dog, update: dogUpdate }, tris: bake.tris };
  terrain.home = info;
  console.log('Mare-Girouette:', JSON.stringify({ x: +X.toFixed(2), z: +Z.toFixed(2), rot: +rot.toFixed(3), drop: site.drop.toFixed(2), source: site.source, tris: bake.tris }));
  return info;
}

// ---------------------------------------------------------------- intro flyover
// Keyframes in the house frame: [time s, camera (lx, height above ground, lz), target (lx, h, lz)].
const KEYS = [
  [0.0, [-34, 26, 52], [0, 3, 2]],      // high establishing shot from over the road
  [3.0, [-22, 9, 34], [-1, 3.2, 1]],    // descending, 3/4 view of the façade (evening photo)
  [5.5, [-10, 1.8, 23], [0.5, 2.8, 0]], // the evening photo's viewpoint
  [8.0, [-4.15, 0.6, 10.4], [-3.2, 0.42, 8.2]], // down to the beagle in the front garden
  [10.5, [0.0, 1.6, 12.8], [0.0, 2.7, 0]],  // the frontal photo: terrace, bench, wisteria
  [12.6, [3, 7.5, 23], null],            // crane up over the garden, turning towards the rider on the road
];
export function createIntro({ home, track, camera, sampleTrack, groundAt, duration = 15, onDone, keep = null }) {
  const w = (k) => { const p = home.local(k[0], k[2]); return new THREE.Vector3(p.x, home.groundAt(k[0], k[2]) + k[1], p.z); };
  const s0 = sampleTrack(track, 0), ah = sampleTrack(track, 15).pos;
  const endCam = new THREE.Vector3(s0.pos.x - s0.dir.x * 9, s0.pos.y + 4, s0.pos.z - s0.dir.z * 9);
  if (groundAt) endCam.y = Math.max(endCam.y, groundAt(endCam.x, endCam.z) + 2.5);
  const endLook = new THREE.Vector3(ah.x, ah.y + 1, ah.z);
  const KS = home.introKeys || KEYS;
  const times = KS.map((k) => k[0] * duration / 15).concat([duration]);
  const riderLook = new THREE.Vector3(s0.pos.x + s0.dir.x * 4, s0.pos.y + 1, s0.pos.z + s0.dir.z * 4);
  const P = KS.map((k) => w(k[1])).concat([endCam]), T = KS.map((k) => (k[2] ? w(k[2]) : riderLook)).concat([endLook]);
  const cr = (arr, i, u) => { // Catmull-Rom through the keys
    const p0 = arr[Math.max(0, i - 1)], p1 = arr[i], p2 = arr[Math.min(arr.length - 1, i + 1)], p3 = arr[Math.min(arr.length - 1, i + 2)];
    const u2 = u * u, u3 = u2 * u, out = new THREE.Vector3();
    for (const ax of ['x', 'y', 'z']) out[ax] = 0.5 * (2 * p1[ax] + (-p0[ax] + p2[ax]) * u + (2 * p0[ax] - 5 * p1[ax] + 4 * p2[ax] - p3[ax]) * u2 + (-p0[ax] + 3 * p1[ax] - 3 * p2[ax] + p3[ax]) * u3);
    return out;
  };
  // overlay: title + skip hint (English UI)
  const ov = document.createElement('div');
  ov.id = 'home-intro';
  ov.innerHTML = '<div class="hi-title">' + (home.title || 'La Mare-Girouette') + '</div><div class="hi-sub">' + (home.sub || 'Le Beuron · Normandy') + '</div><div class="hi-skip">Press any key to skip ▸</div>';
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
  const nearBefore = camera.near; camera.near = 0.35; camera.updateProjectionMatrix(); // allow the close-up on the beagle (game near plane is 1 m)
  const finish = () => {
    if (intro.done) return; intro.done = true;
    removeEventListener('keydown', skip, true);
    camera.near = nearBefore; camera.updateProjectionMatrix();
    ov.remove(); st.remove(); for (const el of hidden) el.style.visibility = '';
    if (onDone) onDone();
  };
  const skip = (e) => { if (intro.t < 0.4) return; if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; finish(); };
  // v0.5.61: a click / tap on the screen no longer skips the house intro (Mare-Girouette, Pornichet); a key press still does
  addEventListener('keydown', skip, true);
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
    if (home.dog) home.dog.update(dt, camera.position);
    const title = ov.querySelector('.hi-title'), sub = ov.querySelector('.hi-sub');
    const vis = t > 0.6 && t < duration - 3.5 ? 1 : 0; title.style.opacity = sub.style.opacity = vis;
    if (t > duration - 1.6) ov.classList.remove('bars');
    if (intro.t >= duration && !intro.paused) finish();
    return true;
  };
  return intro;
}

// ---------------------------------------------------------------- arrival at the end of the loop
// The GPX loop starts and ends at home: the finish is the point of the last leg closest to the
// garden gate. Arrival shot: from the chase camera, swing round to the façade, then hand over
// to the ride summary.
export function homeFinishDistance(home, track, sampleTrack) {
  const gate = home.gateLocal ? home.local(...home.gateLocal) : home.local(0, -9); // back of the house, towards Chemin du Lys
  let best = { d: track.length, e: Infinity };
  for (let d = Math.max(0, track.length - 700); d <= track.length; d += 2) {
    const p = sampleTrack(track, d).pos, e = Math.hypot(p.x - gate.x, p.z - gate.z);
    if (e < best.e) best = { d, e };
  }
  return best;
}
const ARRIVAL_KEYS = [
  [2.0, [-26, 12, 44], [0, 3, 2]],
  [4.6, [-14, 4.5, 27], [-0.5, 3.0, 0]],
  [7.0, [6, 6.5, 26], [0, 3.2, 0]],
];
export function createArrival({ home, camera, groundAt, duration = 7, onDone, keep = null }) {
  const w = (k) => { const p = home.local(k[0], k[2]); return new THREE.Vector3(p.x, home.groundAt(k[0], k[2]) + k[1], p.z); };
  const AK = home.arrivalKeys || ARRIVAL_KEYS;
  const P = [camera.position.clone()].concat(AK.map((k) => w(k[1])));
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const T = [camera.position.clone().addScaledVector(fwd, 20)].concat(AK.map((k) => w(k[2])));
  // Villard: jump to a clear opening shot. A spline from the chase camera cuts through village walls.
  if (home.cutArrival && P.length > 1) { P[0].copy(P[1]); T[0].copy(T[1]); }
  if (home.clampCamera) home.clampCamera(P[0]);
  const times = [0].concat(AK.map((k) => k[0] * duration / 7));
  const ov = document.createElement('div');
  ov.id = 'home-arrival';
  ov.innerHTML = '<div class="ha-title">' + (home.arrivalTitle || 'Welcome home') + '</div><div class="ha-sub">' + (home.arrivalSub || 'La Mare-Girouette · Le Beuron') + '</div><div class="ha-skip">Click or press any key for your ride summary ▸</div>';
  const st = document.createElement('style');
  st.textContent = `#home-arrival{position:fixed;inset:0;z-index:50;pointer-events:none;font-family:system-ui,sans-serif;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.45)}
#home-arrival .ha-title{position:absolute;left:6vw;bottom:16vh;font-size:clamp(28px,4.4vw,64px);font-weight:800;opacity:0;transition:opacity .8s}
#home-arrival .ha-sub{position:absolute;left:6.2vw;bottom:11.5vh;font-size:clamp(14px,1.6vw,24px);opacity:0;transition:opacity .8s}
#home-arrival .ha-skip{position:absolute;z-index:2;right:3vw;bottom:9vh;font-size:15px;background:rgba(30,40,48,.55);padding:8px 14px;border-radius:18px}
#home-arrival:before,#home-arrival:after{content:'';position:absolute;left:0;right:0;height:7vh;background:#141a1f}
#home-arrival:before{top:0}#home-arrival:after{bottom:0}`;
  const hidden = [];
  for (const el of document.body.children) if (el !== keep && el.tagName !== 'SCRIPT' && el.style.visibility !== 'hidden') { hidden.push(el); el.style.visibility = 'hidden'; }
  document.head.appendChild(st); document.body.appendChild(ov);
  const arr = { t: 0, paused: false, done: false, duration };
  const finish = () => {
    if (arr.done) return; arr.done = true;
    removeEventListener('keydown', skip, true); removeEventListener('pointerdown', skip, true);
    ov.remove(); st.remove(); for (const el of hidden) el.style.visibility = '';
    if (onDone) onDone();
  };
  const skip = (e) => { if (arr.t < 0.6) return; if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; finish(); };
  addEventListener('keydown', skip, true); addEventListener('pointerdown', skip, true);
  arr.skip = finish;
  const cr = (a, i, u) => {
    if (home.linearArrival) {
      const p1 = a[i], p2 = a[Math.min(a.length - 1, i + 1)];
      return new THREE.Vector3().copy(p1).lerp(p2, u);
    }
    const p0 = a[Math.max(0, i - 1)], p1 = a[i], p2 = a[Math.min(a.length - 1, i + 1)], p3 = a[Math.min(a.length - 1, i + 2)], u2 = u * u, u3 = u2 * u, o = new THREE.Vector3();
    for (const ax of ['x', 'y', 'z']) o[ax] = 0.5 * (2 * p1[ax] + (-p0[ax] + p2[ax]) * u + (2 * p0[ax] - 5 * p1[ax] + 4 * p2[ax] - p3[ax]) * u2 + (-p0[ax] + 3 * p1[ax] - 3 * p2[ax] + p3[ax]) * u3); return o;
  };
  arr.update = (dt) => {
    if (arr.done) return false;
    if (!arr.paused) arr.t += dt;
    const t = Math.min(arr.t, duration);
    let i = 0; while (i < times.length - 2 && t > times[i + 1]) i++;
    let u = (t - times[i]) / (times[i + 1] - times[i]); u = u * u * (3 - 2 * u);
    const pos = cr(P, i, u), look = cr(T, i, u);
    const gmin = (groundAt ? groundAt(pos.x, pos.z) : home.groundAt(0, 0)) + 0.8;
    if (pos.y < gmin) pos.y = gmin;
    if (home.clampCamera) {
      home.clampCamera(pos);
      const g2 = (groundAt ? groundAt(pos.x, pos.z) : home.groundAt(0, 0)) + 0.8;
      if (pos.y < g2) pos.y = g2;
      home.clampCamera(pos);
    }
    camera.position.copy(pos); camera.lookAt(look);
    if (home.dog) home.dog.update(dt, camera.position);
    const vis = t > 1.2 ? 1 : 0; ov.querySelector('.ha-title').style.opacity = ov.querySelector('.ha-sub').style.opacity = vis;
    if (arr.t >= duration && !arr.paused) finish();
    return true;
  };
  return arr;
}
