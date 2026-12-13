// Normandy route: real buildings (IGN BD TOPO footprints) in the toon style, the
// churches and châteaux as dedicated landmarks, side lanes and parked cars.
// Own code; flat colours + outlines in the spirit of the rest of the Normandy toon world.
import * as THREE from 'three';
import { B } from './normandy-world.js';
import { toonMat, toonInstanceMat, makeOutline } from './normandy-toon.js';
import { SegIndex } from './normandy-ign.js';


let seed = 7771;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = (a) => a[Math.floor(rand() * a.length) % a.length];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));


// single outward-facing quad (2 triangles) on a facade: axis 'z' → plane normal ±Z, 'x' → ±X; roll rotates in the plane
const _lin = new Map();
const lin = (hex) => { let c = _lin.get(hex); if (!c) _lin.set(hex, c = new THREE.Color(hex)); return c; };
function quad(b, w, h, x, y, z, color, axis = 'z', dir = 1, roll = 0) {
  const c = lin(color), cr = Math.cos(roll), sr = Math.sin(roll), hw = w / 2, hh = h / 2;
  const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => [u * cr - v * sr, u * sr + v * cr]);
  const P = pts.map(([u, v]) => axis === 'z' ? [x + u * dir, y + v, z] : [x, y + v, z - u * dir]);
  const N = axis === 'z' ? [0, 0, dir] : [dir, 0, 0];
  for (const i of [0, 1, 2, 0, 2, 3]) { b.p.push(...P[i]); b.n.push(...N); b.c.push(c.r, c.g, c.b); b.d.push(...N); }
}

const C = {
  plaster: [0xf7efdc, 0xf4e6cf, 0xfaf4e8, 0xf2e2c4, 0xefe3cf],
  render: [0xf1e3c6, 0xeedcb8, 0xf5ead4, 0xe9d7b5, 0xf3e6d2],           // modern pavilions (beige / cream)
  beam: [0x6a4330, 0x5a3a2c, 0x744a33, 0x4f3a2e],
  brick: [0xb06048, 0xa65a44, 0xb86c52], brickLight: 0xdcae8c,
  stone: [0xe4d8bf, 0xdccfb2, 0xe8dfca], grison: [0x9a5a3a, 0x8c5236, 0xa86a44],
  slate: [0x56657a, 0x4f5d72, 0x5f6e84], tile: [0xa9573e, 0xb4683f, 0x9a4c36, 0xc0754a], thatch: [0xc89a52, 0xd0a65e], pale: [0xd8d3c6, 0xcfcabe, 0xe2ddd2],
  shutter: [0x4f86b5, 0x5a9a6e, 0xb94a3e, 0xf2eee6, 0x2f6f63, 0x8fb7d8, 0x7a8f5a],
  door: [0x4c7a5a, 0x8a3b2e, 0x3f6694, 0x6a4330, 0xd8c07a],
  glass: 0x3f6f9a, frame: 0xfbfaf4, chimney: 0xb4644a, ridge: 0x5d8a3c,
  shed: [0xb7c0aa, 0xa9b49d, 0xd8d2bf, 0x9fb0a0, 0xc9c2a8], shedRoof: [0x6b7680, 0x7b858c, 0x5f6b62, 0x8f5a44],
  barn: [0x8a4f3a, 0x7a5a44, 0x6e4a36], plank: 0x5a3a2c, awning: [0xc0392b, 0x2f6fc0, 0x3f8a5a, 0xe0a030],
};

// ---------- building pieces (local frame: long side L along X, depth W along Z, front = +Z) ----------
// details are single quads floating 4-9 cm off the wall (cheap: ~8 triangles per window)
function windowBox(b, x, y, zf, w, h, sh, dir = 1) {
  quad(b, w + 0.24, h + 0.24, x, y, zf + dir * 0.04, C.frame, 'z', dir);
  quad(b, w, h, x, y, zf + dir * 0.06, C.glass, 'z', dir);
  quad(b, 0.07, h, x, y, zf + dir * 0.07, C.frame, 'z', dir);
  if (sh) { quad(b, w * 0.5, h + 0.1, x - w * 0.8, y, zf + dir * 0.05, sh, 'z', dir); quad(b, w * 0.5, h + 0.1, x + w * 0.8, y, zf + dir * 0.05, sh, 'z', dir); }
}
function sideWindow(b, z, y, xf, w, h, dir = 1) {
  quad(b, w + 0.22, h + 0.22, xf + dir * 0.04, y, z, C.frame, 'x', dir);
  quad(b, w, h, xf + dir * 0.06, y, z, C.glass, 'x', dir);
}
function openings(det, L, W, h, o) {
  const storeys = h > 5.6 ? 2 : 1, sh = o.shutter, n = Math.max(1, Math.floor((L - 1.5) / 3.1));
  for (const [zs, front] of [[W / 2, true], [-W / 2, false]]) {
    const dir = zs > 0 ? 1 : -1;
    for (let s = 0; s < storeys; s++) {
      const y = s === 0 ? Math.min(1.55, h * 0.45) : Math.min(h - 1.2, h * 0.72);
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + (i + 0.5) * (L / n);
        if (front && s === 0 && i === Math.floor(n / 2)) { quad(det, 1.3, 2.3, x, 1.12, zs + dir * 0.04, C.frame, 'z', dir); quad(det, 1.0, 2.05, x, 1.03, zs + dir * 0.06, o.door, 'z', dir); continue; }
        if (!front && rand() < 0.35) continue;
        windowBox(det, x, y, zs, o.ww, o.wh, sh, dir);
      }
    }
  }
  if (W > 4.5) for (const xs of [L / 2, -L / 2]) sideWindow(det, 0, h + 0.9 + (W > 8 ? 0.5 : 0), xs, 0.6, 0.7, xs > 0 ? 1 : -1);
}
function timberFrame(det, L, W, h, beam) {
  const bt = 0.17;
  for (const zs of [W / 2, -W / 2]) {
    const dir = zs > 0 ? 1 : -1, zf = zs + dir * 0.03;
    const nPost = Math.max(3, Math.round(L / 1.25));
    for (let i = 0; i <= nPost; i++) quad(det, bt, h - 0.5, -L / 2 + (i / nPost) * L, (h + 0.5) / 2, zf, beam, 'z', dir);
    quad(det, L, bt, 0, 0.58, zf, beam, 'z', dir); quad(det, L, bt, 0, h - 0.08, zf, beam, 'z', dir);
    if (h > 4.2) quad(det, L, bt, 0, h * 0.53, zf, beam, 'z', dir);
    const top = h > 4.2 ? h * 0.53 : 0.58, span = h - 0.08 - top, sw = L / nPost;
    for (let i = 0; i < nPost; i += 3) { const x = -L / 2 + (i + 0.5) * sw; const Lb = Math.hypot(sw, span); quad(det, bt, Lb, x, top + span / 2, zf, beam, 'z', dir, ((i / 3) % 2 ? 1 : -1) * Math.atan2(sw, span)); }
  }
  for (const xs of [L / 2, -L / 2]) { const dir = xs > 0 ? 1 : -1, xf = xs + dir * 0.03; quad(det, bt, h - 0.5, xf, (h + 0.5) / 2, W / 2 - 0.1, beam, 'x', dir); quad(det, bt, h - 0.5, xf, (h + 0.5) / 2, -W / 2 + 0.1, beam, 'x', dir); quad(det, W, bt, xf, h - 0.08, 0, beam, 'x', dir); quad(det, bt, h - 0.5, xf, (h + 0.5) / 2, 0, beam, 'x', dir); }
}
function quoins(det, L, W, h, col) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let y = 0.35, k = 0; y < h - 0.2; y += 0.55, k++) {
    quad(det, k % 2 ? 0.55 : 0.4, 0.45, sx * (L / 2 - (k % 2 ? 0.275 : 0.2)), y, sz * (W / 2 + 0.03), col, 'z', sz);
    quad(det, k % 2 ? 0.4 : 0.55, 0.45, sx * (L / 2 + 0.03), y, sz * (W / 2 - (k % 2 ? 0.2 : 0.275)), col, 'x', sx);
  }
}

