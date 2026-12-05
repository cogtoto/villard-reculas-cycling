// A small bucolic pebble beach on the Charentonne at Saint-Quentin-des-Isles, on the approach side of the
// bridge: upstream, on the bank between the road and the western lane (the grassy clearing along the river on
// the IGN orthophoto), i.e. on the rider's right, in full view as the road drops to the bridge.
// Painted-toon look: a pale pebble apron under the shoreline foam, rounded pebbles, a few outlined rocks,
// reed clumps at both ends and wildflowers on the grassy slope. Two merged meshes (~6k tris), no textures.
import * as THREE from 'three';
import { toonMat, makeOutline } from './normandy-toon.js';
import { ROAD_Y_LIFT, ROAD_WIDTH } from './road-corridor.js';
import { buildRoad } from './decor.js';

let seed = 9137;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const R = (a, b) => a + (b - a) * rnd();

class Acc {
  constructor() { this.p = []; this.n = []; this.c = []; this.d = []; this.tris = 0; }
  // add a (non-indexed, flat-shaded) geometry at world position, yaw, scale, one colour
  add(geo, x, y, z, yaw, sx, sy, sz, col, tilt = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, tilt * 0.6)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m); g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(col);
    for (let i = 0; i < p.count; i++) {
      this.p.push(p.getX(i), p.getY(i), p.getZ(i)); this.n.push(n.getX(i), n.getY(i), n.getZ(i)); this.c.push(c.r, c.g, c.b);
      const dx = p.getX(i) - x, dy = p.getY(i) - y, dz = p.getZ(i) - z, L = Math.hypot(dx, dy, dz) || 1; this.d.push(dx / L, dy / L, dz / L);
    }
    this.tris += p.count / 3;
  }
  tri(a, b, c, col) { // flat ground decal triangle (normal up)
    const k = new THREE.Color(col);
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(0, 1, 0); this.c.push(k.r, k.g, k.b); this.d.push(0, 1, 0); }
    this.tris++;
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(this.d, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; return m;
  }
}

// lon/lat of the Saint-Quentin-des-Isles crossing (route km ~9.45)
const SQDI = [0.579052, 49.049359];


// The GPX briefly turns west into the side lane just before the Saint-Quentin bridge (the open
// entrance to the meadow and the beach on the IGN orthophoto). Cover only the westward spur —
// after the right-hand bend, as on the IGN ortho — with an earth-and-pebble track that sits
// flush on the tarmac and joins it cleanly. Tarmac is kept through the bend and the merge.

// The GPX hooks west into Chemin-side tarmac at the Saint-Quentin fork, so the
// road mesh leaves a grass gap where the IGN ortho shows the main road going
// straight ahead (north–SE) past the calvaire island. Build that missing
// through-road in the same toon tarmac as the rest of the route.
function sqdiFork(track, terrain) {
  if (!track || !track.pts) return null;
  const { pts, cum } = track, n = pts.length;
  const [qx, qz] = terrain.toXZ ? terrain.toXZ(SQDI[0], SQDI[1]) : [Infinity, Infinity];
  let iX = 0, best = 1e9;
  for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i].x - qx, pts[i].z - qz); if (d < best) { best = d; iX = i; } }
  if (best > 80) return null;
  const heading = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / L, (b.z - a.z) / L]; };
  let iRef = iX; while (iRef > 1 && cum[iX] - cum[iRef] < 140) iRef--;
  const [rtx, rtz] = heading(iRef);
  const aligned = (i) => { const [tx, tz] = heading(i); return tx * rtx + tz * rtz > 0.85; };
  // require a short run of aligned points so the one-sample blip at the hairpin tip is ignored
  const stable = (i) => aligned(i) && aligned(Math.min(n - 1, i + 1)) && aligned(Math.min(n - 1, i + 2));
  let iLeave = iRef, iRejoin = -1, state = 'pre';
  for (let i = iRef; i < iX + 40 && i < n - 2; i++) {
    if (state === 'pre' && !aligned(i)) { iLeave = i - 1; state = 'hook'; }
    else if (state === 'hook' && stable(i)) { iRejoin = i; break; }
  }
  if (iRejoin < 0 || iLeave < 1) return null;
  const A = pts[iLeave], B = pts[iRejoin], span = Math.hypot(B.x - A.x, B.z - A.z);
  if (span < 6) return null;
  return { pts, cum, n, heading, rtx, rtz, iLeave, iRejoin, A, B, span };
}

export function addSqdiThroughRoad(scene, track, terrain) {
  const fork = sqdiFork(track, terrain);
  if (!fork) return null;
  const { pts, cum, iLeave, iRejoin, A, B, span } = fork;
  const n = pts.length;
  const step = (i, dir, m) => { let d = 0, j = i; while (j + dir >= 0 && j + dir < n && d < m) { d += Math.hypot(pts[j + dir].x - pts[j].x, pts[j + dir].z - pts[j].z); j += dir; } return j; };
  const iA = step(iLeave, -1, 4), iB = step(iRejoin, 1, 4);
  const strip = [];
  for (let i = iA; i <= iLeave; i++) strip.push(pts[i]);
  const mid = Math.max(2, Math.ceil(span / 1.5));
  for (let k = 1; k < mid; k++) {
    const t = k / mid;
    strip.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t });
  }
  for (let i = iRejoin; i <= iB; i++) strip.push(pts[i]);
  const scum = [0];
  for (let i = 1; i < strip.length; i++) scum.push(scum[i - 1] + Math.hypot(strip[i].x - strip[i - 1].x, strip[i].z - strip[i - 1].z));
  buildRoad(scene, { pts: strip, cum: scum }, ROAD_WIDTH, null, false, 'toon');
  const info = { iLeave, iRejoin, d0: +cum[iLeave].toFixed(1), d1: +cum[iRejoin].toFixed(1), span: +span.toFixed(1), A: [+A.x.toFixed(1), +A.z.toFixed(1)], B: [+B.x.toFixed(1), +B.z.toFixed(1)] };
  window._sqdiThrough = info;
  return info;
}

