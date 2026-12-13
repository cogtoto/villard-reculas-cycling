// Broglie town hall (Mairie de Broglie, place des Trois-Maréchaux): a dedicated,
// finer model that replaces the generic IGN "shop" box on the same footprint.
// Own code. Reference: IGN BD TOPO footprint (main body ~23 × 12.4 m with a small
// east annex), IGN orthophoto (hipped roof, dormers on the south slope, annex roof
// on the east) and the street photos (half-timbered upper floor on a tall rendered
// stone base, double curved perron stair on the south front, MAIRIE sign, flags).
// Local frame = the IGN rectangle: +X east along the long side, +Z south (front, square).
import * as THREE from 'three';
import { B } from './normandy-world.js';
import { toonMat, makeOutline } from './normandy-toon.js';

export const BROGLIE_MAIRIE = [0.5287308, 49.0090304];

const COL = {
  base: 0xe3ded2, baseBand: 0xcfc8ba, stone: 0xd6d0c4, plaster: 0xf5efe0, beam: 0x4b3326,
  tile: 0x8d4a36, tileDark: 0x6f3a2b, ridge: 0x6a382a, stair: 0xd9d4c8, stairTop: 0xe6e1d6,
  tread: 0xb9a48e, rail: 0x4a4a4a, door: 0xb5813f, glass: 0x4b6f8e, frame: 0xfbf8f0,
  chimney: 0xa85a42, finial: 0x3d3a36, flower: 0xc8323a, leaf: 0x4f7d3a,
};

// outward triangle helper (same idea as the landmark code)
function tri(b, A, Bv, C, ctr, color) {
  const e1 = [Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const m = [(A[0] + Bv[0] + C[0]) / 3 - ctr[0], (A[1] + Bv[1] + C[1]) / 3 - ctr[1], (A[2] + Bv[2] + C[2]) / 3 - ctr[2]];
  if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) { [Bv, C] = [C, Bv]; n = n.map((v) => -v); }
  const L = Math.hypot(...n) || 1; n = n.map((v) => v / L);
  const c = new THREE.Color(color);
  for (const P of [A, Bv, C]) { b.p.push(...P); b.n.push(...n); b.c.push(c.r, c.g, c.b); const d = [P[0] - ctr[0], P[1] - ctr[1], P[2] - ctr[2]], l = Math.hypot(...d) || 1; b.d.push(d[0] / l, d[1] / l, d[2] / l); }
}
function quad3(b, A, Bv, C, D, ctr, color) { tri(b, A, Bv, C, ctr, color); tri(b, A, C, D, ctr, color); }

// flat quad on a wall: axis 'z' (normal ±Z) or 'x' (normal ±X)
function wq(b, w, h, x, y, z, color, axis = 'z', dir = 1) {
  const u = w / 2, v = h / 2;
  if (axis === 'z') { const zz = z; const P = [[x - u * dir, y - v, zz], [x + u * dir, y - v, zz], [x + u * dir, y + v, zz], [x - u * dir, y + v, zz]]; quad3(b, ...P, [x, y, zz - dir], color); }
  else { const P = [[x, y - v, z + u * dir], [x, y - v, z - u * dir], [x, y + v, z - u * dir], [x, y + v, z + u * dir]]; quad3(b, ...P, [x - dir, y, z], color); }
}

// small-paned window: white frame, blue glass, glazing bars
function win(det, x, y, z, w, h, axis, dir, panes = 2) {
  wq(det, w + 0.18, h + 0.18, axis === 'z' ? x : x + dir * 0.03, y, axis === 'z' ? z + dir * 0.03 : z, COL.frame, axis, dir);
  wq(det, w, h, axis === 'z' ? x : x + dir * 0.05, y, axis === 'z' ? z + dir * 0.05 : z, COL.glass, axis, dir);
  for (let k = 1; k < panes; k++) { const o = -w / 2 + (w * k) / panes; wq(det, 0.05, h, axis === 'z' ? x + o : x + dir * 0.06, y, axis === 'z' ? z + dir * 0.06 : z + o, COL.frame, axis, dir); }
  for (const f of [-1 / 6, 1 / 6]) wq(det, w, 0.045, axis === 'z' ? x : x + dir * 0.06, y + f * h, axis === 'z' ? z + dir * 0.06 : z, COL.frame, axis, dir);
}