// massing + details for one footprint part
export function makeBuilding(kind, L, W, h, style, look = {}) {
  const mass = new B(), det = new B();
  let roofH = W * 0.55, overL = 0.5, overW = 0.45, roof = pick(C.slate), wall = pick(C.plaster);
  const o = { shutter: rand() < 0.75 ? pick(C.shutter) : null, door: pick(C.door), ww: 0.85, wh: 1.05 };
  if (kind === 'A') { // annexe: shed / garage / outbuilding
    wall = rand() < 0.5 ? pick(C.barn) : pick(C.plaster); roof = pick(C.tile); roofH = W * 0.35;
    mass.box(L, h, W, 0, h / 2, 0, wall);
    if (L > 3 && W > 2.5) quad(det, Math.min(2.4, L * 0.5), Math.min(2.0, h * 0.8), 0, Math.min(1.0, h * 0.8) / 2, W / 2 + 0.05, C.barn.includes(wall) ? C.plank : pick(C.door));
    mass.gable(L + 0.4, roofH, W + 0.5, 0, h, 0, roof);
    return { mass, det, roofH };
  }
  if (kind === 'F' || kind === 'I' || kind === 'G' || kind === 'S') { // farm sheds, industry
    const modern = kind === 'I' || L * W > 260 || kind === 'S';
    if (kind === 'G') { mass.box(L, h, W, 0, h / 2, 0, 0xdfeee8); mass.gable(L, W * 0.3, W, 0, h, 0, 0xcfe6e0); return { mass, det, roofH: W * 0.3 }; }
    if (modern) {
      wall = pick(C.shed); roof = pick(C.shedRoof); roofH = Math.min(3.2, W * 0.16);
      mass.box(L, h, W, 0, h / 2, 0, wall);
      for (let x = -L / 2 + 2; x < L / 2 - 1; x += 2.5) quad(det, 0.08, h - 0.2, x, h / 2, W / 2 + 0.03, 0x8c9488);
      quad(det, Math.min(5, L * 0.3), Math.min(4.2, h - 0.4), L * 0.18, Math.min(4.2, h - 0.4) / 2, W / 2 + 0.06, 0x707a80);
      mass.gable(L + 0.3, roofH, W + 0.6, 0, h, 0, roof);
    } else {
      wall = rand() < 0.6 ? pick(C.barn) : pick(C.plaster); roof = rand() < 0.6 ? pick(C.tile) : pick(C.slate); roofH = W * 0.5;
      mass.box(L, h, W, 0, h / 2, 0, wall);
      if (C.barn.includes(wall)) for (let x = -L / 2; x <= L / 2 + 0.01; x += 1.0) quad(det, 0.07, h, x, h / 2, W / 2 + 0.03, C.plank);
      else timberFrame(det, L, W, h, pick(C.beam));
      quad(det, Math.min(3.6, L * 0.35), Math.min(3.3, h - 0.3), 0, Math.min(3.3, h - 0.3) / 2, W / 2 + 0.06, C.plank);
      mass.gable(L * 1.04, roofH, W * 1.16, 0, h, 0, roof);
    }
    return { mass, det, roofH };
  }
  // houses / shops
  if (style === 'timber') { wall = pick(C.plaster); roof = rand() < 0.55 ? pick(C.tile) : pick(C.slate); roofH = W * 0.62; }
  else if (style === 'thatch') { wall = pick(C.plaster); roof = pick(C.thatch); roofH = W * 0.72; overL = 0.6; overW = 0.7; }
  else if (style === 'brick') { wall = pick(C.brick); roof = pick(C.slate); roofH = W * 0.55; }
  else if (style === 'stone') { wall = pick(C.stone); roof = pick(C.slate); roofH = W * 0.55; }
  else if (style === 'grison') { wall = pick(C.grison); roof = pick(C.tile); roofH = W * 0.55; }
  else { wall = pick(C.render); roof = rand() < 0.7 ? pick(C.tile) : pick(C.slate); roofH = W * 0.45; } // pavilion
  if (look.roof === 'slate') roof = pick(C.slate);
  else if (look.roof === 'tile') roof = pick(C.tile);
  else if (look.roof === 'pale') roof = pick(C.pale);
  if (look.wall) wall = look.wall;
  if (W > 11) roofH = Math.min(roofH, 5.5 + W * 0.15);
  mass.box(L, h, W, 0, h / 2, 0, wall);
  if (style === 'timber' || style === 'thatch' || look.timber) timberFrame(det, L, W, h, pick(C.beam));
  if (style === 'brick') { quoins(det, L, W, h, C.brickLight); for (const sz of [1, -1]) quad(det, L, 0.22, 0, h * 0.5, sz * (W / 2 + 0.03), C.brickLight, 'z', sz); }
  if (style === 'stone' || style === 'grison') quoins(det, L, W, h, 0xf3ecdc);
  openings(det, L, W, h, o);
  if (kind === 'M') { mass.box(Math.min(L - 1, 6), 0.18, 1.1, 0, 2.55, W / 2 + 0.55, pick(C.awning)); quad(det, Math.min(L - 1.5, 5), 1.6, 0, 1.25, W / 2 + 0.07, C.glass); }
  mass.gable(L + overL * 2, roofH, W + overW * 2, 0, h - 0.05, 0, roof);
  if (style === 'thatch') mass.box(L + overL * 1.6, 0.42, 0.85, 0, h - 0.05 + roofH - 0.12, 0, C.ridge);
  // chimneys on the ridge line
  if (rand() < 0.85) { const cx = (rand() < 0.5 ? -1 : 1) * L * (0.22 + rand() * 0.18); mass.box(0.7, roofH * 0.55 + 1.0, 0.75, cx, h + roofH * 0.6, 0, style === 'brick' ? C.brickLight : C.chimney); }
  if (L > 12 && rand() < 0.6) mass.box(0.7, roofH * 0.55 + 1.0, 0.75, -L * 0.38, h + roofH * 0.6, 0, C.chimney);
  // dormers on bigger roofs
  if (L > 9 && W > 6.5 && rand() < 0.5) for (const dx of [-L * 0.22, L * 0.22]) { const dz = W * 0.18, dy = h + roofH * 0.25; mass.box(1.2, 1.1, 1.0, dx, dy + 0.45, dz + 0.35, wall); mass.gable(1.5, 0.7, 1.4, dx, dy + 1.0, dz + 0.35, roof); windowBox(det, dx, dy + 0.45, dz + 0.85, 0.6, 0.65, null); }
  return { mass, det, roofH };
}

