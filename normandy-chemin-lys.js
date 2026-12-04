// Chemin du Lys (BAN: "Chemin du Lys", 27270 Grand-Camp) — the narrow lane
// that gives access from Maison Mare-Girouette to Rue du Beuron. Vincent
// called it "Chemin des Lys". Geometry from IGN BD TOPO + the existing GPX
// arrival, which already rides this lane to the house at the end of the loop.
import * as THREE from 'three';
import { toonMat } from './normandy-toon.js';
import { ROAD_Y_LIFT, ROAD_VERGE_LIFT } from './road-corridor.js';

// IGN BD TOPO footprint of the long house at 4 Chemin du Lys (BAN 0.510763,
// 49.035385 is on the street; the 17.7 × 6.4 m / 4.6 m building sits just
// south of the lane). Keep the existing house model; only move and rotate it.
export const MARE_FOOTPRINT = {
  lon: 0.510986, lat: 49.035298, L: 17.7, W: 6.4, angDeg: 52, h: 4.6,
  addr: '4 Chemin du Lys 27270 Grand-Camp',
  source: 'IGN BD TOPO + BAN + IGN ortho'
};

// IGN junction of Chemin du Lys with Rue du Beuron, and the short stretch of
// Rue du Beuron from that fork west to the historic GPX start.
const JUNCTION = [0.510174, 49.035123];
const BEURON_WEST = [
  [0.510174, 49.035123],
  [0.509904, 49.035188],
  [0.509576, 49.035314],
  [0.509202, 49.035535]
];

function rebuildCum(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return cum;
}

function pushIfFar(dst, p, min = 0.6) {
  const q = dst[dst.length - 1];
  if (!q || Math.hypot(p.x - q.x, p.z - q.z) >= min) dst.push(p);
}

// Prepend Chemin du Lys (house → junction) and the few metres of Rue du Beuron
// from the junction to the historic GPX start, so the ride begins at the house
// and the HUD distance includes the real lane. The arrival already ends there.
export function extendTrackAlongCheminDuLys(track) {
  if (!track || !track.pts || !track.origin) return track;
  const { pts, cum, length, origin } = track;
  const R = 6371000, k = Math.cos((origin.lat0 * Math.PI) / 180);
  const toXZ = (lon, lat) => [((lon - origin.lon0) * Math.PI / 180) * R * k, -((lat - origin.lat0) * Math.PI / 180) * R];
  const [jx, jz] = toXZ(JUNCTION[0], JUNCTION[1]);
  let iJ = pts.length - 1, best = 1e9;
  for (let i = pts.length - 1; i >= 0 && length - cum[i] < 250; i--) {
    const d = Math.hypot(pts[i].x - jx, pts[i].z - jz);
    if (d < best) { best = d; iJ = i; }
  }
  if (best > 25 || pts.length - iJ < 3) {
    console.warn('Chemin du Lys: could not find the junction on the GPX arrival', best);
    return track;
  }
  const chemin = [];
  for (let i = pts.length - 1; i >= iJ; i--) chemin.push({ x: pts[i].x, y: pts[i].y, z: pts[i].z });
  const start = pts[0];
  const connector = [];
  const jY = pts[iJ].y, sY = start.y;
  for (const [lon, lat] of BEURON_WEST) {
    const [x, z] = toXZ(lon, lat);
    const t = Math.max(0, Math.min(1, Math.hypot(x - jx, z - jz) / (Math.hypot(start.x - jx, start.z - jz) || 1)));
    connector.push({ x, y: jY + (sY - jY) * t, z });
  }
  // only keep connector points that sit between the junction and the current start
  const vx = start.x - jx, vz = start.z - jz, L2 = vx * vx + vz * vz || 1;
  const mid = connector.filter((p) => {
    const t = ((p.x - jx) * vx + (p.z - jz) * vz) / L2;
    const dStart = Math.hypot(p.x - start.x, p.z - start.z);
    return t > 0.05 && t < 0.95 && dStart > 2;
  });
  const prefix = [];
  for (const p of chemin) pushIfFar(prefix, p);
  for (const p of mid) pushIfFar(prefix, p);
  const newPts = prefix.slice();
  for (const p of pts) pushIfFar(newPts, p);
  const newCum = rebuildCum(newPts);
  const dJoin = newCum[prefix.length - 1] || 0;
  const endLen = length - cum[iJ];
  track.pts = newPts;
  track.cum = newCum;
  track.length = newCum[newCum.length - 1];
  track.rawCount = (track.rawCount || 0) + prefix.length;
  track.homeLane = { dJoin, dEnd: track.length - endLen, join: { x: jx, z: jz }, house: toXZ(MARE_FOOTPRINT.lon, MARE_FOOTPRINT.lat) };
  console.log('Chemin du Lys: prepended', dJoin.toFixed(1), 'm (lane to junction + Rue du Beuron), arrival from', track.homeLane.dEnd.toFixed(1), 'm, total', (track.length / 1000).toFixed(2), 'km');
  return track;
}