export function addBeachLane(scene, track, terrain, water = null) {
  if (!track || !track.pts) return null;
  const { pts, cum } = track, n = pts.length;
  const [qx, qz] = terrain.toXZ ? terrain.toXZ(SQDI[0], SQDI[1]) : [Infinity, Infinity];
  let iX = 0, best = 1e9;
  for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i].x - qx, pts[i].z - qz); if (d < best) { best = d; iX = i; } }
  if (best > 80) return null;
  const heading = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / L, (b.z - a.z) / L]; };
  // main-road heading, 140 m before the bridge — still on the straight approach, not on the hook
  let iRef = iX; while (iRef > 1 && cum[iX] - cum[iRef] < 140) iRef--;
  const [rtx, rtz] = heading(iRef);
  const aligned = (i) => { const [tx, tz] = heading(i); return tx * rtx + tz * rtz > 0.85; };
  // walk back along the aligned tarmac (the bridge and its approach) until the westward hook
  let i1 = iX;
  while (i1 > 1 && cum[iX] - cum[i1] < 120 && aligned(i1)) i1--;
  if (aligned(i1)) return null;
  let i0 = i1;
  while (i0 > 1 && cum[iX] - cum[i0] < 160 && !aligned(i0)) i0--;
  while (i0 < i1 && aligned(i0)) i0++;
  // IGN ortho: the side road is a westward spur that leaves only after the right-hand
  // bend. Keep tarmac through the turn (and on the merge back onto the bridge approach);
  // the earth track covers just the spur, where heading is clearly off the main road.
  const onSpur = (i) => { const [tx, tz] = heading(i); return tx * rtx + tz * rtz < 0.4; };
  while (i0 < i1 && !onSpur(i0)) i0++;
  while (i1 > i0 && !onSpur(i1)) i1--;
  // short flush taper onto the side-road tarmac, never back through the main-road bend
  const step = (i, dir, m) => { let d = 0, j = i; while (j + dir >= 0 && j + dir < n && d < m) { d += Math.hypot(pts[j + dir].x - pts[j].x, pts[j + dir].z - pts[j].z); j += dir; } return j; };
  const soft = (i, dir, m) => { const j = step(i, dir, m); const [tx, tz] = heading(j); return tx * rtx + tz * rtz > 0.7 ? i : j; };
  i0 = soft(i0, -1, 0.8); i1 = soft(i1, 1, 0.8);
  if (i1 - i0 < 4) return null;
  // Keep the dirt off the straight-ahead tarmac: it is only the westward side branch.
  const fork = sqdiFork({ pts, cum }, terrain);
  const throughDist = (x, z) => {
    if (!fork) return 99;
    const { A, B, span } = fork, ex = B.x - A.x, ez = B.z - A.z;
    let t = ((x - A.x) * ex + (z - A.z) * ez) / (span * span);
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (A.x + ex * t), z - (A.z + ez * t));
  };
  // One surface over the union of both legs of the hook (they run ~1 m apart, out and back), built
  // as a fine grid clipped to a soft field, so the two legs never z-fight. Normal depth test, a few
  // cm above the tarmac, kept inside the road + verge ribbons (±2.9 m) so it never hangs over the
  // beach or the river. Painted earth tones, ruts, gravel specks, real pebbles and grass tufts.
  const dirt = new Acc(), pebs = new Acc();
  const C = { earth: 0xb48a5c, earthL: 0xcaa878, earthD: 0x977049, rut: 0x7f5d3c, dust: 0xd3bd92, speck: 0xe4dac2,
    pebble: [0xe4ddcc, 0xcfc6b2, 0xb8ae99, 0x9f9786, 0xd9cdb4], verge: 0x86c457, grass: 0x7fbf4f, bankG: 0x7dbd4c, bankD: 0x5f9e3a, scar: 0x9a7650, tuft: [0x5f9e3a, 0x74b347, 0x8ccb57] };
  const hash = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const h2 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (h2(xi, zi) * (1 - sx) + h2(xi + 1, zi) * sx) * (1 - sz) + (h2(xi, zi + 1) * (1 - sx) + h2(xi + 1, zi + 1) * sx) * sz; };
  const segs = [];
  for (let i = i0; i < i1; i++) { const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z) || 1e-6; segs.push({ a, b, len, s0: cum[i], first: i === i0, last: i === i1 - 1 }); }
  const sA = cum[i0], sB = cum[i1];
  // hairpin tip: the hook point farthest from the chord between the two joins
  let iTip = i0, dTip = -1;
  { const A = pts[i0], B = pts[i1], cx = B.x - A.x, cz = B.z - A.z, cl = Math.hypot(cx, cz) || 1;
    for (let i = i0; i <= i1; i++) { const d = Math.abs((pts[i].x - A.x) * cz - (pts[i].z - A.z) * cx) / cl; if (d > dTip) { dTip = d; iTip = i; } } }
  const tip = pts[iTip];
  const q = (x, z) => {
    let d = 1e9, along = 0, yN = 0, yMax = -1e9;
    for (const g of segs) {
      const ex = g.b.x - g.a.x, ez = g.b.z - g.a.z; let t = ((x - g.a.x) * ex + (z - g.a.z) * ez) / (g.len * g.len);
      t = Math.min(g.last ? 9 : 1, Math.max(g.first ? -9 : 0, t));
      const px = g.a.x + ex * t, pz = g.a.z + ez * t, dd = Math.hypot(x - px, z - pz), tc = Math.min(1, Math.max(0, t)), y = g.a.y + (g.b.y - g.a.y) * tc;
      if (dd < d) { d = dd; along = g.s0 + t * g.len; yN = y; }
      if (dd < 2.9 && y > yMax) yMax = y;
    }
    return { d, along, y: yMax > -1e8 ? yMax : yN };
  };
  const RAD = (x, z) => 2.95 + 0.3 * vn(x * 0.7 + 3.1, z * 0.7);                      // ragged outer edge: covers the whole verge ribbon (±2.9 m)
  const field = (x, z) => {
    const r = q(x, z), lng = Math.min(r.along - (sA + 0.15 + 0.55 * vn(x * 1.1, z * 1.1)), (sB - 0.15 - 0.55 * vn(x * 1.1 + 9, z * 1.1)) - r.along);
    // stay off the through-road carriageway (half-width 2 m + a couple of cm)
    const f = Math.min(RAD(x, z) - r.d, lng, throughDist(x, z) - 2.05);
    return { r, f, lng };
  };
  const mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const K = Object.fromEntries(Object.entries(C).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, rgb(v)]));
  // The hook sits a few metres above the carved river meadow. Soften that drop into a gentle,
  // continuous grassy slope (about 1:5) from the lane edge down to the visible land — the refined
  // valley / beach back and the natural field — never the underwater carved grid, and never over
  // the channel. The slope settles onto the grass behind the pebble beach so the beach stays open
  // from the road.
  const wet = (x, z) => (water && water.wetDist ? water.wetDist(x, z) : 99);
  const landY = (x, z) => {
    const g = terrain.heightAt(x, z), nat = terrain.naturalAt ? terrain.naturalAt(x, z) : g;
    if (!water || !water.valley) return Math.max(g, nat);
    const v = water.valley(x, z), wd = wet(x, z);
    // Continuous mix: valley / beach back at the apron, un-carved field further out.
    // Never the underwater carve under the hook, and no step at a wetDist threshold.
    const u = Math.max(0, Math.min(1, (wd - 2.4) / 9));
    return Math.max(v, g + 0.03) * (1 - u) + Math.max(nat, g) * u;
  };
  const laneY = (r, lng) => r.y + ROAD_Y_LIFT + 0.016 + 0.016 * Math.min(1, Math.max(0, lng) / 1.5);   // ~3 cm on the hook, ~1.6 cm at the joins
  const GRADE = 0.2;    // 1:5 cap on the field side; river side uses the full gap
  const margin = (x, z) => 2.4 + 0.45 * (vn(x * 0.55 + 2.1, z * 0.55) - 0.5);  // organic edge on the grass behind the apron
  const surf = (x, z) => {
    const fd = field(x, z), { r, f, lng } = fd;
    const ly = laneY(r, f >= 0 ? lng : 0);
    if (f >= 0) return { ...fd, y: ly, bank: false };
    const gY = landY(x, z) + 0.03, gone = Math.max(0, -f), wd = wet(x, z), m = margin(x, z);
    const remainWater = Math.max(0.08, wd - m);
    const remainGrade = Math.max(0.08, (ly - gY) / GRADE);
    // River side: span the whole gap so the slope always meets the beach back, as gently as the
    // width allows, at a constant grade. Field side: cap at 1:5 and settle onto the meadow.
    const total = gone + Math.min(remainWater, remainGrade);
    const t = Math.min(1, gone / total);
    return { ...fd, y: ly + (gY - ly) * t, bank: true };
  };
  const clipF = (x, z) => {
    const S = surf(x, z);
    if (!S.bank) return S.f + 0.001;
    const wd = wet(x, z), waterClip = wd - margin(x, z);
    // On the field, stop once the surface has met the meadow so we do not paint a green sheet over the crops.
    // Near the river, ignore that and keep going until the water margin.
    const fieldAmt = Math.max(0, Math.min(1, (wd - 6) / 5));
    const fieldClip = (S.y - landY(x, z) - 0.12) + (1 - fieldAmt) * 20;
    return Math.min(waterClip, fieldClip);
  };
  const vert = (x, z) => {
    const S = surf(x, z), { r, lng } = S;
    if (S.bank) {
      const t = Math.max(0, Math.min(1, -S.f / 14));
      let c = mix(K.verge, K.bankG, 0.35 + 0.5 * t);
      c = mix(c, K.bankD, (vn(x * 0.45 + 7, z * 0.45) - 0.4) * 0.9);
      return { p: [x, S.y, z], c };
    }
    const e = RAD(x, z) - r.d;
    let c = mix(K.earth, K.earthL, (vn(x * 0.4, z * 0.4) - 0.4) * 1.3);
    c = mix(c, K.earthD, (vn(x * 0.7 + 5, z * 0.7) - 0.62) * 2.0);
    const dr = Math.abs(r.d - 0.8); if (dr < 0.28) c = mix(c, K.rut, (1 - dr / 0.28) * 0.75);   // two worn wheel ruts
    const dt = Math.hypot(x - tip.x, z - tip.z);
    if (dt < 6 && r.d > 0.9 && vn(x * 1.4 + 2, z * 1.4) > 0.5) c = mix(c, K.grass, (1 - dt / 6) * 0.9); // the tip fades into the meadow
    if (lng < 1.2) c = mix(c, K.dust, (1 - Math.max(0, lng) / 1.2) * 0.55);           // dusty spill where it meets the tarmac
    if (r.d > 2.05) c = mix(c, K.verge, Math.min(1, (r.d - 2.05) / 0.45 + (e < 0.3 ? 0.3 : 0))); // grassy shoulder over the verge
    return { p: [x, S.y, z], c };
  };
  // grid over the hook, clipped to field >= 0 (Sutherland-Hodgman on each triangle)
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
  for (let i = i0; i <= i1; i++) { bx0 = Math.min(bx0, pts[i].x); bx1 = Math.max(bx1, pts[i].x); bz0 = Math.min(bz0, pts[i].z); bz1 = Math.max(bz1, pts[i].z); }
  bx0 -= 16; bx1 += 16; bz0 -= 16; bz1 += 16;
  const CELL = 0.3, NX = Math.ceil((bx1 - bx0) / CELL), NZ = Math.ceil((bz1 - bz0) / CELL);
  const F = new Float32Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) F[j * (NX + 1) + i] = clipF(bx0 + i * CELL, bz0 + j * CELL);
  const emit = (poly) => {
    const V = poly.map(([x, z]) => vert(x, z));
    for (let k = 1; k < V.length - 1; k++) {
      const a = V[0], b = V[k + 1], c = V[k];                                              // wound to face up
      const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2], wx = c.p[0] - a.p[0], wy = c.p[1] - a.p[1], wz = c.p[2] - a.p[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const v of [a, b, c]) { dirt.p.push(...v.p); dirt.n.push(nx, ny, nz); dirt.c.push(...v.c); dirt.d.push(nx, ny, nz); }
      dirt.tris++;
    }
  };
  const clip = (tri) => {
    const out = [];
    for (let k = 0; k < 3; k++) {
      const A = tri[k], B = tri[(k + 1) % 3];
      if (A[2] >= 0) out.push([A[0], A[1]]);
      if ((A[2] >= 0) !== (B[2] >= 0)) { const t = A[2] / (A[2] - B[2]); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
    }
    if (out.length >= 3) emit(out);
  };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const P = (a, b) => [bx0 + a * CELL, bz0 + b * CELL, F[b * (NX + 1) + a]];
    const p00 = P(i, j), p10 = P(i + 1, j), p01 = P(i, j + 1), p11 = P(i + 1, j + 1);
    if (p00[2] < 0 && p10[2] < 0 && p01[2] < 0 && p11[2] < 0) continue;
    clip([p00, p10, p11]); clip([p00, p11, p01]);
  }
  // real pebbles: a light scatter on the track (more on the shoulders and at the tip), a spill onto the tarmac at each join
  const peb = new THREE.IcosahedronGeometry(1, 0);
  let rs = 7331; const rr = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  for (let k = 0; k < 900 && pebs.tris < 3600; k++) {
    const x = bx0 + rr() * (bx1 - bx0), z = bz0 + rr() * (bz1 - bz0), { r, f, lng } = field(x, z);
    const spill = lng < 0 && lng > -1.6 && r.d < 1.9;
    if (!(f > 0.15 || spill)) continue;
    const onLine = Math.abs(r.d - 0.8) < 0.35 && !spill, keep = spill ? 0.55 : onLine ? 0.08 : r.d > 1.4 ? 0.45 : 0.22;
    if (rr() > keep) continue;
    const rad = (spill ? 0.04 : 0.05) + rr() * (r.d > 1.6 ? 0.1 : 0.06), y = r.y + ROAD_Y_LIFT + 0.03;
    pebs.add(peb, x, y + rad * 0.15, z, rr() * 6.28, rad * (1 + rr() * 0.4), rad * 0.5, rad, C.pebble[Math.floor(rr() * C.pebble.length)], (rr() - 0.5) * 0.3);
  }
  // grass tufts on the soft outer edge (never on the tarmac width)
  const tuftG = new THREE.ConeGeometry(0.06, 1, 3);
  for (let k = 0; k < 900; k++) {
    const x = bx0 + rr() * (bx1 - bx0), z = bz0 + rr() * (bz1 - bz0), S = surf(x, z), { r, f } = S;
    const onShoulder = f >= 0 && f < 0.35 && r.d > 2.1;
    const onSlope = S.bank && f > -8 && f < 0 && wet(x, z) > margin(x, z) + 0.4 && rr() < 0.35;
    if (!(onShoulder || onSlope) || rr() > 0.55) continue;
    const h = 0.14 + rr() * 0.22, y = S.y;
    for (let b = 0; b < 3; b++) pebs.add(tuftG, x + (rr() - 0.5) * 0.12, y + h / 2, z + (rr() - 0.5) * 0.12, rr() * 6.28, 1, h, 1, C.tuft[Math.floor(rr() * 3)], (rr() - 0.5) * 0.5);
  }
  const dirtMat = toonMat({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -24 });
  const m = dirt.mesh(dirtMat); m.receiveShadow = true; m.renderOrder = 4; m.updateMatrix();
  const mp = pebs.mesh(toonMat({ vertexColors: true })); mp.receiveShadow = true; mp.castShadow = false; mp.renderOrder = 4; mp.updateMatrix();
  const grp = new THREE.Group(); grp.add(m, mp); scene.add(grp);
  const mid = pts[(i0 + i1) >> 1];
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { grp.visible = Math.hypot(mid.x - cam.position.x, mid.z - cam.position.z) < 900; });
  const info = { i0, i1, d0: +cum[i0].toFixed(1), d1: +cum[i1].toFixed(1), tris: Math.round(dirt.tris + pebs.tris), dirtTris: dirt.tris, tip: [+tip.x.toFixed(1), +tip.z.toFixed(1)], x: mid.x, z: mid.z };
  window._beachLane = info;
  return info;
}