// ---------- place every IGN footprint ----------
// world: { bake, houses(list), free(x,z,r), addHouse(h) }, ign data, terrain, road query
// Le Beuron / Chemin du Lys: first neighbouring houses around Mare-Girouette,
// styled from the IGN ortho (slate vs pale roofs, timber only where it reads
// as a traditional façade). The Mare-Girouette footprint itself is skipped —
// the dedicated house model sits on it.
const MARE_IGN = [0.510986, 49.035298];
const BROGLIE_MAIRIE = [0.5287308, 49.0090304];
const BEURON_LOOK = [
  { lon: 0.510117, lat: 49.035051, style: 'pavilion', roof: 'slate' },           // 67 Rue du Beuron (corner house)
  { lon: 0.509780, lat: 49.034784, style: 'pavilion', roof: 'slate' },           // garden house south of 67
  { lon: 0.509871, lat: 49.034832, style: 'pavilion', roof: 'slate' },           // its annex
  { lon: 0.508535, lat: 49.035044, style: 'pavilion', roof: 'pale' },            // isolated pale-roof house west
  { lon: 0.510935, lat: 49.034906, style: 'stone', roof: 'slate' },              // farm-cluster houses east of the fork
  { lon: 0.510833, lat: 49.034956, style: 'stone', roof: 'slate' },
  { lon: 0.510953, lat: 49.035054, style: 'stone', roof: 'slate' },
  { lon: 0.511631, lat: 49.034565, style: 'pavilion', roof: 'slate' },
  { lon: 0.512000, lat: 49.034331, style: 'pavilion', roof: 'slate' },
  { lon: 0.510085, lat: 49.035954, style: 'pavilion', roof: 'slate' },
  { lon: 0.509112, lat: 49.036176, style: 'stone', roof: 'slate' },
  { lon: 0.509292, lat: 49.036211, style: 'stone', roof: 'slate' },
];
const nearLL = (a, b, m = 0.00003) => Math.abs(a[0] - b[0]) < m && Math.abs(a[1] - b[1]) < m;
const beuronLook = (lon, lat) => BEURON_LOOK.find((q) => nearLL([q.lon, q.lat], [lon, lat]));

export function placeIGNBuildings(world, ign, terrain, opts = {}) {
  const { bake } = world, toXZ = terrain.toXZ, stats = { placed: 0, shifted: 0, dropRoad: 0, dropWater: 0, dropReserved: 0, dropLane: 0, kinds: {}, detail: 0 };
  const broglie = (() => { const l = (ign.landmarks || []).find((q) => q.name === 'Église Saint-Martin'); return l ? toXZ(l.c[0], l.c[1]) : null; })();
  const CLEAR = 5.3; // footprint edge to road centre (2 m half road + verge + a car width)
  const lanes = opts.lanes;
  for (let bi = 0; bi < ign.b.length; bi++) {
    const [lon, lat, L0, W0, ang, hRaw, kind] = ign.b[bi];
    if (nearLL(MARE_IGN, [lon, lat])) { stats.dropReserved++; continue; } // custom Mare-Girouette model
    let [x, z] = toXZ(lon, lat);
    const a = (ang * Math.PI) / 180;
    let L = L0, W = W0;
    // corners in world space for the clearance test
    const ex = [Math.cos(a), -Math.sin(a)], ez = [Math.sin(a), Math.cos(a)];
    const probe = () => { let m = Infinity, bx = 0, bz = 0; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0], [0, 0]]) { const px = x + ex[0] * u * L / 2 + ez[0] * v * W / 2, pz = z + ex[1] * u * L / 2 + ez[1] * v * W / 2, d = terrain.distTo(px, pz); if (d < m) { m = d; bx = px; bz = pz; } } return { m, bx, bz }; };
    let pr = probe();
    const lookEarly = beuronLook(lon, lat);
    if (pr.m < CLEAR && !lookEarly) {
      // push away from the nearest road point
      const r = world.road.q(pr.bx, pr.bz, 30);
      if (!(r.d < 30)) { stats.dropRoad++; continue; }
      let dx = pr.bx - r.px, dz = pr.bz - r.pz; const Ln = Math.hypot(dx, dz);
      if (Ln < 0.5) { dx = x - r.px; dz = z - r.pz; }
      const Lm = Math.hypot(dx, dz) || 1, need = CLEAR - pr.m + 0.3;
      if (need > 9) { stats.dropRoad++; continue; }
      x += dx / Lm * need; z += dz / Lm * need; pr = probe();
      if (pr.m < CLEAR - 0.2) { stats.dropRoad++; continue; }
      stats.shifted++;
    }
    const rad = Math.hypot(L, W) / 2;
    if ((terrain.reserved || []).some((q) => Math.hypot(q.x - x, q.z - z) < q.r + rad * 0.7)) { stats.dropReserved++; continue; }
    if (terrain.wet && (terrain.wet(x, z, Math.min(L, W) * 0.3 + 1) || [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([u, v]) => terrain.wet(x + ex[0] * u * L / 2 + ez[0] * v * W / 2, z + ex[1] * u * L / 2 + ez[1] * v * W / 2, 0.3)))) { stats.dropWater++; continue; }
    if (lanes && lanes.hit(x, z, Math.min(L, W) * 0.35)) { stats.dropLane++; continue; }
    // front towards the road
    const rq = world.road.q(x, z, 400);
    let rot = a;
    if (rq.d < 400) { const tx = rq.px - x, tz = rq.pz - z; if (tx * ez[0] + tz * ez[1] < 0) rot = a + Math.PI; }
    // style by place
    const dB = broglie ? Math.hypot(x - broglie[0], z - broglie[1]) : 1e9;
    const r = rand();
    let style = 'pavilion';
    if (kind === 'H' || kind === 'M') {
      if (dB < 380) style = r < 0.32 ? 'brick' : r < 0.55 ? 'stone' : r < 0.78 ? 'timber' : r < 0.88 ? 'grison' : 'pavilion';
      else style = r < 0.46 ? 'timber' : r < 0.6 ? 'stone' : r < 0.68 ? 'brick' : r < 0.73 ? 'thatch' : r < 0.77 ? 'grison' : 'pavilion';
      if (L * W > 160 && style === 'thatch') style = 'stone';
    }
    const look = beuronLook(lon, lat);
    if (look && look.style) style = look.style;
    let h = hRaw > 0 ? hRaw : kind === 'A' ? 2.6 : kind === 'H' ? 4.2 : 5;
    h = kind === 'A' ? clamp(h, 2.2, 4) : kind === 'H' || kind === 'M' ? clamp(h, 2.7, dB < 380 ? 10 : 7.5) : clamp(h, 3, 10);
    if (style === 'thatch') h = Math.min(h, 3.4);
    const { mass, det } = makeBuilding(kind, L, W, h, style, look || {});
    if (nearLL(BROGLIE_MAIRIE, [lon, lat])) { stats.mairieReplaced = true; continue; } // custom Broglie town-hall model (broglie-mairie.js), same random sequence
    // lowest ground under the footprint; the plinth goes down to it
    let y = Infinity, yMax = -Infinity;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const gy = terrain.heightAt(x + ex[0] * u * L / 2 + ez[0] * v * W / 2, z + ex[1] * u * L / 2 + ez[1] * v * W / 2); y = Math.min(y, gy); yMax = Math.max(yMax, gy); }
    const drop = yMax - y;
    const base = y + Math.min(drop, 0.8) - 0.15;
    if (base - y > 0.05) mass.box(L + 0.12, base - y + 0.6, W + 0.12, 0, -(base - y) / 2 + 0.2, 0, 0xb9ad98);
    bake.add(mass, x, base, z, rot, 'big');
    const near = terrain.distTo(x, z) < 260;
    if (near && det.p.length) { bake.add(det, x, base, z, rot, 'det'); stats.detail++; }
    const H = { x, z, y: base, rot, w: L, d: W, h, r: rad + 1.2, type: kind === 'H' || kind === 'M' ? (style === 'pavilion' ? 'timber' : style) : 'barn', ign: true, kind };
    world.addHouse(H);
    stats.placed++; stats.kinds[kind] = (stats.kinds[kind] || 0) + 1;
  }
  return stats;
}