// hip roof whose ridge follows the rectangle (ridge along X when w >= d)
function hip(b, w, d, h, x, y, z, color, over = 0) {
  w += over * 2; d += over * 2;
  const hw = w / 2, hd = d / 2, sw = w >= d, r = Math.max(0.05, (sw ? w - d : d - w) / 2);
  const P = [[x - hw, y, z - hd], [x + hw, y, z - hd], [x + hw, y, z + hd], [x - hw, y, z + hd],
    sw ? [x - r, y + h, z] : [x, y + h, z - r], sw ? [x + r, y + h, z] : [x, y + h, z + r]];
  const idx = sw ? [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 3, 0, 4, 1, 2, 5] : [1, 2, 5, 1, 5, 4, 3, 0, 4, 3, 4, 5, 0, 1, 4, 2, 3, 5];
  for (let i = 0; i < idx.length; i += 3) tri(b, P[idx[i]], P[idx[i + 1]], P[idx[i + 2]], [x, y + h * 0.3, z], color);
  // underside of the eaves (soffit), visible from below
  quad3(b, [x - hw, y, z - hd], [x + hw, y, z - hd], [x + hw, y, z + hd], [x - hw, y, z + hd], [x, y + 1, z], COL.beam);
  return { r, hw, hd };
}

export function makeBroglieMairie() {
  const b = new B(), det = new B();
  // footprint (BD TOPO, local): main body x -13.0..10.2, z -6.2..6.2; east annex x 10.2..13.0, z -3.8..4.6
  const X0 = -13.0, X1 = 10.2, Z0 = -6.2, Z1 = 6.2;
  const MX = (X0 + X1) / 2, L = X1 - X0, W = Z1 - Z0;
  const BASE = 3.3;        // rendered stone base (raised ground floor)
  const TOP = 6.7;         // top of the timber upper floor / eaves line
  const ROOF = 5.6;        // hip roof height
  const OV = 0.75;         // wide eaves, as on the photos

  // ---- base: rendered stone, slightly battered look via a thin plinth and a string course ----
  b.box(L, BASE + 0.6, W, MX, (BASE - 0.6) / 2, 0, COL.base);
  b.box(L + 0.25, 0.55, W + 0.25, MX, 0.2, 0, COL.stone);
  b.box(L + 0.18, 0.22, W + 0.18, MX, BASE - 0.05, 0, COL.baseBand);   // string course under the timber floor
  // east annex (lower, rendered), its own small roof
  const AX0 = 10.2, AX1 = 13.0, AZ0 = -3.8, AZ1 = 4.6, AMX = (AX0 + AX1) / 2, AMZ = (AZ0 + AZ1) / 2;
  b.box(AX1 - AX0, BASE + 1.9 + 0.6, AZ1 - AZ0, AMX, (BASE + 1.9 - 0.6) / 2, AMZ, COL.base);

  // annex openings (east end, seen by riders coming from the east)
  for (const y of [1.7, 4.0]) win(det, AX1 + 0.01, y, AMZ, 0.8, 1.0, 'x', 1, 2);
  win(det, AMX, 1.7, AZ1 + 0.01, 0.8, 1.0, 'z', 1, 2);
  win(det, AMX, 1.7, AZ0 - 0.01, 0.8, 1.0, 'z', -1, 2);
  // ---- upper floor: plaster + half-timbering, oversailing the base by a little ----
  const J = 0.12;
  b.box(L + 2 * J, TOP - BASE, W + 2 * J, MX, (BASE + TOP) / 2, 0, COL.plaster);

  // timber frame on the four faces of the upper floor
  const beamT = 0.16, off = 0.05;
  const faceZ = (zs) => {
    const z = zs * (W / 2 + J + off), dir = zs;
    for (const y of [BASE + 0.1, (BASE + TOP) / 2 + 0.05, TOP - 0.1]) det.box(L + 2 * J, beamT, 0.08, MX, y, z, COL.beam);
    for (let x = X0; x <= X1 + 0.01; x += 1.15) det.box(beamT, TOP - BASE, 0.08, Math.min(Math.max(x, X0 + 0.08), X1 - 0.08), (BASE + TOP) / 2, z, COL.beam);
    // corner posts a bit wider
    for (const x of [X0 + 0.1, X1 - 0.1]) det.box(0.26, TOP - BASE, 0.09, x, (BASE + TOP) / 2, z, COL.beam);
    void dir;
  };
  const faceX = (xs, z0, z1) => {
    const x = xs * 0 + (xs < 0 ? X0 - J - off : X1 + J + off);
    for (const y of [BASE + 0.1, (BASE + TOP) / 2 + 0.05, TOP - 0.1]) det.box(0.08, beamT, z1 - z0 + 2 * J, x, y, (z0 + z1) / 2, COL.beam);
    for (let z = z0; z <= z1 + 0.01; z += 1.15) det.box(0.08, TOP - BASE, beamT, x, (BASE + TOP) / 2, Math.min(Math.max(z, z0 + 0.08), z1 - 0.08), COL.beam);
  };
  faceZ(1); faceZ(-1); faceX(-1, Z0, Z1);

  // ---- windows ----
  const yU = (BASE + TOP) / 2 + 0.05;        // upper floor windows
  const yB = 1.75;                          // base windows
  // south front (upper): two tall windows either side of the door bay, plus small ones
  for (const x of [-9.2, -5.6, 5.2, 8.4]) win(det, x, yU, Z1 + J + 0.02, 1.25, 1.75, 'z', 1, 3);
  // north back (upper)
  for (const x of [-10.2, -6.8, -3.4, 0, 3.4, 6.8]) win(det, x, yU, -(Z1 + J + 0.02), 1.15, 1.6, 'z', -1, 2);
  // west gable (upper)
  for (const z of [-3.2, 0, 3.2]) win(det, X0 - J - 0.02, yU, z, 1.1, 1.6, 'x', -1, 2);
  // base: small square windows, and a door on the north side (street)
  for (const x of [-10.4, -7.2, -4.0, 4.0, 7.2]) { win(det, x, yB, Z1 + 0.01, 0.8, 0.95, 'z', 1, 2); }
  for (const x of [-10.4, -7.2, -4.0, -0.8, 2.4, 5.6, 8.4]) win(det, x, yB, -(Z1 + 0.01), 0.8, 0.9, 'z', -1, 2);
  for (const z of [-3.0, 3.0]) win(det, X0 - 0.01, yB, z, 0.8, 0.9, 'x', -1, 2);
  // north door in the base
  wq(det, 1.25, 2.3, 0.9, 1.15, -(Z1 + 0.03), COL.frame, 'z', -1);
  wq(det, 1.05, 2.15, 0.9, 1.08, -(Z1 + 0.05), 0x6b4a33, 'z', -1);

  // front door at the top of the perron (south), wood with glass panes
  wq(det, 1.7, 2.55, 0, BASE + 1.28, Z1 + J + 0.03, COL.frame, 'z', 1);
  wq(det, 1.45, 2.4, 0, BASE + 1.2, Z1 + J + 0.05, COL.door, 'z', 1);
  wq(det, 0.05, 2.4, 0, BASE + 1.2, Z1 + J + 0.06, COL.beam, 'z', 1);
  for (const sx of [-0.36, 0.36]) wq(det, 0.5, 0.9, sx, BASE + 1.75, Z1 + J + 0.065, COL.glass, 'z', 1);

  // ---- roof: hipped, brown tiles, wide eaves ----
  hip(b, L + 2 * J, W + 2 * J, ROOF, MX, TOP - 0.05, 0, COL.tile, OV);
  // ridge tiles
  const ridgeLen = (L + 2 * J + 2 * OV) - (W + 2 * J + 2 * OV);
  b.box(ridgeLen + 0.3, 0.18, 0.3, MX, TOP - 0.05 + ROOF + 0.02, 0, COL.ridge);
  // annex roof: lower hip, tucked against the east gable
  hip(b, AX1 - AX0 + 0.6, AZ1 - AZ0 + 0.5, 2.2, AMX + 0.1, BASE + 1.9, AMZ, COL.tile, 0.25);

  // ---- dormers on the south slope (two, seen on the orthophoto) and one on the north ----
  const slopeAt = (dz) => TOP - 0.05 + ROOF * (dz / ((W + 2 * J) / 2 + OV)); // height of roof at distance dz from ridge (approx)
  const dormer = (x, zs) => {
    const dz = 2.6, y0 = slopeAt(dz) - 0.35, z = zs * dz;
    b.box(1.5, 1.8, 2.0, x, y0 + 0.9, z - zs * 0.5, COL.plaster);
    // gablet roof of the dormer, ridge perpendicular to the main ridge
    const g = new B(); g.gable(2.3, 0.75, 1.75, 0, 0, 0, COL.tileDark);
    // rotate gable (ridge along X) to ridge along Z: rebuild as prism manually
    const w2 = 1.95, dpt = 2.4, h2 = 0.8, yy = y0 + 1.8, zc = z - zs * 0.5;
    const P = [[x - w2 / 2, yy, zc - dpt / 2], [x + w2 / 2, yy, zc - dpt / 2], [x + w2 / 2, yy, zc + dpt / 2], [x - w2 / 2, yy, zc + dpt / 2], [x, yy + h2, zc - dpt / 2], [x, yy + h2, zc + dpt / 2]];
    for (const [i, j, k] of [[0, 2, 5], [0, 5, 4], [1, 4, 5], [1, 5, 2], [0, 4, 1], [3, 2, 5], [3, 5, 4] , [2, 3, 0]]) tri(b, P[i], P[j], P[k], [x, yy - 0.5, zc], COL.tileDark);
    void g;
    win(det, x, y0 + 0.9, z + zs * 0.52, 0.75, 1.05, 'z', zs, 2);
    det.box(1.56, 0.12, 0.08, x, y0 + 1.72, z + zs * 0.52, COL.beam);
    // cheeks
    for (const sx of [-0.68, 0.68]) det.box(0.06, 1.3, 1.0, x + sx, y0 + 0.7, z - zs * 0.1, COL.beam);
  };
  dormer(-4.6, 1); dormer(4.2, 1); dormer(-0.3, -1);

  // ---- chimneys and finial ----
  for (const [x, z, hh] of [[-8.6, -1.2, 3.0], [6.9, 0.9, 2.6]]) {
    const yb = TOP - 0.05 + ROOF - 1.6;
    b.box(0.75, hh, 0.7, x, yb + hh / 2, z, COL.chimney);
    b.box(0.95, 0.16, 0.9, x, yb + hh + 0.05, z, COL.baseBand);
    b.box(0.28, 0.45, 0.28, x, yb + hh + 0.32, z, 0x8d4a36);
  }
  b.cyl(0.05, 0.05, 1.1, 6, MX, TOP + ROOF + 0.5, 0, COL.finial);
  b.blob(0.16, MX, TOP + ROOF + 0.35, 0, COL.finial);
  b.cyl(0.035, 0.035, 0.7, 5, MX, TOP + ROOF + 1.1, 0, COL.finial, 0, 0, Math.PI / 2);

  // ---- double perron stair on the south front ----
  // central landing in front of the door; two flights run down sideways (east and west),
  // each between a curved outer parapet and an inner parapet, as on the street photos.
  const LZ1 = Z1 + 2.4;                    // front edge of the landing
  const LD = LZ1 - Z1;
  b.box(3.6, BASE + 0.3, LD, 0, (BASE - 0.3) / 2, Z1 + LD / 2, COL.stair);
  b.box(3.8, 0.1, LD + 0.1, 0, BASE + 0.03, Z1 + LD / 2, COL.stairTop);
  const steps = 14, tread = 0.3, sw = 1.8;
  const zc = Z1 + LD / 2 + 0.05;           // centre line of the flights (along X)
  for (const s of [-1, 1]) {
    for (let k = 0; k < steps; k++) {
      const yTop = BASE * (1 - (k + 1) / steps);
      const x = s * (1.8 + tread * (k + 0.5));
      b.box(tread + 0.02, yTop + 0.3, sw, x, (yTop - 0.3) / 2, zc, k % 2 ? COL.tread : 0xc2ad96);
    }
    // parapets: one sloped wall each side of the flight, top parallel to the steps
    const len = steps * tread, slope = Math.atan2(BASE, len), hyp = Math.hypot(BASE, len);
    for (const side of [-1, 1]) {          // -1 = back (building side), +1 = front (square side)
      const xm = s * (1.8 + len / 2), zz = zc + side * (sw / 2 + 0.17);
      const yMid = BASE / 2 + 0.45 - 0.15;
      b.box(hyp + 0.1, 1.2, 0.34, xm, yMid, zz, COL.stair, 0, 0, -s * slope);
      b.box(hyp + 0.16, 0.1, 0.46, xm, yMid + 0.64, zz, COL.stairTop, 0, 0, -s * slope);
      // end pier at the bottom of the flight
      const xe = s * (1.8 + len + 0.22);
      b.box(0.55, 1.4, 0.55, xe, 0.4, zz, COL.stair);
      b.box(0.7, 0.12, 0.7, xe, 1.14, zz, COL.stairTop);
      b.blob(0.17, xe, 1.36, zz, COL.stone);
    }
    // flower boxes on the front parapet
    for (const t of [0.3, 0.65]) {
      const xm = s * (1.8 + len * t), yTop = BASE * (1 - t) + 0.95, zz = zc + sw / 2 + 0.17;
      b.box(1.1, 0.26, 0.36, xm, yTop + 0.2, zz + 0.05, 0x8a5a3a);
      for (let q = 0; q < 4; q++) b.blob(0.15, xm - 0.4 + q * 0.27, yTop + 0.42, zz + 0.05, q % 2 ? COL.flower : 0xe46a8a);
    }
  }
  // garden bed with shrubs and the stone memorial between the flights, in front of the landing
  const gz = LZ1 + sw / 2 + 0.2;
  b.box(3.2, 0.3, sw + 0.2, 0, 0.05, gz, 0x6f8a45);
  for (const [x, dz, r] of [[-0.85, -0.2, 0.62], [0.85, -0.2, 0.58], [0, 0.45, 0.5]]) b.blob(r, x, 0.15 + r * 0.75, gz + dz, COL.leaf, 0.9, 1);
  for (const [x, dz] of [[-0.4, 0.3], [0.45, -0.55], [1.1, 0.35]]) b.blob(0.13, x, 0.36, gz + dz, COL.flower);
  b.box(0.75, 1.45, 0.22, 0, 0.85, LZ1 + 0.2, 0xd8d3c6);
  b.box(0.9, 0.12, 0.32, 0, 1.62, LZ1 + 0.2, 0xc9c3b6);

  // ---- flag poles on the south front, angled outward ----
  const flags = [[-3.2, 0x1d3f8f], [0, 0xf4f4f0], [3.2, 0xc8282e]];
  for (const [x, col] of flags) {
    const y0 = TOP - 0.35, z0 = Z1 + J + OV * 0.6;
    b.cyl(0.035, 0.035, 2.6, 5, x + Math.sign(x) * 0.45, y0 + 1.0, z0 + 0.75, 0xd8d2c4, -0.62, 0, -Math.sign(x) * 0.25);
    const fx = x + Math.sign(x) * 0.8, fy = y0 + 1.75, fz = z0 + 1.3;
    b.box(0.03, 0.62, 0.95, fx, fy - 0.25, fz + 0.45, col);
  }
  return { b, det, MX, BASE, TOP, Z1, J, OV };
}