// Real calvaire at the Saint-Quentin junction (monvillagenormand.fr n° 2270159;
// 49.049767, 0.578504). Visible as a square pad and a long shadow on the IGN ortho,
// on the grass island inside the fork — not in OSM (no wayside_cross / man_made=cross
// in this box). Wooden cross on a stepped stone plinth, with a simple verdigris Christ,
// facing the main road. Abeto / toon, outlined, cheap. Off the tarmac.
const SQDI_CROSS = [0.578504, 49.049767];

export function addSqdiCalvaire(scene, terrain, track = null) {
  if (!terrain || !terrain.toXZ) return null;
  let [x, z] = terrain.toXZ(SQDI_CROSS[0], SQDI_CROSS[1]);
  // stay off the road: if the projection lands a little close, nudge onto the grass island
  const near = (xx, zz) => {
    if (!track || !track.pts) return { x: xx, z: zz, d: terrain.distTo ? terrain.distTo(xx, zz) : 99, nx: 0, nz: 0, i: -1 };
    let iN = 0, best = 1e9;
    for (let i = 0; i < track.pts.length; i++) { const d = Math.hypot(track.pts[i].x - xx, track.pts[i].z - zz); if (d < best) { best = d; iN = i; } }
    const p = track.pts[iN], dx = xx - p.x, dz = zz - p.z, L = Math.hypot(dx, dz) || 1;
    return { x: xx, z: zz, d: best, nx: dx / L, nz: dz / L, i: iN };
  };
  let q = near(x, z);
  if (q.d < 4.2) { x += q.nx * (4.2 - q.d); z += q.nz * (4.2 - q.d); q = near(x, z); }
  // face the main-road approach (not the hook), so the corpus reads from the ride camera
  let yaw = 0;
  if (track && track.pts && track.cum) {
    let iM = -1, bM = 1e9;
    for (let i = 0; i < track.pts.length; i++) {
      if (track.cum[i] < 9320 || track.cum[i] > 9362) continue;
      const d = Math.hypot(track.pts[i].x - x, track.pts[i].z - z);
      if (d < bM) { bM = d; iM = i; }
    }
    if (iM >= 0) yaw = Math.atan2(track.pts[iM].x - x, track.pts[iM].z - z);
  }
  const g = terrain.heightAt ? terrain.heightAt(x, z) : 0;
  const nat = terrain.naturalAt ? terrain.naturalAt(x, z) : g;
  const roadY = (q.i >= 0) ? track.pts[q.i].y : nat;
  const y0 = Math.max(g, nat, roadY - 0.3) - 0.02;
  const acc = new Acc();
  const box = (w, h, d, lx, ly, lz, col, ry = 0, tilt = 0) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    acc.add(new THREE.BoxGeometry(w, h, d), wx, y0 + ly, wz, yaw + ry, 1, 1, 1, col, tilt);
  };
  const sph = (r, lx, ly, lz, col, sy = 1) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    acc.add(new THREE.SphereGeometry(r, 6, 5), wx, y0 + ly, wz, yaw, 1, sy, 1, col);
  };
  const ST = 0xcfc8bc, STD = 0xb3ab9c, STL = 0xe4dfd3, WD = 0x6b4530, WDD = 0x543624, VR = 0x6e9084, VRD = 0x56786e, CL = 0x89a79c, INRI = 0xe8e0cc;
  // three granite steps + pedestal with a moulded cap (as on the real calvaire)
  box(2.15, 0.26, 2.15, 0, 0.13, 0, STD);
  box(1.70, 0.22, 1.70, 0, 0.37, 0, ST);
  box(1.32, 0.18, 1.32, 0, 0.57, 0, ST);
  box(0.88, 1.08, 0.76, 0, 1.20, 0, STL);
  box(1.02, 0.11, 0.90, 0, 1.79, 0, ST);
  box(0.92, 0.08, 0.80, 0, 1.88, 0, STL);
  // wooden cross (post + arms), about 4.3 m above the cap — total height ~6.2 m
  box(0.22, 4.50, 0.18, 0, 4.05, 0, WD);                         // post overlaps the cap, no gap
  box(2.00, 0.20, 0.18, 0, 5.42, 0, WDD);
  box(0.40, 0.18, 0.06, 0, 5.90, 0.14, INRI);                    // INRI scroll
  box(0.34, 0.08, 0.18, 0, 3.50, 0.05, WDD);                     // suppedaneum
  // chunky toon Christ in verdigris, facing the main road, head slightly dropped to his right
  sph(0.16, 0.05, 5.20, 0.20, VR, 1.2);
  box(0.18, 0.10, 0.16, 0.05, 5.04, 0.20, VRD);                  // neck / beard mass
  box(0.34, 0.62, 0.18, 0, 4.60, 0.20, VR);                       // torso
  box(0.78, 0.14, 0.13, -0.58, 5.22, 0.20, VR, 0, -0.22);         // his right arm
  box(0.78, 0.14, 0.13,  0.58, 5.22, 0.20, VR, 0,  0.22);         // his left arm
  box(0.12, 0.10, 0.10, -0.98, 5.38, 0.20, VRD);
  box(0.12, 0.10, 0.10,  0.98, 5.38, 0.20, VRD);
  box(0.40, 0.24, 0.22, 0, 4.24, 0.24, CL);                       // loincloth
  box(0.16, 0.26, 0.18, -0.14, 4.14, 0.28, CL, 0, 0.28);
  box(0.16, 0.26, 0.18,  0.14, 4.12, 0.28, CL, 0, -0.22);
  box(0.14, 0.46, 0.13, -0.08, 3.90, 0.20, VR, 0, 0.12);
  box(0.14, 0.46, 0.13,  0.08, 3.90, 0.20, VR, 0, -0.12);
  box(0.13, 0.30, 0.12, -0.06, 3.62, 0.19, VR);
  box(0.13, 0.30, 0.12,  0.06, 3.62, 0.19, VR);
  box(0.24, 0.08, 0.12, 0, 3.48, 0.20, VRD);
  const mat = toonMat({ vertexColors: true });
  const m = acc.mesh(mat); m.castShadow = true; m.receiveShadow = true; m.updateMatrix();
  const ol = makeOutline(m); ol.matrixAutoUpdate = false; ol.updateMatrix();
  const grp = new THREE.Group(); grp.add(m, ol); scene.add(grp);
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { grp.visible = Math.hypot(x - cam.position.x, z - cam.position.z) < 900; });
  terrain.reserved = terrain.reserved || [];
  terrain.reserved.push({ x, z, r: 3.6, calvaire: true });
  const info = { lon: SQDI_CROSS[0], lat: SQDI_CROSS[1], x: +x.toFixed(2), z: +z.toFixed(2), y: +y0.toFixed(2), dRoad: +q.d.toFixed(2), yaw: +yaw.toFixed(3), tris: Math.round(acc.tris), source: 'monvillagenormand.fr #2270159 + IGN ortho' };
  window._sqdiCross = info;
  return info;
}