// ---------- side lanes (BD TOPO roads around the ridden road) ----------
export function addLanes(scene, ign, terrain, road) {
  const toXZ = terrain.toXZ, idx = new SegIndex(30), TILE = 600, tiles = new Map(), stats = { lanes: 0, km: 0, tris: 0 };
  const COL = { r: new THREE.Color(0x8f8b86), g: new THREE.Color(0xc9b78f), c: new THREE.Color(0xb59a6a) }, EDGE = new THREE.Color(0x9fd06a);
  for (const ln of ign.lanes || []) {
    const raw = ln.pts.map(([lon, lat]) => toXZ(lon, lat));
    const P = [];
    for (let i = 0; i < raw.length - 1; i++) { const a = raw[i], b = raw[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 7)); for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    P.push(raw[raw.length - 1]);
    const hw = Math.max(1.1, ln.w / 2);
    // split where the lane runs on the ridden road (it is the same road in the data)
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const k = `${Math.floor(run[0][0] / TILE)},${Math.floor(run[0][1] / TILE)}`;
        let T = tiles.get(k); if (!T) tiles.set(k, T = { p: [], c: [], idx: [] });
        const base = T.p.length / 3;
        for (let i = 0; i < run.length; i++) {
          const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)];
          let tx = b[0] - a[0], tz = b[1] - a[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
          const [x, z] = run[i];
          const col = COL[ln.k] || COL.r;
          for (const [o, c] of [[-hw - 0.5, EDGE], [-hw, col], [hw, col], [hw + 0.5, EDGE]]) {
            const px = x - tz * o, pz = z + tx * o;
            let y = terrain.heightAt(px, pz) + 0.09;
            const wl = terrain.water && terrain.water.levelAt(px, pz);
            if (wl != null && terrain.water.wetDist(px, pz) < 2) y = Math.max(y, wl + 0.7); // small lane bridge / ford deck
            T.p.push(px, y, pz); T.c.push(c.r, c.g, c.b);
          }
          if (i < run.length - 1) for (let c = 0; c < 3; c++) { const q = base + i * 4 + c; T.idx.push(q, q + 1, q + 4, q + 1, q + 5, q + 4); }
          if (i < run.length - 1) idx.add(x, z, run[i + 1][0], run[i + 1][1], hw);
        }
        stats.lanes++; stats.tris += (run.length - 1) * 6; stats.km += (run.length - 1) * 7 / 1000;
      }
      run = [];
    };
    for (const p of P) {
      const d = terrain.distTo(p[0], p[1]);
      if (d < 2.6 + hw) { flush(); continue; }
      run.push(p);
    }
    flush();
  }
  const mat = toonMat({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
  const chunks = [];
  for (const T of tiles.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(T.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(T.c, 3));
    g.setIndex(T.idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = 'lanes'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 1; scene.add(m);
    chunks.push({ m, c: g.boundingSphere.center, r: g.boundingSphere.radius });
  }
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { for (const ch of chunks) ch.m.visible = Math.hypot(ch.c.x - cam.position.x, ch.c.z - cam.position.z) - ch.r < 1200; });
  stats.km = +stats.km.toFixed(1); stats.meshes = chunks.length;
  const hit = (x, z, m = 0) => { let h = false; idx.near(x, z, 8 + m, (s, d) => { if (d < s.data + 0.6 + m) h = true; }); return h; };
  return { stats, hit, idx };
}

// ---------- landmarks: churches, châteaux, towers (IGN footprints) ----------
// triangles with automatic outward winding (relative to a reference centre)
function tris(b, pts, idx, color, ctr) {
  const c = lin(color);
  for (let i = 0; i < idx.length; i += 3) {
    let A = pts[idx[i]], Bv = pts[idx[i + 1]], Cv = pts[idx[i + 2]];
    const e1 = [Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], e2 = [Cv[0] - A[0], Cv[1] - A[1], Cv[2] - A[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const m = [(A[0] + Bv[0] + Cv[0]) / 3 - ctr[0], (A[1] + Bv[1] + Cv[1]) / 3 - ctr[1], (A[2] + Bv[2] + Cv[2]) / 3 - ctr[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) { [Bv, Cv] = [Cv, Bv]; n = n.map((v) => -v); }
    const L = Math.hypot(...n) || 1; n = n.map((v) => v / L);
    for (const P of [A, Bv, Cv]) { b.p.push(P[0], P[1], P[2]); b.n.push(...n); b.c.push(c.r, c.g, c.b); const d = [P[0] - ctr[0], P[1] - ctr[1], P[2] - ctr[2]], l = Math.hypot(...d) || 1; b.d.push(d[0] / l, d[1] / l, d[2] / l); }
  }
}
// hip roof over a w×d rectangle (ridge along the longer side)
function hipRoof(b, w, d, h, x, y, z, color) {
  const sw = w >= d, hw = w / 2, hd = d / 2, r = Math.max(0.05, (sw ? w - d : d - w) / 2);
  const P = [[x - hw, y, z - hd], [x + hw, y, z - hd], [x + hw, y, z + hd], [x - hw, y, z + hd],
    sw ? [x - r, y + h, z] : [x, y + h, z - r], sw ? [x + r, y + h, z] : [x, y + h, z + r]];
  const idx = sw ? [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 3, 0, 4, 1, 2, 5] : [1, 2, 5, 1, 5, 4, 3, 0, 4, 3, 4, 5, 0, 1, 4, 2, 3, 5];
  tris(b, P, idx, color, [x, y + h * 0.3, z]);
}
// pyramid / cone spire (seg 4 = square, 8 = octagonal)
function spire(b, r, h, seg, x, y, z, color, rot = 0) {
  const P = [[x, y + h, z]]; for (let i = 0; i < seg; i++) { const a = rot + (i / seg) * Math.PI * 2; P.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]); }
  const idx = []; for (let i = 0; i < seg; i++) idx.push(0, 1 + i, 1 + ((i + 1) % seg));
  tris(b, P, idx, color, [x, y + h * 0.25, z]);
}
function archWindow(b, w, h, x, y, z, axis, dir, glass = 0x5f7f9a, frame = 0xf3ecdc) {
  quad(b, w + 0.3, h + 0.3, x, y, axis === 'z' ? z + dir * 0.04 : z, frame, axis, dir);
  if (axis === 'x') { x += dir * 0.0; }
  quad(b, w, h, axis === 'x' ? x + dir * 0.06 : x, y, axis === 'z' ? z + dir * 0.06 : z, glass, axis, dir);
}

const LCOL = {
  stone: 0xe9dfc8, stoneWarm: 0xe3d3b3, grison: 0x9c5c3b, slate: 0x55647a, slateDark: 0x4a576b, tile: 0xa9573e,
  door: 0x6a4330, glass: 0x5d7d9c, clock: 0xfaf6ea, gold: 0xe0b440, white: 0xf7f2e6,
};

// church: local X = nave axis (+X = east, the choir), Z across
function makeChurch(L, W, hWall, o) {
  const b = new B(), det = new B();
  const towerS = clamp(W * 0.62, 5, 7.6), tx = clamp(o.towerX, -L / 2 + towerS / 2, L / 2 - towerS / 2);
  const naveW = Math.min(W, Math.max(7, W * (o.aisles ? 1 : 0.8))), wall = o.wall, roofH = naveW * 0.62;
  const apseR = o.apse ? Math.min(naveW * 0.42, 4.5) : 0;
  const x0 = -L / 2, x1 = L / 2 - apseR;
  // nave + choir (choir slightly narrower and lower)
  const choirL = Math.min(L * 0.3, 11), naveL = x1 - x0 - choirL;
  b.box(naveL, hWall, naveW, x0 + naveL / 2, hWall / 2, 0, wall);
  b.gable(naveL + 0.6, roofH, naveW + 1.2, x0 + naveL / 2, hWall - 0.05, 0, o.roof);
  const cw = naveW * 0.82, ch = hWall * 0.88;
  b.box(choirL, ch, cw, x1 - choirL / 2, ch / 2, 0, wall);
  b.gable(choirL + 0.4, cw * 0.62, cw + 1.0, x1 - choirL / 2, ch - 0.05, 0, o.roof);
  if (apseR) { b.cyl(apseR, apseR, ch, 10, x1, ch / 2, 0, wall); spire(b, apseR + 0.5, apseR * 0.9, 10, x1, ch - 0.05, 0, o.roof); }
  if (o.bichrome) for (let y = 1.2; y < hWall - 0.4; y += 1.3) for (const sz of [1, -1]) quad(det, naveL - 0.4, 0.5, x0 + naveL / 2, y, sz * (naveW / 2 + 0.03), LCOL.stone, 'z', sz);
  // buttresses + tall round-arched windows
  for (let x = x0 + 2.2; x < x1 - 1; x += 4.2) for (const sz of [1, -1]) {
    b.box(0.9, hWall * 0.75, 0.8, x, hWall * 0.375, sz * ((x < x1 - choirL ? naveW : cw) / 2 + 0.4), o.trim);
    if (x + 2.1 < x1 - 0.5 && Math.abs(x + 2.1 - tx) > towerS / 2 + 0.8) archWindow(det, 1.0, 2.6, x + 2.1, hWall * 0.55, sz * ((x + 2.1 < x1 - choirL ? naveW : cw) / 2), 'z', sz);
  }
  // west portal
  quad(det, 2.4, 3.6, x0 - 0.04, 1.8, 0, LCOL.stone, 'x', -1); quad(det, 1.7, 3.0, x0 - 0.07, 1.5, 0, LCOL.door, 'x', -1);
  // tower: square shaft, belfry openings, clock, spire
  const th = o.towerH, tyb = 0;
  b.box(towerS, th, towerS, tx, th / 2 + tyb, 0, o.towerWall || wall);
  b.box(towerS + 0.35, 0.4, towerS + 0.35, tx, th - 0.2, 0, o.trim);
  if (o.buttressTower) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.9, th * 0.45, 0.9, tx + sx * (towerS / 2 + 0.1), th * 0.225, sz * (towerS / 2 + 0.1), o.trim);
  for (const [ax, dir] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
    const off = towerS / 2;
    const px = ax === 'x' ? tx + dir * off : tx, pz = ax === 'z' ? dir * off : 0;
    for (const s of [-0.22, 0.22]) {
      const ox = ax === 'z' ? s * towerS : 0, oz = ax === 'x' ? -s * towerS * dir : 0;
      quad(det, 0.65, 1.7, px + ox + (ax === 'x' ? dir * 0.03 : 0), th - 1.6, pz + oz + (ax === 'z' ? dir * 0.03 : 0), 0x3b3f48, ax, dir);
    }
    // clock on the faces looking along the nave axis
    if (o.clock) { const cx = ax === 'x' ? px + dir * 0.05 : px, cz = ax === 'z' ? pz + dir * 0.05 : pz; quad(det, 1.3, 1.3, cx, th - 3.9, cz, LCOL.clock, ax, dir); quad(det, 0.1, 0.55, ax === 'x' ? cx + dir * 0.01 : cx, th - 3.75, ax === 'z' ? cz + dir * 0.01 : cz, 0x30343c, ax, dir); }
  }
  const sp = o.spireH;
  if (o.spire === 'oct') {
    spire(b, towerS * 0.62, sp, 8, tx, th, 0, o.roof, Math.PI / 8);
    // a small dormer (lucarne) on each main face of the spire
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = towerS * 0.38; b.box(0.9, 1.1, 0.9, tx + dx * r, th + sp * 0.2, dz * r, LCOL.white); b.gable(1.1, 0.6, 1.1, tx + dx * r, th + sp * 0.2 + 0.55, dz * r, o.roof); }
  } else if (o.spire === 'corneville') {
    // a squat pyramid flaring into a tall octagonal needle
    spire(b, towerS * 0.72, sp * 0.22, 4, tx, th, 0, o.roof, Math.PI / 4);
    b.cyl(towerS * 0.22, towerS * 0.3, sp * 0.1, 8, tx, th + sp * 0.2, 0, o.roof);
    spire(b, towerS * 0.24, sp * 0.75, 8, tx, th + sp * 0.25, 0, o.roof, Math.PI / 8);
  } else spire(b, towerS * 0.72, sp, 4, tx, th, 0, o.roof, Math.PI / 4);
  // cross + weathercock
  const top = th + sp;
  b.box(0.12, 1.6, 0.12, tx, top + 0.8, 0, LCOL.gold); b.box(0.12, 0.12, 0.8, tx, top + 1.1, 0, LCOL.gold); b.box(0.5, 0.35, 0.06, tx, top + 1.75, 0, LCOL.gold);
  if (o.turret) { const sx = tx - towerS / 2 - 0.6, sz = towerS / 2 + 0.6; b.cyl(1.1, 1.1, th * 0.7, 8, sx, th * 0.35, sz, o.trim); spire(b, 1.4, 2.2, 8, sx, th * 0.7, sz, o.roof); }
  if (o.annex) { b.box(4.5, hWall * 0.55, 4.5, x1 - choirL * 0.5, hWall * 0.275, -(cw / 2 + 2.2), wall); hipRoof(b, 5.1, 5.1, 2.2, x1 - choirL * 0.5, hWall * 0.55, -(cw / 2 + 2.2), o.roof); }
  return { b, det, height: top + 2 };
}