// sign boards: "MAIRIE" and "LIBERTÉ ÉGALITÉ FRATERNITÉ", painted on canvas planes
function signTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = '#f6f1e4'; g.fillRect(0, 0, 512, 118);
  g.strokeStyle = '#4b3326'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 110);
  g.fillStyle = '#2b2b2b'; g.font = 'bold 84px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('MAIRIE', 256, 64);
  g.fillStyle = '#f6f1e4'; g.fillRect(0, 126, 512, 62);
  g.lineWidth = 5; g.strokeRect(3, 128, 506, 58);
  g.fillStyle = '#2b2b2b'; g.font = 'bold 40px Georgia, serif';
  g.fillText('LIBERTÉ  ÉGALITÉ  FRATERNITÉ', 256, 158, 490);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// place the model where the generic IGN building stood (same centre, same angle)
export function addBroglieMairie(scene, ign, terrain) {
  const [lon, lat, , , ang] = ign.b.find((r) => Math.abs(r[0] - BROGLIE_MAIRIE[0]) < 1e-6 && Math.abs(r[1] - BROGLIE_MAIRIE[1]) < 1e-6) || [];
  if (lon == null) return null;
  const [x, z] = terrain.toXZ(lon, lat);
  const a = (ang * Math.PI) / 180;
  const { b, det, Z1, J } = makeBroglieMairie();
  // ground: lowest terrain under the footprint, like the other buildings
  const ex = [Math.cos(a), -Math.sin(a)], ez = [Math.sin(a), Math.cos(a)];
  let y = Infinity, yMax = -Infinity;
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const gy = terrain.heightAt(x + ex[0] * u * 13 + ez[0] * v * 6.2, z + ex[1] * u * 13 + ez[1] * v * 6.2); y = Math.min(y, gy); yMax = Math.max(yMax, gy); }
  const base = y + Math.min(yMax - y, 0.8) - 0.15;
  const grp = new THREE.Group(); grp.name = 'broglie-mairie';
  const mk = (bb, outline) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bb.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bb.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(bb.c, 3));
    g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(bb.d, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, toonMat({ vertexColors: true })); m.castShadow = outline; m.receiveShadow = true; grp.add(m);
    if (outline) grp.add(makeOutline(m));
    return bb.tris;
  };
  const tris = mk(b, true) + mk(det, false);
  const sg = new THREE.PlaneGeometry(4.4, 1.65);
  const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: signTexture() }));
  sm.position.set(0, 5.35, Z1 + J + 0.1); grp.add(sm);
  grp.position.set(x, base, z); grp.rotation.y = a;
  scene.add(grp);
  return { x, z, base, tris };
}
