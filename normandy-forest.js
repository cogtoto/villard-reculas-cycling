// "Bois de la Mare": ~300 m of mixed deciduous woodland along the road right after the rider
// leaves La Mare-Girouette and turns right onto Rue du Beuron (Normandy route only).
//
// Built for a small GPU: every tree species, the understory (ferns, hazel, wildflowers, mossy stones),
// the forest-floor skin and the dappled-light patches are single InstancedMesh draws, ~15 draw calls in
// all, distance-switched like the rest of the Normandy vegetation. Trunks stay >= 5.5 m from the
// centre line so the road and the riding line remain clear; crowns only lean in a little.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toonMat, toonInstanceMat, makeOutline, setSmoothOutlineDir } from './normandy-toon.js';

export const FOREST_LEN = 300;      // m of road
export const FOREST_GAP = 10;       // m after the junction with Rue du Beuron
const MASK_R = 30;                  // m around the spine where the world keeps its fences, flowers and hedges out

let seed = 20261212;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- plan: where the forest is, and a "keep your props out" mask for the world builder ----
export function planNormandyForest(track) {
  const hl = track && track.homeLane;
  if (!hl) return null;
  const d0 = hl.dJoin + FOREST_GAP, d1 = d0 + FOREST_LEN;
  const { pts, cum } = track, spine = [];
  for (let d = d0 - 25; d <= d1 + 25; d += 10) {
    let lo = 0, hi = cum.length - 1; const dd = Math.min(Math.max(d, 0), cum[cum.length - 1]);
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= dd) lo = m; else hi = m; }
    const A = pts[lo], B = pts[hi], s = cum[hi] - cum[lo] || 1, t = (dd - cum[lo]) / s;
    spine.push({ x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t });
  }
  return { d0, d1, spine };
}
export function installForestMask(terrain, plan) {
  if (!plan) return;
  const R2 = MASK_R * MASK_R;
  terrain.noProps = (x, z) => { for (const p of plan.spine) { const dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz < R2) return true; } return false; };
}

// ---- geometry helpers (flat vertex colours; white = take the instance colour) ----
function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
const crown = (r, x, y, z, sy = 0.85, sx = 1, hex = 0xffffff) => {
  const g = new THREE.IcosahedronGeometry(r, r > 2.4 ? 1 : 0); g.scale(sx, sy, sx); g.rotateY((x + z) * 1.7); g.translate(x, y, z); return paint(g, hex);
};
const stem = (r0, r1, h, hex, y0 = 0, seg = 6) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg, 1, true); g.translate(0, y0 + h / 2, 0); return paint(g, hex); };
const finish = (parts) => { const g = mergeGeometries(parts); g.computeBoundingSphere(); return setSmoothOutlineDir(g); };