// greedy rectangle decomposition of a footprint (local frame) for châteaux
function rectCover(poly, cell = 1.5, minW = 6, maxN = 8) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), G = new Uint8Array(nx * nz);
  const inside = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  let total = 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (inside(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)) { G[j * nx + i] = 1; total++; }
  const out = []; let covered = 0; const mw = Math.round(minW / cell);
  while (out.length < maxN && covered < total * 0.92) {
    let best = null;
    // largest rectangle of 1s (histogram method)
    const hgt = new Int32Array(nx);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) hgt[i] = G[j * nx + i] === 1 ? hgt[i] + 1 : 0;
      for (let i = 0; i < nx; i++) { let h = hgt[i]; if (!h) continue; for (let k = i; k < nx && hgt[k]; k++) { h = Math.min(h, hgt[k]); const w = k - i + 1; if (Math.min(w, h) < mw) continue; const a = w * h; if (!best || a > best.a) best = { a, i0: i, i1: k, j0: j - h + 1, j1: j }; } }
    }
    if (!best) break;
    for (let j = best.j0; j <= best.j1; j++) for (let i = best.i0; i <= best.i1; i++) { if (G[j * nx + i] === 1) covered++; G[j * nx + i] = 2; }
    out.push({ x: x0 + (best.i0 + best.i1 + 1) / 2 * cell, z: z0 + (best.j0 + best.j1 + 1) / 2 * cell, w: (best.i1 - best.i0 + 1) * cell, d: (best.j1 - best.j0 + 1) * cell });
  }
  return out;
}
// rotated-rectangle cover: at each step try frames aligned with the long polygon edges and keep
// the largest rectangle of still-uncovered footprint (handles bent wings like Broglie's)
function rectCoverRot(poly, minW = 6, maxN = 10) {
  const inside = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const cell = 1, gx = Math.ceil(x1 - x0) + 1, gz = Math.ceil(z1 - z0) + 1, cov = new Uint8Array(gx * gz);
  let total = 0; for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) if (inside(x0 + i + 0.5, z0 + j + 0.5)) { cov[j * gx + i] = 1; total++; }
  const angles = [];
  for (let i = 0; i < poly.length; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], L = Math.hypot(bx - ax, bz - az); if (L < 8) continue; const a = ((Math.atan2(bz - az, bx - ax) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2); if (!angles.some((q) => Math.abs(q - a) < 0.06)) angles.push(a); }
  if (!angles.length) angles.push(0);
  const out = []; let covered = 0; const mw = Math.round(minW / cell);
  const R = Math.hypot(x1 - x0, z1 - z0) / 2 + 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.ceil(2 * R / cell);
  while (out.length < maxN && covered < total * 0.9) {
    let best = null;
    for (const a of angles) {
      const ca = Math.cos(a), sa = Math.sin(a), G = new Uint8Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = -R + (i + 0.5) * cell, v = -R + (j + 0.5) * cell, x = cx + u * ca - v * sa, z = cz + u * sa + v * ca; const gi = Math.floor(x - x0), gj = Math.floor(z - z0); if (gi >= 0 && gj >= 0 && gi < gx && gj < gz && cov[gj * gx + gi] === 1) G[j * n + i] = 1; }
      const hgt = new Int32Array(n);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) hgt[i] = G[j * n + i] ? hgt[i] + 1 : 0;
        for (let i = 0; i < n; i++) { let h = hgt[i]; if (h < mw) continue; for (let k = i; k < n && hgt[k] >= mw; k++) { h = Math.min(h, hgt[k]); const w = k - i + 1; if (w < mw) continue; const ar = w * h; if (!best || ar > best.ar) best = { ar, a, i0: i, i1: k, j0: j - h + 1, j1: j }; } }
      }
    }
    if (!best) break;
    const ca = Math.cos(best.a), sa = Math.sin(best.a);
    const uc = -R + (best.i0 + best.i1 + 1) / 2 * cell, vc = -R + (best.j0 + best.j1 + 1) / 2 * cell;
    const r = { x: cx + uc * ca - vc * sa, z: cz + uc * sa + vc * ca, w: (best.i1 - best.i0 + 1) * cell, d: (best.j1 - best.j0 + 1) * cell, a: best.a };
    // mark covered (slightly dilated so neighbours do not re-cover the seam)
    for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
      if (cov[j * gx + i] !== 1) continue;
      const dx = x0 + i + 0.5 - r.x, dz = z0 + j + 0.5 - r.z, u = dx * ca + dz * sa, v = -dx * sa + dz * ca;
      if (Math.abs(u) <= r.w / 2 + 0.5 && Math.abs(v) <= r.d / 2 + 0.5) { cov[j * gx + i] = 2; covered++; }
    }
    out.push(r);
  }
  return out;
}
// merge a wing built in its own frame into the parent (rotation about Y, like Baker.add)
function mergeInto(dst, src, x, z, rot, dy = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < src.p.length; i += 3) {
    const lx = src.p[i], ly = src.p[i + 1], lz = src.p[i + 2];
    dst.p.push(x + lx * c + lz * s, ly + dy, z - lx * s + lz * c);
    dst.n.push(src.n[i] * c + src.n[i + 2] * s, src.n[i + 1], -src.n[i] * s + src.n[i + 2] * c);
    dst.d.push(src.d[i] * c + src.d[i + 2] * s, src.d[i + 1], -src.d[i] * s + src.d[i + 2] * c);
    dst.c.push(src.c[i], src.c[i + 1], src.c[i + 2]);
  }
}
function makeChateau(rects, hWall, o) {
  const b = new B(), det = new B();
  for (const [k, r0] of rects.entries()) {
    const wb = new B(), wd = new B();
    const h0 = k === 0 ? hWall : hWall * (r0.w * r0.d > 260 ? 0.95 : 0.72);
    // each wing stands on its own ground (the park slopes down to the Charentonne)
    const yb = r0.yb || 0, h = h0 + yb, r = { x: 0, z: 0, w: r0.w, d: r0.d };
    if (r0.yb != null) wb.box(r.w + 0.6, r0.yb - r0.yl + 0.8, r.d + 0.6, 0, (r0.yb + r0.yl) / 2 - 0.4, 0, 0xcfc2a5);
    wb.box(r.w, h0, r.d, 0, yb + h0 / 2, 0, o.wall);
    wb.box(r.w + 0.3, 0.35, r.d + 0.3, 0, h - 0.15, 0, o.trim);
    const rh = Math.min(r.w, r.d) * 0.48;
    hipRoof(wb, r.w + 0.7, r.d + 0.7, rh, 0, h + 0.15, 0, o.roof);
    // tall windows on the long faces, dormers on the roof
    const along = r.w >= r.d, Ls = along ? r.w : r.d, Ds = along ? r.d : r.w, n = Math.max(1, Math.floor(Ls / 3.3));
    for (const sd of [1, -1]) for (let i = 0; i < n; i++) {
      const u = -Ls / 2 + (i + 0.5) * Ls / n;
      for (let s = 0; s < (h0 > 8 ? 2 : 1); s++) {
        const y = yb + (s === 0 ? 2.0 : Math.min(h0 - 1.6, 5.6));
        if (along) { quad(wd, 1.35, 2.3, u, y, sd * (Ds / 2 + 0.04), LCOL.white, 'z', sd); quad(wd, 1.0, 1.95, u, y, sd * (Ds / 2 + 0.07), LCOL.glass, 'z', sd); }
        else { quad(wd, 1.35, 2.3, sd * (Ds / 2 + 0.04), y, u, LCOL.white, 'x', sd); quad(wd, 1.0, 1.95, sd * (Ds / 2 + 0.07), y, u, LCOL.glass, 'x', sd); }
      }
      if (i % 2 === 0 && Ls > 10 && Math.abs(u) < Ls / 2 - rh) {
        const dx = along ? u : sd * (Ds / 2 - rh * 0.55), dz = along ? sd * (Ds / 2 - rh * 0.55) : u;
        wb.box(1.2, 1.3, 1.2, dx, h + 0.15 + rh * 0.3 + 0.4, dz, LCOL.white); spire(wb, 1.0, 0.9, 4, dx, h + 0.15 + rh * 0.3 + 1.05, dz, o.roof, Math.PI / 4);
      }
    }
    for (const s of [-0.3, 0.3]) { const cx = along ? s * r.w : 0, cz = along ? 0 : s * r.d; wb.box(1.0, rh + 2.2, 1.6, cx, h + rh * 0.5 + 1.0, cz, o.trim); }
    // rect angle a is measured in the landmark's local (x, z) plane: rotation about Y is -a
    mergeInto(b, wb, r0.x, r0.z, -(r0.a || 0)); mergeInto(det, wd, r0.x, r0.z, -(r0.a || 0));
  }
  return { b, det };
}