// Statue de la Vierge at the foot of the descent into Saint-Quentin-des-Isles.
// monvillagenormand.fr n° 2270160 publishes GPS 49.051361, 0.577621 — that
// point sits on the carriageway at the north kerb of the hairpin. The IGN
// ortho shows the white figure in the centre of the circular gravel bed in
// the inside corner of the U-bend, ~11 m south of the published point
// (bright-pixel centroid of the statue on the 80 m ORTHOPHOTOS crop).
const SQDI_VIERGE = [0.5776452, 49.0512637];

export function addSqdiVierge(scene, terrain, track = null) {
  if (!terrain || !terrain.toXZ) return null;
  let [x, z] = terrain.toXZ(SQDI_VIERGE[0], SQDI_VIERGE[1]);
  const near = (xx, zz) => {
    if (!track || !track.pts) return { x: xx, z: zz, d: terrain.distTo ? terrain.distTo(xx, zz) : 99, nx: 0, nz: 0, i: -1 };
    let iN = 0, best = 1e9;
    for (let i = 0; i < track.pts.length; i++) { const d = Math.hypot(track.pts[i].x - xx, track.pts[i].z - zz); if (d < best) { best = d; iN = i; } }
    const p = track.pts[iN], dx = xx - p.x, dz = zz - p.z, L = Math.hypot(dx, dz) || 1;
    return { x: xx, z: zz, d: best, nx: dx / L, nz: dz / L, i: iN };
  };
  let q = near(x, z);
  if (q.d < 4.6) { x += q.nx * (4.6 - q.d); z += q.nz * (4.6 - q.d); q = near(x, z); }
  // Face the descent approach on the west arm of the hairpin (raw GPX ~9.10–9.15 km,
  // +~95 m after the Chemin du Lys prepend), so she reads from the ride camera.
  let yaw = 0;
  if (track && track.pts && track.cum) {
    let iM = -1, bM = 1e9;
    for (let i = 0; i < track.pts.length; i++) {
      if (track.cum[i] < 9190 || track.cum[i] > 9242) continue;
      const d = Math.hypot(track.pts[i].x - x, track.pts[i].z - z);
      if (d < bM) { bM = d; iM = i; }
    }
    if (iM >= 0) yaw = Math.atan2(track.pts[iM].x - x, track.pts[iM].z - z);
  }
  const g = terrain.heightAt ? terrain.heightAt(x, z) : 0;
  const nat = terrain.naturalAt ? terrain.naturalAt(x, z) : g;
  const roadY = (q.i >= 0) ? track.pts[q.i].y : nat;
  const y0 = Math.max(g, nat, roadY - 0.3) - 0.02;
  const acc = new Acc();
  const box = (w, h, d, lx, ly, lz, col, ry = 0, tilt = 0) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    acc.add(new THREE.BoxGeometry(w, h, d), wx, y0 + ly, wz, yaw + ry, 1, 1, 1, col, tilt);
  };
  const sph = (r, lx, ly, lz, col, sy = 1, segs = 6) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    acc.add(new THREE.SphereGeometry(r, segs, Math.max(4, segs - 1)), wx, y0 + ly, wz, yaw, 1, sy, 1, col);
  };
  // White painted stone pedestal (blessed 23 June 1932), Lourdes Virgin, pale blue mantle,
  // gravel disc and pink roses as on monvillagenormand photos 227000308–312 and the IGN ortho.
  const ST = 0xece8e0, STD = 0xd4cfc4, STL = 0xf6f3ec, WR = 0xf3efe8, WRD = 0xe6e0d6;
  const BL = 0x7a9dc4, BLD = 0x5d7fa8, SK = 0xead8c4, PK = 0xe56d8a, PKL = 0xf08aa3;
  const LF = 0x3a6b38, LFD = 0x2d542c, GV = 0xcbb99a, GVD = 0xb9a686;
  // circular gravel bed (~8 m across, staying on the island)
  acc.add(new THREE.CylinderGeometry(3.9, 3.9, 0.05, 18), x, y0 + 0.02, z, 0, 1, 1, 1, GV);
  // a slightly darker inner ring so the pad reads from a ride-height camera
  acc.add(new THREE.CylinderGeometry(2.15, 2.15, 0.04, 14), x, y0 + 0.04, z, 0, 1, 1, 1, GVD);
  // three white steps + shaft with recessed inscribed panels + moulded cap
  box(1.22, 0.18, 1.22, 0, 0.11, 0, STD);
  box(1.02, 0.14, 1.02, 0, 0.27, 0, ST);
  box(0.86, 0.12, 0.86, 0, 0.40, 0, STL);
  box(0.70, 0.92, 0.60, 0, 0.92, 0, ST);
  box(0.50, 0.62, 0.04, 0, 0.94, 0.32, STD);   // front inscribed panel
  box(0.50, 0.62, 0.04, 0, 0.94, -0.32, STD);
  box(0.04, 0.62, 0.42,  0.37, 0.94, 0, STD);
  box(0.04, 0.62, 0.42, -0.37, 0.94, 0, STD);
  box(0.86, 0.10, 0.76, 0, 1.43, 0, STL);
  box(0.74, 0.08, 0.64, 0, 1.52, 0, ST);
  const cyl = (rt, rb, h, lx, ly, lz, col, segs = 8) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    acc.add(new THREE.CylinderGeometry(rt, rb, h, segs), wx, y0 + ly, wz, yaw, 1, 1, 1, col);
  };
  // white plinth (the real one has a painted floral band; keep it stone so it doesn't read as a belt)
  box(0.38, 0.08, 0.32, 0, 1.60, 0.02, STL);
  // figure — ~1.7 m, tapered robe, hands joined, hooded veil, pale-blue mantle, facing +Z
  cyl(0.16, 0.24, 1.04, 0, 2.14, 0.02, WR, 8);       // flared robe
  box(0.26, 0.24, 0.18, 0, 2.62, 0.06, WR);          // bodice
  box(0.36, 0.10, 0.18, 0, 2.76, 0.03, WRD);         // shoulders
  box(0.14, 0.72, 0.13,  0.14, 2.28, 0.10, BL);      // mantle, her left, visible from the front
  box(0.11, 0.52, 0.12, -0.13, 2.34, 0.10, BLD);
  box(0.30, 0.10, 0.18, 0, 2.22, 0.13, BL);          // sash
  box(0.065, 0.28, 0.065, -0.12, 2.58, 0.16, WR, 0, 0.40);
  box(0.065, 0.28, 0.065,  0.12, 2.58, 0.16, WR, 0, -0.40);
  box(0.06, 0.14, 0.08, -0.035, 2.46, 0.24, SK);     // joined hands
  box(0.06, 0.14, 0.08,  0.035, 2.46, 0.24, SK);
  box(0.06, 0.07, 0.06, 0, 2.84, 0.06, SK);          // neck
  sph(0.155, 0, 3.02, 0.00, WR, 1.28, 8);            // hood around the head
  sph(0.085, 0, 2.98, 0.11, SK, 1.15, 7);            // face inset in the hood, slightly forward
  sph(0.12, 0, 3.16, 0.03, WR, 0.62, 7);             // veil cap
  cyl(0.16, 0.22, 0.50, 0, 2.70, -0.03, WR, 8);      // veil falling to the shoulders
  box(0.14, 0.50, 0.10,  0.14, 2.70, 0.00, WR);      // side lappets
  box(0.14, 0.50, 0.10, -0.14, 2.70, 0.00, WR);
  box(0.28, 0.50, 0.12, 0, 2.68, -0.12, WR);         // veil down the back
  // pink roses and foliage around the lowest step (photos show roses at the base)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const rr = 0.78 + (i % 3) * 0.14;
    const lx = Math.sin(a) * rr, lz = Math.cos(a) * rr;
    sph(0.15 + (i % 2) * 0.03, lx, 0.28, lz, (i % 2) ? PK : PKL, 0.85, 5);
    sph(0.16, lx * 1.05, 0.18, lz * 1.05, (i % 3) ? LF : LFD, 0.7, 5);
  }
  const mat = toonMat({ vertexColors: true });
  const m = acc.mesh(mat); m.castShadow = true; m.receiveShadow = true; m.updateMatrix();
  const ol = makeOutline(m); ol.matrixAutoUpdate = false; ol.updateMatrix();
  const grp = new THREE.Group(); grp.add(m, ol); scene.add(grp);
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { grp.visible = Math.hypot(x - cam.position.x, z - cam.position.z) < 900; });
  terrain.reserved = terrain.reserved || [];
  terrain.reserved.push({ x, z, r: 5.0, vierge: true });
  const info = { lon: SQDI_VIERGE[0], lat: SQDI_VIERGE[1], x: +x.toFixed(2), z: +z.toFixed(2), y: +y0.toFixed(2), dRoad: +q.d.toFixed(2), yaw: +yaw.toFixed(3), tris: Math.round(acc.tris), source: 'monvillagenormand.fr #2270160 + IGN ortho (island centre, not the published kerb GPS)' };
  window._sqdiVierge = info;
  return info;
}

