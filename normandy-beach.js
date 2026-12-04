// A small bucolic pebble beach on the Charentonne at Saint-Quentin-des-Isles, on the approach side of the
// bridge: upstream, on the bank between the road and the western lane (the grassy clearing along the river on
// the IGN orthophoto), i.e. on the rider's right, in full view as the road drops to the bridge.
// Painted-toon look: a pale pebble apron under the shoreline foam, rounded pebbles, a few outlined rocks,
// reed clumps at both ends and wildflowers on the grassy slope. Two merged meshes (~6k tris), no textures.
import * as THREE from 'three';
import { toonMat, makeOutline } from './normandy-toon.js';
import { ROAD_Y_LIFT } from './road-corridor.js';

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
// entrance to the meadow and the beach on the IGN orthophoto). Cover that hook with an earth-
// and-pebble track that sits flush on the tarmac and joins it cleanly at both ends.
export function addBeachLane(scene, track, terrain) {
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
  // ~1.4 m of overlap onto the tarmac at each end, so the join is a clean butt, not a gap
  const step = (i, dir, m) => { let d = 0, j = i; while (j + dir >= 0 && j + dir < n && d < m) { d += Math.hypot(pts[j + dir].x - pts[j].x, pts[j + dir].z - pts[j].z); j += dir; } return j; };
  i0 = step(i0, -1, 1.4); i1 = step(i1, 1, 1.4);
  if (i1 - i0 < 4) return null;
  const dirt = new Acc(), pebs = new Acc();
  const C = { earth: 0xb98f62, rut: 0x8e6a44, pebble: 0xd7cdb4, pebble2: 0xc4b79a, verge: 0x8ec65c };
  const hw = 2.05, edge = 0.35; // tarmac plus a modest verge — do not overhang the river bank
  const hash = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const offs = [-hw - edge, -hw - 0.12, -0.45, 0.45, hw + 0.12, hw + edge];
  const colC = [C.verge, C.earth, C.rut, C.earth, C.verge];
  // a few cm above the tarmac in the middle so the overlay wins the depth test
  // at grazing ride angles; taper the extra lift down at each end for a flush join
  const yAt = (i) => {
    const taper = Math.min(1, (cum[i] - cum[i0]) / 3, (cum[i1] - cum[i]) / 3);
    return pts[i].y + ROAD_Y_LIFT + 0.008 + 0.035 * taper;
  };
  const row = (i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx, p = pts[i], y = yAt(i);
    const d0 = cum[i] - cum[i0], d1 = cum[i1] - cum[i], taper = Math.min(1, d0 / 3, d1 / 3);
    return offs.map((o, k) => {
      const jitter = (k === 0 ? -(hash(i, 1) * 0.16) : k === 5 ? hash(i, 2) * 0.16 : 0) * taper;
      let oo = o * (0.45 + 0.55 * taper) + jitter;
      let x = p.x + nx * oo, z = p.z + nz * oo;
      // pull the verge in if it would hover over the beach or the river
      if (terrain.heightAt) {
        let yg = terrain.heightAt(x, z), guard = 0;
        while (Math.abs(oo) > hw && y - yg > 0.28 && guard++ < 8) {
          oo *= 0.82;
          x = p.x + nx * oo; z = p.z + nz * oo;
          yg = terrain.heightAt(x, z);
        }
      }
      return [x, y, z];
    });
  };
  let prev = null;
  for (let i = i0; i <= i1; i++) {
    const r = row(i);
    if (prev) for (let j = 0; j < 5; j++) {
      const a = prev[j], b = prev[j + 1], c = r[j + 1], d = r[j], col = (j === 2 && hash(i, 9) > 0.55) ? C.pebble : colC[j];
      dirt.tri(a, d, c, col); dirt.tri(a, c, b, col);
    }
    prev = r;
  }
  // a few flat pebbles along the shoulders (kept off the riding line)
  const peb = new THREE.IcosahedronGeometry(1, 0);
  for (let i = i0 + 1; i < i1; i++) {
    if (hash(i, 3) < 0.42) continue;
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const nx = -tz, nz = tx, p = pts[i], side = hash(i, 4) < 0.5 ? -1 : 1;
    const o = (1.15 + hash(i, 5) * 0.7) * side, rad = 0.09 + hash(i, 6) * 0.12;
    const px = p.x + nx * o, pz = p.z + nz * o, py = yAt(i);
    if (terrain.heightAt && py - terrain.heightAt(px, pz) > 0.28) continue;
    pebs.add(peb, px, py + rad * 0.22, pz, hash(i, 7) * 6.28, rad * 1.3, rad * 0.45, rad, hash(i, 8) < 0.5 ? C.pebble : C.pebble2, (hash(i, 10) - 0.5) * 0.3);
  }
  const decalMat = toonMat({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -24, polygonOffsetUnits: -48 });
  const m = dirt.mesh(decalMat); m.receiveShadow = true; m.renderOrder = 4; m.frustumCulled = false; m.updateMatrix();
  const mp = pebs.mesh(toonMat({ vertexColors: true })); mp.receiveShadow = true; mp.renderOrder = 4; mp.updateMatrix();
  const grp = new THREE.Group(); grp.add(m, mp); scene.add(grp);
  const mid = pts[(i0 + i1) >> 1];
  (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { grp.visible = Math.hypot(mid.x - cam.position.x, mid.z - cam.position.z) < 900; });
  const info = { i0, i1, d0: +cum[i0].toFixed(1), d1: +cum[i1].toFixed(1), tris: dirt.tris + pebs.tris, x: mid.x, z: mid.z };
  window._beachLane = info;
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
  info.lane = addBeachLane(scene, terrain._track, terrain);
  if (info.lane) info.tris += info.lane.tris;
  window._riverBeach = info;
  return info;
}