export function addIGNLandmarks(world, ign, terrain) {
  const { bake, addHouse } = world, toXZ = terrain.toXZ, out = [], cemeteries = [];
  const seen = [];
  for (const l of ign.landmarks || []) {
    if (l.dRoute > 1300) continue;
    const [cx, cz] = toXZ(l.c[0], l.c[1]);
    if (seen.some((s) => Math.hypot(s[0] - cx, s[1] - cz) < 25)) continue; // duplicated polygons
    seen.push([cx, cz]);
    let a = (l.a * Math.PI) / 180;
    if (l.k === 'C' && Math.cos(a) < 0) a += Math.PI; // +X = east (choir)
    const ex = [Math.cos(a), -Math.sin(a)], ez = [Math.sin(a), Math.cos(a)];
    const toLocal = (x, z) => [(x - cx) * ex[0] + (z - cz) * ex[1], (x - cx) * ez[0] + (z - cz) * ez[1]];
    const poly = l.poly.map(([lo, la]) => toLocal(...toXZ(lo, la)));
    let gMin = Infinity, gMax = -Infinity;
    for (const [lx, lz] of poly) { const g = terrain.heightAt(cx + ex[0] * lx + ez[0] * lz, cz + ex[1] * lx + ez[1] * lz); gMin = Math.min(gMin, g); gMax = Math.max(gMax, g); }
    gMin = Math.min(gMin, terrain.heightAt(cx, cz));
    let base = gMin + Math.min(0.6, gMax - gMin) - 0.1;
    // churches should sit with the square, not in a DEM hollow below the street
    if (l.k === 'C' && terrain.roadQ) { const rq = terrain.roadQ.q(cx, cz, 80); if (rq && rq.d < 80 && base < rq.y - 0.5) base = rq.y - 0.5; }
    let parts, info = { name: l.name || (l.k === 'K' ? `Château (${l.near})` : `Tour (${l.near})`), k: l.k, x: Math.round(cx), z: Math.round(cz), dRoute: l.dRoute };
    if (l.k === 'C') {
      const name = l.name || '', vil = l.near || '';
      let towerX = -l.L / 2 + 3;
      if (l.bell) { const [bx, bz] = toXZ(l.bell[0], l.bell[1]); towerX = toLocal(bx, bz)[0]; }
      const o = { wall: LCOL.stone, trim: LCOL.stoneWarm, roof: LCOL.slate, towerX, towerH: 15, spireH: 12, spire: 'square', apse: false, clock: true };
      if (vil === 'Broglie') {
        // The IGN "bell" point sits on the chevet (~6 m east of the centroid). From the road
        // and the town square you look at the west gable, so a tower there is hidden behind
        // the 43 m nave and the houses of the block. The west end faces the square: put the
        // tower there, slightly taller, so the bell tower reads from the street through Broglie.
        Object.assign(o, { wall: LCOL.grison, towerWall: LCOL.grison, trim: LCOL.stone, bichrome: true, aisles: true, apse: true, towerX: -l.L / 2 + 3.2, towerH: 24, spireH: 12, spire: 'square' });
      }
      else if (/Quentin/.test(name)) Object.assign(o, { aisles: true, towerX: -l.L / 2 + 3.2, towerH: 13, spireH: 14, spire: 'oct' });
      else if (vil === 'Grand-Camp') Object.assign(o, { towerX: -l.L / 2 + 3, towerH: 14, spireH: 15, spire: 'corneville', buttressTower: true, turret: true, annex: true });
      parts = makeChurch(l.L, Math.max(l.W, 8), clamp(l.h || 8, 7, 10.5), o);
      info.tower = Math.round(o.towerH + o.spireH);
      // churchyard: low stone wall + graves around the church if IGN has a cemetery next to it
      for (const cm of ign.cemeteries || []) {
        const P = cm.map(([lo, la]) => toXZ(lo, la));
        const mx = P.reduce((s, p) => s + p[0], 0) / P.length, mz = P.reduce((s, p) => s + p[1], 0) / P.length;
        if (Math.hypot(mx - cx, mz - cz) < 90) cemeteries.push({ P, church: [cx, cz, Math.hypot(l.L, l.W) / 2 + 2] });
      }
    } else if (l.k === 'K') {
      const rects = rectCoverRot(poly, 6, l.L > 60 ? 10 : 4);
      const big = /Broglie/.test(info.name);
      for (const r of rects) {
        let lo = Infinity, hi = -Infinity;
        const ra = r.a || 0, rc = Math.cos(ra), rs = Math.sin(ra);
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const lx = r.x + (u * r.w / 2) * rc - (v * r.d / 2) * rs, lz = r.z + (u * r.w / 2) * rs + (v * r.d / 2) * rc, g = terrain.heightAt(cx + ex[0] * lx + ez[0] * lz, cz + ex[1] * lx + ez[1] * lz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
        r.yl = lo - base; r.yb = lo + Math.min(0.8, hi - lo) - 0.1 - base;
      }
      parts = makeChateau(rects, big ? 11 : clamp(l.h || 9, 8, 11), { wall: big ? 0xf1e7d0 : LCOL.stone, trim: big ? 0xe2d2b0 : LCOL.stoneWarm, roof: LCOL.slateDark });
      info.wings = rects.length;
    } else {
      const r = clamp(Math.min(l.L, l.W) / 2, 3, 6), h = clamp(l.h || 12, 10, 16);
      const b = new B(); b.cyl(r, r * 1.05, h, 12, 0, h / 2, 0, LCOL.stone); spire(b, r + 0.6, r * 1.6, 12, 0, h, 0, LCOL.slateDark);
      const det = new B(); for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2 + 0.4; quad(det, 0.6, 1.0, Math.cos(an) * (r + 0.05), h * 0.6, Math.sin(an) * (r + 0.05), 0x3b3f48, 'z', 1); }
      parts = { b, det };
    }
    // the footprint must stay clear of the ridden road
    let minD = Infinity; for (const [lx, lz] of poly) minD = Math.min(minD, terrain.distTo(cx + ex[0] * lx + ez[0] * lz, cz + ex[1] * lx + ez[1] * lz));
    if (minD < 5.5) { info.skipped = 'road'; out.push(info); continue; }
    const plinth = new B(); if (l.k !== 'K' && base - gMin > 0.05) plinth.box(l.L + 0.4, base - gMin + 0.6, l.W + 0.4, 0, (gMin - base) / 2 + 0.2, 0, 0xb9ad98);
    bake.add(parts.b, cx, base, cz, a, 'big'); if (plinth.p.length) bake.add(plinth, cx, base, cz, a, 'big');
    bake.add(parts.det, cx, base, cz, a, 'big');
    addHouse({ x: cx, z: cz, r: Math.hypot(l.L, l.W) / 2 + 2, type: l.k === 'C' ? 'church' : 'chateau', y: base, rot: a, w: l.L, d: l.W, h: 12 });
    // keep the west parvis (the opening from the west facade toward the square) clear of hedges and trees
    if (l.k === 'C') {
      for (let t = 3; t <= 22; t += 4.5) {
        const x = cx - ex[0] * (l.L / 2 + t), z = cz - ex[1] * (l.L / 2 + t);
        if (terrain.distTo(x, z) < 3.6) break;
        addHouse({ x, z, r: 7, type: 'reserved', parvis: true });
      }
    }
    out.push(info);
  }
  // churchyards: low walls along the IGN polygon, rows of grave stones and crosses
  let graves = 0;
  const stone = new B(); stone.box(0.6, 0.8, 0.18, 0, 0.4, 0, 0xc9c4b8); stone.box(0.7, 0.1, 1.6, 0, 0.05, 0.9, 0xb8b2a6);
  const cross = new B(); cross.box(0.12, 1.2, 0.12, 0, 0.6, 0, 0x8d949c); cross.box(0.6, 0.12, 0.12, 0, 0.85, 0, 0x8d949c); cross.box(0.7, 0.1, 1.6, 0, 0.05, 0.9, 0xb8b2a6);
  const wall = new B(); wall.box(1, 1.0, 0.45, 0, 0.5, 0, 0xd8ccb0); wall.box(1, 0.12, 0.55, 0, 1.04, 0, 0xc4b59a);
  for (const cm of cemeteries) {
    const P = cm.P;
    for (let i = 0; i < P.length; i++) {
      const A = P[i], Bp = P[(i + 1) % P.length], L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), rot = Math.atan2(-(Bp[1] - A[1]), Bp[0] - A[0]);
      for (let s = 0.5; s < L; s += 1) { const x = A[0] + (Bp[0] - A[0]) * s / L, z = A[1] + (Bp[1] - A[1]) * s / L; if (terrain.distTo(x, z) < 4.5) continue; bake.add(wall, x, terrain.heightAt(x, z) - 0.1, z, rot, 'small'); }
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const inPoly = (x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const [chx, chz, chr] = cm.church;
    for (let x = x0 + 2; x < x1 - 1; x += 2.2) for (let z = z0 + 2; z < z1 - 1; z += 3.2) {
      if (!inPoly(x, z) || Math.hypot(x - chx, z - chz) < chr || terrain.distTo(x, z) < 6 || rand() < 0.3) continue;
      bake.add(rand() < 0.35 ? cross : stone, x + (rand() - 0.5) * 0.4, terrain.heightAt(x, z) - 0.05, z, (rand() - 0.5) * 0.1, 'small'); graves++;
    }
  }
  return { landmarks: out, cemeteries: cemeteries.length, graves };
}

// ---------- parked cars (instanced, two toon models; white parts take the instance colour) ----------
function carModel(type) {
  const b = new B(), W = 0xffffff, glass = 0x33475e, tyre = 0x23262b, hub = 0xd8dde2, light = 0xfff3c4, red = 0xd8342c, bump = 0x5a6068;
  if (type === 0) { // rounded little hatchback
    b.box(3.7, 0.72, 1.7, 0, 0.62, 0, W); b.box(2.1, 0.62, 1.52, -0.35, 1.28, 0, W);
    b.box(2.0, 0.5, 1.54, -0.35, 1.28, 0, glass); b.box(0.06, 0.52, 1.4, 0.7, 1.26, 0, glass, 0, 0, -0.5);
    b.box(0.12, 0.18, 1.74, 1.86, 0.4, 0, bump); b.box(0.12, 0.18, 1.74, -1.86, 0.4, 0, bump);
  } else { // estate / little van
    b.box(4.2, 0.78, 1.78, 0, 0.66, 0, W); b.box(2.9, 0.72, 1.66, -0.55, 1.38, 0, W);
    b.box(2.8, 0.52, 1.68, -0.55, 1.4, 0, glass);
    b.box(0.12, 0.2, 1.82, 2.1, 0.42, 0, bump); b.box(0.12, 0.2, 1.82, -2.1, 0.42, 0, bump);
  }
  const L = type === 0 ? 3.7 : 4.2, hw = type === 0 ? 0.85 : 0.89;
  for (const sz of [1, -1]) { quad(b, 0.25, 0.16, L / 2 + 0.01, 0.78, sz * (hw - 0.25), light, 'x', 1); quad(b, 0.22, 0.16, -L / 2 - 0.01, 0.8, sz * (hw - 0.22), red, 'x', -1); }
  for (const sx of [L * 0.31, -L * 0.31]) for (const sz of [1, -1]) { b.cyl(0.34, 0.34, 0.24, 10, sx, 0.34, sz * (hw - 0.06), tyre, Math.PI / 2); quad(b, 0.3, 0.3, sx, 0.34, sz * (hw + 0.07), hub, 'z', sz); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(b.d, 3));
  return g;
}
const CAR_COLS = [0xd8342c, 0x2f6fc0, 0xf3efe6, 0xf2c14e, 0x3f8a5a, 0x7fb8e6, 0x9aa3ad, 0xe57a3a, 0x2b2f36, 0xb5d3a0, 0xc94f7c, 0x6f4a8e];

export function addParkedCars(scene, ctx) {
  const { along, length, villageRanges, terrain, free, addHouse, houses, lanes } = ctx, list = [];
  const ok = (x, z, minRoad = 3.2) => terrain.distTo(x, z) > minRoad && free(x, z, 2.3) && !(terrain.wet && terrain.wet(x, z, 2.5)) && !(lanes && lanes.hit(x, z, 2.4)) && terrain.slopeAt(x, z) < 0.22;
  const put = (x, z, rot) => { list.push({ x, z, rot, t: rand() < 0.62 ? 0 : 1, c: pick(CAR_COLS) }); addHouse({ x, z, r: 2.4, type: 'car' }); };
  // 1. along the verge in the villages (parallel to the road, ~3.7 m from its centre)
  for (const [d0, d1] of villageRanges) {
    for (let d = Math.max(20, d0); d < Math.min(length - 20, d1); d += 18 + rand() * 30) {
      if (rand() > 0.45) continue;
      const sd = rand() < 0.5 ? 1 : -1, p = along(d), off = 3.75;
      const x = p.x + p.nx * sd * off, z = p.z + p.nz * sd * off;
      // whole car body clear of the tarmac (front and back too)
      const fx = x + p.tx * 2.1, fz = z + p.tz * 2.1, bx = x - p.tx * 2.1, bz = z - p.tz * 2.1;
      if (!ok(x, z, 3.4) || terrain.distTo(fx, fz) < 3.2 || terrain.distTo(bx, bz) < 3.2) continue;
      put(x, z, Math.atan2(-p.tz, p.tx) + (rand() < 0.5 ? 0 : Math.PI));
    }
  }
  // 2. in front of / beside real houses close to the road (driveways)
  for (const H of houses) {
    if (!H.ign || (H.kind !== 'H' && H.kind !== 'M') || rand() > 0.3) continue;
    const dr = terrain.distTo(H.x, H.z); if (dr < 7 || dr > 60) continue;
    for (const [lx, lz, rr] of [[H.w / 2 + 2.0, H.d * 0.1, Math.PI / 2], [-H.w / 2 - 2.0, H.d * 0.1, Math.PI / 2], [H.w * 0.2, H.d / 2 + 2.6, 0]]) {
      const x = H.x + lx * Math.cos(H.rot) + lz * Math.sin(H.rot), z = H.z - lx * Math.sin(H.rot) + lz * Math.cos(H.rot);
      if (!ok(x, z, 4.4)) continue;
      put(x, z, H.rot + rr + (rand() - 0.5) * 0.25); break;
    }
  }
  const mat = toonInstanceMat(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  const stats = { cars: list.length, verge: 0, meshes: 0 };
  for (const t of [0, 1]) {
    const items = list.filter((c) => c.t === t); if (!items.length) continue;
    const geo = carModel(t), mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((c, i) => {
      const y = terrain.heightAt(c.x, c.z) - 0.04;
      m4.compose(new THREE.Vector3(c.x, y, c.z), q.setFromEuler(e.set(0, c.rot, 0)), new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.set(c.c));
    });
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere();
    scene.add(mesh); const ol = makeOutline(mesh); scene.add(ol); stats.meshes += 2;
  }
  stats.verge = list.length;
  return stats;
}