export function addRiverBeach(scene, water, terrain, grid, bridges) {
  if (!water || !water.toXZ || !bridges || !bridges.length) return null;
  const [qx, qz] = water.toXZ(SQDI[0], SQDI[1]);
  const br = bridges.reduce((a, b) => (Math.hypot(b.x - qx, b.z - qz) < Math.hypot(a.x - qx, a.z - qz) ? b : a));
  if (Math.hypot(br.x - qx, br.z - qz) > 120) return null;
  // the main river line under the bridge
  let L = null, k = -1, best = Infinity;
  for (const l of water.lines) { if (!l.main) continue; l.pts.forEach((p, i) => { const d = Math.hypot(p.x - br.x, p.z - br.z); if (d < best) { best = d; L = l; k = i; } }); }
  if (!L || best > 30) return null;
  const P = L.pts, hw = L.w / 2;
  // continuous sampling along the river (5 m samples), s in metres
  const at = (s) => {
    let i = 0; while (i < P.length - 2 && P[i + 1].s < s) i++;
    const A = P[i], B = P[i + 1], t = Math.max(0, Math.min(1, (s - A.s) / ((B.s - A.s) || 1)));
    let tx = B.x - A.x, tz = B.z - A.z; const Ln = Math.hypot(tx, tz) || 1; tx /= Ln; tz /= Ln;
    return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, y: A.y + (B.y - A.y) * t, tx, tz, i, t };
  };
  // bank on the approach side of the bridge (the rider comes from -road direction)
  const DIR = -1;                                        // -1: upstream reach (rider's right on the approach)
  const sc = P[k].s, probe = at(sc + DIR * 14);
  const side = ((-probe.tz) * -br.tx + probe.tx * -br.tz) > 0 ? 1 : -1;
  // ground height of the refined valley strip (same profile as addWater, main river columns)
  const offs = [0, 0.6 * hw, hw, hw + 1.15, hw + 3, hw + 6, hw + 11, hw + 18, hw + 27, hw + 40];
  const colY = (p, o) => {
    const x = p.x + (-p.tz) * side * o, z = p.z + p.tx * side * o, g = grid.heightAt(x, z);
    if (o <= hw + 1.1) return water.valley(x, z);
    return Math.max(g + 0.03, Math.min(water.valley(x, z), grid.natural(x, z) + 0.03), p.y + 0.42 - (o - hw - 1.1) * 0.22);
  };
  const sampleRow = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let tx = b.x - a.x, tz = b.z - a.z; const Ln = Math.hypot(tx, tz) || 1; return { ...P[i], tx: tx / Ln, tz: tz / Ln }; };
  const groundY = (s, o) => {
    const q = at(s), r0 = sampleRow(q.i), r1 = sampleRow(q.i + 1);
    let j = 0; while (j < offs.length - 2 && offs[j + 1] < o) j++;
    const u = Math.max(0, Math.min(1, (o - offs[j]) / (offs[j + 1] - offs[j])));
    const y0 = colY(r0, offs[j]) * (1 - u) + colY(r0, offs[j + 1]) * u, y1 = colY(r1, offs[j]) * (1 - u) + colY(r1, offs[j + 1]) * u;
    return y0 * (1 - q.t) + y1 * q.t;
  };
  const W = (s, o) => { const q = at(s); return { x: q.x + (-q.tz) * side * o, z: q.z + q.tx * side * o }; };
  const roadD = (x, z) => water.road.q(x, z, 12).d;
  // beach from where the bank clears the bridge (> 6.5 m from the road axis) for ~20 m along the bank
  let sN = sc + DIR * 4; while (Math.abs(sN - sc) < 50) { const w = W(sN, hw + 1); if (roadD(w.x, w.z) > 6.5) break; sN += DIR * 0.5; }
  const LEN = 38, s0 = Math.min(sN, sN + DIR * LEN), s1 = s0 + LEN;
  const width = (s) => { const t = (s - s0) / LEN; return 0.8 + 4.6 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.8) * (0.85 + 0.3 * Math.sin(s * 0.9)); };
  const a0 = hw - 0.25;                                  // starts under the water so the foam laps onto it
  const sand = new Acc(), solid = new Acc(), rocks = new Acc();
  const C = { apron: 0xe8dfc6, apron2: 0xd6cbb0, wet: 0xb0a48c, peb: [0xe4ddcc, 0xcfc6b2, 0xb8ae99, 0x9f9786, 0xd9cdb4, 0x8f8a80], rock: [0x9b968c, 0x8a857c, 0xa9a397],
    reed: [0x5d8c37, 0x6f9e40, 0x4f7a2f], cat: 0x6b4a2e, flower: [0xffffff, 0xf6d24b, 0xb98ad8, 0xe0553f, 0xfff6c8], tuft: [0x4f9a3a, 0x63ab42] };
  // pebble apron: a ragged decal following the bank
  const STEP = 0.7;
  let prev = null;
  for (let s = s0 - 1.5; s <= s1 + 1.5 + 1e-6; s += STEP) {
    const ww = Math.max(0.15, width(s)), row = [a0, hw + 0.25, hw + 0.25 + ww * 0.5, hw + 0.25 + ww].map((o, j) => { const w = W(s, o + (j === 3 ? R(-0.25, 0.2) : 0)); return [w.x, groundY(s, o) + (j === 0 ? 0.02 : 0.045), w.z]; });
    for (const v of row) { const d = roadD(v[0], v[2]); if (d < 3.4) { const q = water.road.q(v[0], v[2], 12); if (q.d > 0.01) { const k2 = 3.4 / q.d; v[0] = q.px + (v[0] - q.px) * k2; v[2] = q.pz + (v[2] - q.pz) * k2; } } }
    if (prev) for (let j = 0; j < 3; j++) {
      const col = j === 0 ? C.wet : (j === 1 ? C.apron2 : C.apron);
      const a = prev[j], b = prev[j + 1], c = row[j + 1], d = row[j];
      // keep the faces up whatever the side
      if (side > 0) { sand.tri(a, b, c, col); sand.tri(a, c, d, col); } else { sand.tri(a, c, b, col); sand.tri(a, d, c, col); }
    }
    prev = row;
  }
  // rounded pebbles (flattened icospheres), some half in the water at the foam line
  const peb = new THREE.IcosahedronGeometry(1, 0);
  for (let s = s0 - 1; s <= s1 + 1; s += 0.38) {
    const ww = width(s);
    for (let o = hw - 0.15; o <= hw + 0.25 + ww; o += R(0.32, 0.55)) {
      if (rnd() < 0.25) continue;
      const ss = s + R(-0.2, 0.2), w = W(ss, o), r = R(0.1, 0.27) * (o < hw + 0.5 ? 1.2 : 1);
      if (roadD(w.x, w.z) < 3.6) continue;
      solid.add(peb, w.x, groundY(ss, o) + r * 0.25, w.z, R(0, 6.28), r * R(1, 1.4), r * R(0.45, 0.7), r, C.peb[Math.floor(rnd() * C.peb.length)], R(-0.15, 0.15));
    }
  }
  // a few rocks: two at the downstream end (one in the water), one upstream, one on the slope
  const rockG = new THREE.DodecahedronGeometry(1, 0);
  for (const [s, o, r] of [[s1 - 1.5, hw - 0.6, 0.75], [s1 + 0.6, hw + 1.1, 0.95], [s0 + 1.2, hw + 0.9, 0.6], [s0 + LEN * 0.55, hw + width(s0 + LEN * 0.55) + 1.6, 0.5]]) {
    const w = W(s, o); rocks.add(rockG, w.x, groundY(s, o) + r * 0.2, w.z, R(0, 6.28), r * R(1.1, 1.4), r * R(0.6, 0.8), r, C.rock[Math.floor(rnd() * C.rock.length)], R(-0.2, 0.2));
  }
  // reed clumps at the waterline, both ends of the beach
  const reedG = new THREE.ConeGeometry(0.045, 1, 3), catG = new THREE.CylinderGeometry(0.05, 0.05, 0.22, 5);
  for (const [sc0, n] of [[s0 - 2.2, 18], [s1 + 2.4, 24], [s1 + 6, 16]]) for (let i = 0; i < n; i++) {
    const s = sc0 + R(-1.3, 1.3), o = hw + R(-0.5, 0.6), w = W(s, o), h = R(0.9, 1.7), y = groundY(s, o);
    if (roadD(w.x, w.z) < 5) continue;
    const yaw = R(0, 6.28), lean = R(-0.18, 0.18), wl = at(s).y;
    solid.add(reedG, w.x, Math.max(y, wl) + h / 2 - 0.15, w.z, yaw, 1, h, 1, C.reed[i % 3], lean);
    if (i % 4 === 0) solid.add(catG, w.x + Math.sin(lean) * h * 0.4, Math.max(y, wl) + h * 0.9, w.z, yaw, 1, 1, 1, C.cat, lean);
  }
  // wildflowers + grass tufts on the slope between the pebbles and the meadow
  const fl = new THREE.OctahedronGeometry(1, 0), tuft = new THREE.ConeGeometry(0.16, 0.38, 4);
  for (let i = 0; i < 130; i++) {
    const s = R(s0 - 2, s1 + 3), o = hw + 0.35 + width(s) + R(0.3, 5.5), w = W(s, o);
    if (roadD(w.x, w.z) < 4.2) continue;
    const y = groundY(s, o);
    if (i % 3 === 0) solid.add(tuft, w.x, y + 0.16, w.z, R(0, 6.28), 1, R(0.8, 1.3), 1, C.tuft[i % 2]);
    else { const r = R(0.06, 0.1); solid.add(fl, w.x, y + R(0.18, 0.32), w.z, R(0, 6.28), r, r * 0.6, r, C.flower[Math.floor(rnd() * C.flower.length)]); }
  }
  const mat = toonMat({ vertexColors: true });
  const decalMat = toonMat({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  const mSand = sand.mesh(decalMat); mSand.receiveShadow = true; mSand.updateMatrix();
  const mSolid = solid.mesh(mat); mSolid.receiveShadow = true; mSolid.updateMatrix();
  const mRock = rocks.mesh(mat); mRock.castShadow = true; mRock.receiveShadow = true; mRock.updateMatrix();
  const ol = makeOutline(mRock); ol.matrixAutoUpdate = false; ol.updateMatrix();
  const grp = new THREE.Group(); grp.add(mSand, mSolid, mRock, ol); scene.add(grp);
  // keep generated trees / hedges / houses off the beach and its slope
  terrain.reserved = terrain.reserved || [];
  for (let s = s0 - 4; s <= s1 + 4; s += 4) for (const o of [hw + 1.5, hw + 5, hw + 8]) { const w = W(s, o); terrain.reserved.push({ x: w.x, z: w.z, r: 3.6, beach: true }); }
  const c = W((s0 + s1) / 2, hw + 1.5);
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { grp.visible = Math.hypot(c.x - cam.position.x, c.z - cam.position.z) < 900; });
  const info = { x: c.x, z: c.z, s0, s1, side, tris: sand.tris + solid.tris + rocks.tris * 2 };
  info.through = addSqdiThroughRoad(scene, terrain._track, terrain);
  info.lane = addBeachLane(scene, terrain._track, terrain, water);
  info.calvaire = addSqdiCalvaire(scene, terrain, terrain._track);
  info.vierge = addSqdiVierge(scene, terrain, terrain._track);
  if (info.lane) info.tris += info.lane.tris;
  window._riverBeach = info;
  return info;
}