const SPECIES = {
  // broad, heavy, olive-green crown on a thick trunk
  oak: { geo: () => finish([stem(0.3, 0.46, 3.8, 0x6a5040), crown(3.0, 0, 6.1, 0, 0.78), crown(2.3, -2.0, 5.2, 0.8, 0.8), crown(2.2, 2.0, 5.4, -0.8, 0.8), crown(2.0, 0.3, 5.0, 2.1, 0.8), crown(1.9, 0.2, 7.5, -0.1, 0.85)]),
    palette: [0x3f8a3a, 0x4a9640, 0x56a044, 0x4a8c3a], weight: 0.28 },
  // tall, smooth grey trunk, dense domed crown with the odd coppery-lime tint
  beech: { geo: () => finish([stem(0.2, 0.34, 5.4, 0x8b8579), crown(2.6, 0, 7.4, 0, 1.12), crown(2.0, -1.1, 6.2, 0.6, 1.0), crown(1.9, 0.9, 8.6, -0.3, 1.0), crown(1.6, 1.2, 6.3, -0.9, 0.95)]),
    palette: [0x5aa046, 0x66ad4c, 0x4c9440, 0x7fa83e], weight: 0.24 },
  // slim, white, black-banded trunk, light airy crown
  birch: { geo: () => finish([stem(0.1, 0.17, 6.2, 0xe9e5db), ...[1.0, 2.1, 3.3, 4.4].map((y) => stem(0.108 + 0.0009 * (6 - y) * 3, 0.108 + 0.0009 * (6 - y) * 3, 0.16, 0x2a2a28, y, 5)),
      crown(1.5, 0.1, 7.2, 0, 1.3), crown(1.2, 0.6, 5.7, 0.3, 1.2), crown(1.1, -0.6, 8.4, -0.2, 1.1), crown(0.9, -0.8, 6.2, -0.4, 1.1)]),
    palette: [0x9ccf5a, 0xa9d867, 0x8cc650, 0xb4dc70], weight: 0.2 },
  // wide, bright, layered crown
  chestnut: { geo: () => finish([stem(0.3, 0.44, 3.4, 0x735640), crown(3.1, 0, 5.8, 0, 0.74), crown(2.5, -2.3, 5.0, 0.5, 0.78), crown(2.4, 2.2, 5.2, -0.4, 0.78), crown(2.1, 0.2, 7.0, 1.5, 0.8), crown(1.9, 0.5, 7.0, -1.6, 0.8)]),
    palette: [0x62ae42, 0x70ba4a, 0x57a23f, 0x78c04c], weight: 0.16 },
};
// hazel / elder / bramble thicket: low rounded blobs, no trunk
const thicketGeo = () => finish([crown(1.15, 0, 0.9, 0, 0.8), crown(0.95, -0.9, 0.75, 0.4, 0.8), crown(0.9, 0.85, 0.7, -0.35, 0.8), crown(0.7, 0.1, 1.5, 0.1, 0.85)]);
// fern: a rosette of seven arching fronds (3 segments each), darker at the heart, lighter at the tips
function fernGeo() {
  const parts = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + (k % 2) * 0.2, ca = Math.cos(a), sa = Math.sin(a), pos = [], col = [];
    const rows = [[0, 0, 0.0, 0.03], [0.22, 0.2, 0.11, 0.1], [0.46, 0.3, 0.3, 0.12], [0.62, 0.19, 0.5, 0.06]]; // out, up, ..., half-width
    const c0 = new THREE.Color(0x2f6e2c), c1 = new THREE.Color(0x6fae44);
    rows.forEach(([out, up, , w], i) => {
      const c = c0.clone().lerp(c1, i / 3), px = ca * out, pz = sa * out;
      pos.push(px - sa * w, up * 0.55, pz + ca * w, px + sa * w, up * 0.55, pz - ca * w); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    });
    const idx = []; for (let i = 0; i < 3; i++) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(8 * 2), 2)); parts.push(g.toNonIndexed());
  }
  const g = mergeGeometries(parts); g.computeBoundingSphere(); return g;
}
// wildflower tuft: grass blades + a few flower heads (white vertex colour = instance colour) + one tall spike
function flowerTuft() {
  const parts = [];
  for (let k = 0; k < 6; k++) {
    const g = new THREE.ConeGeometry(0.035, 0.34 + (k % 3) * 0.08, 3, 1, true); const a = k * 1.05;
    g.translate(0, (0.34 + (k % 3) * 0.08) / 2, 0); g.rotateZ(Math.sin(a) * 0.35); g.rotateX(Math.cos(a) * 0.35); g.translate(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09);
    parts.push(paint(g, k % 2 ? 0x4d9a3a : 0x66b044));
  }
  for (const [x, y, z, r] of [[0.11, 0.34, 0.05, 0.065], [-0.08, 0.42, 0.09, 0.07], [0.02, 0.38, -0.12, 0.06], [-0.12, 0.3, -0.06, 0.055]]) {
    const g = new THREE.TetrahedronGeometry(r * 1.25, 0); g.translate(x, y, z); parts.push(paint(g, 0xffffff));
  }
  const sp = new THREE.ConeGeometry(0.05, 0.62, 4, 1, true); sp.translate(0.06, 0.4, 0.02); parts.push(paint(sp, 0x6f6fcf));
  const g = mergeGeometries(parts); g.computeBoundingSphere(); return g;
}
function stoneGeo() {
  const parts = [];
  const s = new THREE.IcosahedronGeometry(0.55, 0); s.scale(1.2, 0.62, 0.95); s.translate(0, 0.2, 0); parts.push(paint(s, 0x9a9a8e));
  const m = new THREE.IcosahedronGeometry(0.46, 0); m.scale(1.15, 0.4, 0.85); m.translate(0.03, 0.4, 0); parts.push(paint(m, 0x6e9a3e)); // moss cap
  const s2 = new THREE.IcosahedronGeometry(0.3, 0); s2.scale(1.1, 0.7, 1); s2.translate(0.62, 0.12, 0.2); parts.push(paint(s2, 0x8c8c82));
  const g = mergeGeometries(parts); g.computeBoundingSphere(); return g;
}
function lightTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,244,190,0.95)'); g.addColorStop(0.55, 'rgba(255,240,180,0.45)'); g.addColorStop(1, 'rgba(255,236,170,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function addNormandyForest(scene, track, terrain, plan) {
  if (!plan) return null;
  const { d0, d1 } = plan, { pts, cum, length } = track;
  const along = (d) => {
    d = Math.max(0, Math.min(length, d)); let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const A = pts[lo], B = pts[hi], s = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / s, tx = (B.x - A.x) / s, tz = (B.z - A.z) / s;
    return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, tx, tz, nx: -tz, nz: tx };
  };
  const gy = (x, z) => (terrain.heightTri || terrain.heightAt)(x, z); // exact rendered ground
  const env = (d) => sstep(d0 - 12, d0 + 38, d) * (1 - sstep(d1 - 48, d1 + 12, d));          // woodland density along the road
  const clear = (x, z, pad) => !(terrain.nearHouse && terrain.nearHouse(x, z, pad)) && !(terrain.wet && terrain.wet(x, z, 1.8)) && !(terrain.onLane && terrain.onLane(x, z, 2.2));
  // exact distance to the road centre line (terrain.distTo snaps to samples ~15 m apart, too coarse for verge plants)
  const spineFine = []; for (let d = d0 - 60; d <= d1 + 60; d += 1.5) { const a = along(d); spineFine.push(a.x, a.z); }
  const roadD = (x, z) => {
    let best = 1e9; for (let i = 0; i < spineFine.length; i += 2) { const dx = spineFine[i] - x, dz = spineFine[i + 1] - z, q = dx * dx + dz * dz; if (q < best) best = q; }
    return Math.min(Math.sqrt(best), terrain.distTo(x, z));
  };

  // ---------- trees (dart throwing with a spacing grid; denser near the road, clumped by noise) ----------
  const placed = new Map(), key = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  const spaceOk = (x, z, r) => {
    const cx = Math.floor(x / 4), cz = Math.floor(z / 4);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const o of placed.get(`${cx + i},${cz + j}`) || []) if (Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.7) return false;
    return true;
  };
  const claim = (x, z, r) => { const k = key(x, z); (placed.get(k) || placed.set(k, []).get(k)).push({ x, z, r }); };
  const lists = { oak: [], beech: [], birch: [], chestnut: [] }, hazel = [];
  const names = Object.keys(SPECIES);
  const pickSpecies = (n) => { // a little patchiness: birches like the lighter, outer ground; oaks/chestnuts the clumps
    const w = names.map((k) => SPECIES[k].weight * (k === 'birch' ? 0.6 + 1.2 * n : k === 'oak' ? 1.4 - 0.7 * n : 1));
    let t = rand() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < names.length; i++) { t -= w[i]; if (t <= 0) return names[i]; } return names[0];
  };
  let nTrees = 0;
  for (let tries = 0; tries < 9000 && nTrees < 172; tries++) {
    const d = d0 - 14 + rand() * (d1 - d0 + 28), side = rand() < 0.5 ? -1 : 1, off = 6.1 + Math.pow(rand(), 1.8) * 30;
    const e = env(d); if (e <= 0.02) continue;
    const n = vnoise(d * 0.045 + side * 9.1, off * 0.07);
    const p = e * (0.12 + 1.3 * n) * (off < 12 ? 1 : 0.65);
    if (rand() > p) continue;
    const a = along(d), x = a.x + a.nx * side * off, z = a.z + a.nz * side * off;
    if (roadD(x, z) < 5.9 || !clear(x, z, 4.5) || terrain.slopeAt(x, z) > 0.5) continue;
    const sp = pickSpecies(n), young = e < 0.55 || off > 24, s = (young ? 0.62 : 0.85) + rand() * 0.45;
    const r = (sp === 'birch' ? 1.3 : sp === 'beech' ? 2.1 : 2.6) * s;
    if (!spaceOk(x, z, r)) continue;
    claim(x, z, r);
    lists[sp].push({ x, y: gy(x, z) - 0.12, z, s, sy: 0.9 + rand() * 0.28, r: rand() * 6.283 });
    nTrees++;
  }
  // thickets under and between the trees, and as a soft hedge on the forest edge
  for (let tries = 0; tries < 5000 && hazel.length < 56; tries++) {
    const d = d0 - 10 + rand() * (d1 - d0 + 20), side = rand() < 0.5 ? -1 : 1, off = 4.3 + Math.pow(rand(), 1.5) * 18, e = env(d);
    if (rand() > e * 0.9) continue;
    const a = along(d), x = a.x + a.nx * side * off, z = a.z + a.nz * side * off;
    if (roadD(x, z) < 4.0 || !clear(x, z, 2.5) || !spaceOk(x, z, 0.8)) continue;
    claim(x, z, 0.9); hazel.push({ x, y: gy(x, z) - 0.1, z, s: 0.7 + rand() * 0.7, sy: 1, r: rand() * 6.283 });
  }

  // ---------- understory: fern colonies, wildflower drifts, mossy stones ----------
  const ferns = [], flowers = [], stones = [];
  const cluster = (list, count, spread, offMin, offMax, make, rMin = 0, minD = 3.1) => {
    for (let i = 0; i < count; i++) {
      const d = d0 - 20 + rand() * (d1 - d0 + 40), side = rand() < 0.5 ? -1 : 1, off = offMin + rand() * (offMax - offMin), e = env(d);
      if (rand() > e) continue;
      const a = along(d), cx = a.x + a.nx * side * off, cz = a.z + a.nz * side * off;
      const k = rMin + Math.floor(rand() * 5);
      for (let j = 0; j < k; j++) {
        const x = cx + (rand() - 0.5) * spread * 2, z = cz + (rand() - 0.5) * spread * 2;
        if (roadD(x, z) < minD || !clear(x, z, 0.8)) continue;
        list.push(make(x, z));
      }
    }
  };
  cluster(ferns, 58, 1.8, 3.6, 16, (x, z) => ({ x, y: gy(x, z) - 0.02, z, s: 1.1 + rand() * 1.0, sy: 0.85 + rand() * 0.4, r: rand() * 6.283 }), 4);
  const FLOWER_COLS = [0xfbfaf4, 0xfbfaf4, 0xf2c94c, 0x7a7ae0, 0x6d6bd8, 0xe58ab4, 0xd9578f, 0xb06ac4];
  cluster(flowers, 58, 1.5, 3.2, 8.5, (x, z) => ({ x, y: gy(x, z) - 0.01, z, s: 0.8 + rand() * 0.7, sy: 0.9 + rand() * 0.5, r: rand() * 6.283, col: FLOWER_COLS[Math.floor(rand() * FLOWER_COLS.length)] }), 3, 3.0);
  // a few extra tufts right on the verge, at the edge of the tarmac's shoulder, for the bucolic bit
  for (let d = d0 - 20; d < d1 + 20; d += 3 + rand() * 4) {
    const e = env(d); if (rand() > e * 0.8) continue;
    const side = rand() < 0.5 ? -1 : 1, off = 3.1 + rand() * 1.0, a = along(d), x = a.x + a.nx * side * off, z = a.z + a.nz * side * off;
    if (roadD(x, z) < 3.0 || !clear(x, z, 0.6)) continue;
    flowers.push({ x, y: gy(x, z) - 0.01, z, s: 0.7 + rand() * 0.5, sy: 1, r: rand() * 6.283, col: FLOWER_COLS[Math.floor(rand() * FLOWER_COLS.length)] });
  }
  for (let i = 0; i < 26; i++) {
    const d = d0 + rand() * (d1 - d0), side = rand() < 0.5 ? -1 : 1, off = 4.6 + rand() * 12, a = along(d), x = a.x + a.nx * side * off, z = a.z + a.nz * side * off;
    if (roadD(x, z) < 4.2 || !clear(x, z, 1.2)) continue;
    stones.push({ x, y: gy(x, z) - 0.08, z, s: 0.7 + rand() * 0.9, sy: 0.8 + rand() * 0.5, r: rand() * 6.283 });
  }

  // ---------- instanced meshes ----------
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const meshes = [], outlines = [], under = [];
  const make = (geo, mat, items, palette, { shadow = false, outline = false, bucket = under, tint = 0.02, receive = true } = {}) => {
    if (!items.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      q.setFromAxisAngle(up, it.r); sc.set(it.s, it.s * (it.sy || 1), it.s); v.set(it.x, it.y, it.z); im.setMatrixAt(i, m4.compose(v, q, sc));
      if (palette || it.col != null) { col.set(it.col != null ? it.col : palette[Math.floor(rand() * palette.length)]).offsetHSL((rand() - 0.5) * tint, 0, (rand() - 0.5) * 0.05); im.setColorAt(i, col); }
    });
    im.computeBoundingSphere(); im.castShadow = shadow; im.receiveShadow = receive; im.frustumCulled = true; scene.add(im); bucket.push(im);
    if (outline) { const ol = makeOutline(im); scene.add(ol); outlines.push(ol); }
    return im;
  };
  const leafMat = toonInstanceMat(), plantMat = toonInstanceMat({ side: THREE.DoubleSide });
  for (const k of names) make(SPECIES[k].geo(), leafMat, lists[k], SPECIES[k].palette, { shadow: true, outline: true, bucket: meshes, tint: 0.03 });
  make(thicketGeo(), leafMat, hazel, [0x3f8a3a, 0x4f9a40, 0x5aa646, 0x6f9c3a], { shadow: true, outline: false, bucket: meshes });
  make(fernGeo(), plantMat, ferns, [0xffffff], {}); // fern colours are baked; instance colour only jitters the tone
  make(flowerTuft(), plantMat, flowers, null, {});
  make(stoneGeo(), leafMat, stones, [0xffffff], { shadow: true });

  // ---------- forest floor: a soft mossy skin draped on the ground beside the road (vertex alpha fades it out) ----------
  const COLS = [3.1, 4.4, 6.5, 9.5, 14, 20, 27], ROW = 3, rows = Math.ceil((d1 - d0 + 60) / ROW);
  const fpos = [], fcol = [], fidx = [], mossA = new THREE.Color(0x3c7a2c), mossB = new THREE.Color(0x5a9438), litter = new THREE.Color(0x8a6c3c), dark = new THREE.Color(0x2c6428);
  let fl = 0;
  for (const side of [-1, 1]) {
    const base = fpos.length / 3;
    for (let i = 0; i <= rows; i++) {
      const d = d0 - 30 + i * ROW, a = along(d), eR = sstep(d0 - 30, d0 + 18, d) * (1 - sstep(d1 - 18, d1 + 30, d));
      COLS.forEach((o, j) => {
        const x = a.x + a.nx * side * o, z = a.z + a.nz * side * o;
        const folded = roadD(x, z) < o * 0.8 - 0.3, nearH = terrain.nearHouse && terrain.nearHouse(x, z, 1.5);
        const n = vnoise(x * 0.11, z * 0.11), n2 = vnoise(x * 0.43 + 7, z * 0.43);
        const c = mossA.clone().lerp(mossB, n).lerp(dark, sstep(0.55, 0.9, n2) * 0.7).lerp(litter, sstep(0.62, 0.85, vnoise(x * 0.27, z * 0.27 + 3)) * 0.6);
        const cover = [0.6, 0.9, 1, 1, 0.92, 0.55, 0][j];
        const alpha = folded || nearH ? 0 : cover * eR * (0.85 + 0.4 * n);
        fpos.push(x, gy(x, z) + 0.11, z); fcol.push(c.r, c.g, c.b, Math.min(1, alpha));
        if (alpha > 0.02) fl++;
      });
    }
    const W = COLS.length;
    for (let i = 0; i < rows; i++) for (let j = 0; j < W - 1; j++) {
      const a = base + i * W + j, b = base + (i + 1) * W + j;
      if (side > 0) fidx.push(a, a + 1, b, a + 1, b + 1, b); else fidx.push(a, b, a + 1, a + 1, b, b + 1); // both wound to face up
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(fcol, 4));
  fg.setIndex(fidx); fg.computeVertexNormals(); fg.computeBoundingSphere();
  const floor = new THREE.Mesh(fg, toonMat({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
  floor.receiveShadow = true; floor.renderOrder = 2; floor.frustumCulled = false; scene.add(floor); under.push(floor);

  // ---------- dappled sunlight on the forest floor ----------
  const patches = [];
  for (let i = 0; i < 110 && patches.length < 46; i++) {
    const d = d0 + rand() * (d1 - d0), side = rand() < 0.5 ? -1 : 1, off = 3.7 + rand() * 13, a = along(d), x = a.x + a.nx * side * off, z = a.z + a.nz * side * off;
    if (rand() > env(d) || roadD(x, z) < 3.4 || !clear(x, z, 0.5)) continue;
    patches.push({ x, y: gy(x, z) + 0.15, z, s: 1.3 + rand() * 2.2, sy: 0.55 + rand() * 0.5, r: rand() * 6.283 });
  }
  const lightGeo = new THREE.PlaneGeometry(1, 1); lightGeo.rotateX(-Math.PI / 2);
  const lightMat = new THREE.MeshBasicMaterial({ map: lightTexture(), transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -6 });
  const light = patches.length ? new THREE.InstancedMesh(lightGeo, lightMat, patches.length) : null;
  if (light) {
    patches.forEach((it, i) => { q.setFromAxisAngle(up, it.r); sc.set(it.s * 2.2, 1, it.s * 2.2 * it.sy); v.set(it.x, it.y, it.z); light.setMatrixAt(i, m4.compose(v, q, sc)); });
    light.computeBoundingSphere(); light.renderOrder = 3; light.frustumCulled = false; scene.add(light); under.push(light);
  }

  // ---------- distance switching + gentle light shimmer ----------
  const spine = plan.spine; let clock = 0;
  (window._coastUpdaters = window._coastUpdaters || []).push((camera) => {
    const cp = camera.position; let dm = 1e9;
    for (const p of spine) { const d = Math.hypot(p.x - cp.x, p.z - cp.z); if (d < dm) dm = d; }
    for (const m of meshes) m.visible = dm < 300;   // the world fog is solid by ~245 m
    for (const o of outlines) o.visible = dm < 150;
    for (const m of under) m.visible = dm < (m === floor ? 380 : 260);
    if (light) { clock += 0.016; lightMat.opacity = 0.4 + 0.06 * Math.sin(clock * 0.9); light.visible = dm < 150; }
  });

  // audit: true point-to-polyline distance of everything we planted (trees >= 5.9 m, understory >= 3.0 m from the centre line)
  const segs = []; for (let i = 0; i < pts.length - 1; i++) if (cum[i] > d0 - 80 && cum[i] < d1 + 80) segs.push(pts[i], pts[i + 1]);
  const polyD = (x, z) => { let b = 1e9; for (let i = 0; i < segs.length; i += 2) { const A = segs[i], B = segs[i + 1], vx = B.x - A.x, vz = B.z - A.z, L2 = vx * vx + vz * vz || 1, u = Math.max(0, Math.min(1, ((x - A.x) * vx + (z - A.z) * vz) / L2)); b = Math.min(b, Math.hypot(x - A.x - vx * u, z - A.z - vz * u)); } return b; };
  const minOf = (arr) => arr.reduce((m, it) => Math.min(m, polyD(it.x, it.z)), 1e9);
  const trees = names.flatMap((k) => lists[k]);
  const audit = { minTreeToRoad: +minOf(trees.concat(hazel)).toFixed(2), minUnderToRoad: +Math.min(minOf(ferns), minOf(flowers), minOf(stones)).toFixed(2) };
  const stats = { d0: +d0.toFixed(1), d1: +d1.toFixed(1), trees: nTrees, byKind: Object.fromEntries(names.map((k) => [k, lists[k].length])), thickets: hazel.length, ferns: ferns.length, flowers: flowers.length, stones: stones.length, light: patches.length, floorVerts: fpos.length / 3, drawCalls: meshes.length + outlines.length + under.length, audit };
  let tris = 0; for (const m of [...meshes, ...outlines, ...under]) { const g = m.geometry, per = g.index ? g.index.count / 3 : g.attributes.position.count / 3; tris += per * (m.isInstancedMesh ? m.count : 1); }
  stats.tris = Math.round(tris);
  window._forest = stats; console.log('Forest:', JSON.stringify(stats));
  return stats;
}