export function sliceTrack(track, d0, d1) {
  const { pts, cum, length, origin } = track;
  d0 = Math.max(0, Math.min(length, d0));
  d1 = Math.max(d0 + 1, Math.min(length, d1));
  const at = (d) => {
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const A = pts[lo], B = pts[hi], s = cum[hi] - cum[lo] || 1e-6, t = (d - cum[lo]) / s;
    return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t };
  };
  const out = [at(d0)];
  for (let i = 0; i < pts.length; i++) if (cum[i] > d0 + 0.4 && cum[i] < d1 - 0.4) out.push(pts[i]);
  out.push(at(d1));
  const scum = rebuildCum(out);
  return { pts: out, cum: scum, length: scum[scum.length - 1], origin };
}

// Narrow pale lane matching the IGN ortho (packed gravel / narrow light tarmac),
// flush with the terrain, 2.3 m wide with a grass verge. Used for the Chemin du
// Lys start and arrival; the 4 m toon tarmac starts at Rue du Beuron.
export function addCheminDuLysLane(scene, track, terrain) {
  const hl = track && track.homeLane;
  if (!hl) return null;
  const segs = [[0, hl.dJoin], [hl.dEnd, track.length]];
  const width = 2.3, h = width / 2, verge = 0.7;
  const groups = [];
  for (const [d0, d1] of segs) {
    if (d1 - d0 < 3) continue;
    const slice = sliceTrack(track, d0, d1);
    const { pts: P, cum: C } = slice, n = P.length;
    const ribbon = (offA, offB, lift, vScale, yOf) => {
      const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
      for (let i = 0; i < n; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
        const nx = -tz, nz = tx, p = P[i], y = (yOf ? yOf(p) : p.y) + lift;
        pos.set([p.x + nx * offA, y, p.z + nz * offA, p.x + nx * offB, y, p.z + nz * offB], i * 6);
        uv.set([0, C[i] / vScale, 1, C[i] / vScale], i * 4);
        if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const yOf = terrain && terrain.heightAt
      ? (p) => Math.max(p.y, terrain.heightAt(p.x, p.z))
      : null;
    const lane = new THREE.Mesh(ribbon(h, -h, ROAD_Y_LIFT, 6, yOf), toonMat({
      color: 0xc2b7a0, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12
    }));
    lane.receiveShadow = true; lane.frustumCulled = false; lane.renderOrder = 3;
    const vergeMat = toonMat({ color: 0x86c457, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
    const vA = new THREE.Mesh(ribbon(h + verge, h, ROAD_VERGE_LIFT, 6, yOf), vergeMat);
    const vB = new THREE.Mesh(ribbon(-h, -h - verge, ROAD_VERGE_LIFT, 6, yOf), vergeMat);
    vA.renderOrder = vB.renderOrder = 2; vA.receiveShadow = vB.receiveShadow = true;
    scene.add(lane, vA, vB);
    groups.push(lane);
  }
  window._cheminDuLys = { ...hl, meshes: groups.length };
  return window._cheminDuLys;
}

export function roadTrackFor(track) {
  const hl = track && track.homeLane;
  if (!hl) return track;
  // wide toon tarmac on Rue du Beuron only: start a couple of metres before the
  // junction so the join with the narrow lane is flush, and stop a couple of
  // metres onto the arrival lane.
  return sliceTrack(track, Math.max(0, hl.dJoin - 2), Math.min(track.length, hl.dEnd + 2));
}
