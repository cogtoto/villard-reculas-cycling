// Pornichet ↔ Le Croisic "seaside" pass (v0.5.62).
// Only the scenery changes: the GPX track, its distances and its elevation profile are untouched.
//  1. seasideRasters(): high-tide sea (the bay keeps a wide sandy crescent), a dune / heath strip
//     between the road and the shore (buildings and gardens removed, except in the two ports),
//     distance-to-water raster for the beach slope, recomputed sea field (foam line follows the
//     new shore) and a repainted colour map (dry / wet sand, marram, heath + gorse).
//  2. addSeasideDecor(): instanced dune mounds, marram tufts, sand fences, gorse, beach parasols
//     and waving flags (beach clubs, both ports, pennants on sailing masts). ~10 draw calls.
import * as THREE from 'three';
import { hermitageBeachClear } from './coast-hermitage.js';
import { PORNICHET_HOUSE } from './pornichet-house.js';

// the two ports stay faithful (IGN quays + buildings)
export const PORTS = [
  { name: 'Le Croisic', lat0: 47.2885, lat1: 47.3095, lon0: -2.5275, lon1: -2.4995 },
  { name: 'Le Pouliguen', lat0: 47.2705, lat1: 47.2850, lon0: -2.4335, lon1: -2.4205 },
];
export const inPort = (lat, lon, m = 0) => PORTS.some((p) => lat > p.lat0 - m && lat < p.lat1 + m && lon > p.lon0 - m * 1.5 && lon < p.lon1 + m * 1.5);
// La Baule bay (Pornichet harbour → Le Pouliguen): the long wide crescent
export const inBay = (lat, lon) => lon > -2.4232 && lon < -2.3395 && lat > 47.2525;
// shared clock for the waving flags (main.js copies the sea time into it every frame)
export const SEASIDE_TIME = { value: 0 };

const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy; };
const fbm = (x, y) => vnoise(x, y) * 0.6 + vnoise(x * 2.3 + 17, y * 2.3 - 9) * 0.4;

// two-pass chamfer distance (metres) on an anisotropic grid; D: 0 at sources, big elsewhere
function chamfer(D, nx, ny, ax, ay) {
  const ad = Math.hypot(ax, ay);
  for (let j = 0; j < ny; j++) { const r = j * nx;
    for (let i = 0; i < nx; i++) { const k = r + i; let v = D[k]; if (v === 0) continue;
      if (i > 0 && D[k - 1] + ax < v) v = D[k - 1] + ax;
      if (j > 0) { const u = k - nx; if (D[u] + ay < v) v = D[u] + ay; if (i > 0 && D[u - 1] + ad < v) v = D[u - 1] + ad; if (i < nx - 1 && D[u + 1] + ad < v) v = D[u + 1] + ad; }
      D[k] = v; } }
  for (let j = ny - 1; j >= 0; j--) { const r = j * nx;
    for (let i = nx - 1; i >= 0; i--) { const k = r + i; let v = D[k]; if (v === 0) continue;
      if (i < nx - 1 && D[k + 1] + ax < v) v = D[k + 1] + ax;
      if (j < ny - 1) { const u = k + nx; if (D[u] + ay < v) v = D[u] + ay; if (i > 0 && D[u - 1] + ad < v) v = D[u - 1] + ad; if (i < nx - 1 && D[u + 1] + ad < v) v = D[u + 1] + ad; }
      D[k] = v; } }
}

const DUNE = 10, HEATH = 11;
const isShore = (c) => c === 1 || c === 2 || c === 3 || c === 8;
const convertible = (c) => c === 0 || c === 5 || c === 6 || c === 7 || c === 9;

export function seasideRasters(dem, assets, track) {
  const t0 = performance.now();
  const M = dem.meta, CM = M.cls, cls = assets.cls.data, nx = CM.nx, ny = CM.ny, N = nx * ny;
  const ax = CM.step * 111320 * Math.cos(47.27 * Math.PI / 180), ay = CM.step * 111320;
  const o = track.origin, R = 6371000, kLat = Math.cos((o.lat0 * Math.PI) / 180);
  const toLL = (x, z) => [o.lat0 - (z / R) * 180 / Math.PI, o.lon0 + (x / (R * kLat)) * 180 / Math.PI];
  const toXZ = (lat, lon) => [((lon - o.lon0) * Math.PI / 180) * R * kLat, -((lat - o.lat0) * Math.PI / 180) * R];
  const pix = (x, z) => { const [lat, lon] = toLL(x, z); const i = Math.round((lon - CM.lonW) / CM.step), j = Math.round((CM.latN - lat) / CM.step); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const latOf = (j) => CM.latN - j * CM.step, lonOf = (i) => CM.lonW + i * CM.step;
  const [hx, hz] = toXZ(PORNICHET_HOUSE.lat, PORNICHET_HOUSE.lon);

  // --- (a) distances to dry land and to the open sea
  const dLand = new Float32Array(N), dSea = new Float32Array(N);
  for (let k = 0; k < N; k++) { const c = cls[k]; dLand[k] = isShore(c) ? 1e9 : 0; dSea[k] = c === 1 ? 0 : 1e9; }
  chamfer(dLand, nx, ny, ax, ay); chamfer(dSea, nx, ny, ax, ay);

  // --- (b) high tide: the foreshore beyond a beach width becomes sea
  const tide = new Uint8Array(N); let nTide = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, c = cls[k]; if (c !== 2 && c !== 3) continue;
    if (dSea[k] > 900) continue;
    const lat = latOf(j), lon = lonOf(i), n = fbm(i * ax / 70, j * ay / 70);
    let W;
    if (inPort(lat, lon)) W = 7;
    else if (inBay(lat, lon)) W = c === 2 ? 70 + n * 22 : 14;
    else if (lon > -2.3395 && lat < 47.2525) W = c === 2 ? 42 + n * 12 : 12;     // Bonne Source / Sainte-Marguerite
    else W = c === 2 ? 22 + n * 14 : 8 + n * 10;
    if (dLand[k] > W) { cls[k] = 1; tide[k] = 1; nTide++; }
  }

  // --- (c) seaward dune / heath strip along the road (rays cast to the first shore pixel)
  const pts = track.pts, dense = [];
  for (let i = 0; i < pts.length - 1; i++) { const A = pts[i], B = pts[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z), k = Math.max(1, Math.ceil(L / 3));
    for (let s = 0; s < k; s++) { const t = s / k; dense.push({ x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, tx: (B.x - A.x) / L, tz: (B.z - A.z) / L }); } }
  const CELL = 40, idx = new Map(), key = (cx, cz) => cx * 100003 + cz;
  dense.forEach((p) => { const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); (idx.get(k) || idx.set(k, []).get(k)).push(p); });
  const nearRoad = (x, z) => { const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let b = 1e9;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const l = idx.get(key(cx + a, cz + c)); if (l) for (const p of l) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) b = d; } }
    return Math.sqrt(b); };
  const verge = new Uint8Array(N); // 1 = sandy verge (seaward, 2-7 m off the road)
  const coastal = new Uint8Array(N); // 1 = within ~130 m of the road, outside the ports and the house (recolour grass)
  const markCoastal = (x, z) => { const [la, lo] = toLL(x, z); if (hold(x, z, la, lo)) return;
    for (let a = -130; a <= 130; a += 6) for (let b = -130; b <= 130; b += 6) { if (a * a + b * b > 130 * 130) continue; const k = pix(x + a, z + b); if (k >= 0) coastal[k] = 1; } };
  let nDune = 0, nHeath = 0;
  const hold = (x, z, lat, lon) => inPort(lat, lon) || (x - hx) ** 2 + (z - hz) ** 2 < 130 * 130;
  for (let q = 0; q < dense.length; q += 2) markCoastal(dense[q].x, dense[q].z);
  for (let q = 0; q < dense.length; q++) {
    const p = dense[q];
    for (const s of [1, -1]) {
      const nxv = -p.tz * s, nzv = p.tx * s;
      let E = 0, shore = 0;
      for (let t = 4; t <= 250; t += 2) {
        const x = p.x + nxv * t, z = p.z + nzv * t, k = pix(x, z); if (k < 0) break;
        const c = cls[k];
        if (isShore(c)) { E = t; shore = c; break; }
        if (t > 10 && (t & 7) === 0 && nearRoad(x, z) < Math.min(t * 0.6, 38)) break;   // another road
      }
      if (!E || E > (shore === 3 ? 240 : 210)) continue;
      const to = shore === 3 ? HEATH : DUNE;
      for (let t = 2; t < E; t += 2) {
        const x = p.x + nxv * t, z = p.z + nzv * t, k = pix(x, z); if (k < 0) break;
        const [lat, lon] = toLL(x, z); if (hold(x, z, lat, lon)) break;
        if (t < 7) { if (convertible(cls[k])) verge[k] = 1; continue; }
        if (convertible(cls[k])) { cls[k] = to; if (to === DUNE) nDune++; else nHeath++; }
      }
    }
  }

  // --- (d) distance to water for the beach slope (metres, clamped 0-255)
  const dW = dSea; for (let k = 0; k < N; k++) { const c = cls[k]; dW[k] = c === 1 || c === 8 ? 0 : 1e9; }
  chamfer(dW, nx, ny, ax, ay);
  const bd = new Uint8Array(N); for (let k = 0; k < N; k++) bd[k] = Math.min(255, Math.round(dW[k]));

  // --- (e) sea field (metres from water to dry land /3) on its own grid
  { const SF = CM.seafield, F = assets.field.data, sx = SF.step * 111320 * Math.cos(47.27 * Math.PI / 180), sy = SF.step * 111320, D = new Float32Array(SF.nx * SF.ny);
    for (let j = 0; j < SF.ny; j++) for (let i = 0; i < SF.nx; i++) {
      const lat = SF.latN - j * SF.step, lon = SF.lonW + i * SF.step, ci = Math.round((lon - CM.lonW) / CM.step), cj = Math.round((CM.latN - lat) / CM.step);
      const c = ci < 0 || cj < 0 || ci >= nx || cj >= ny ? 1 : cls[cj * nx + ci];
      D[j * SF.nx + i] = c === 1 || c === 8 ? 1e9 : 0;
    }
    chamfer(D, SF.nx, SF.ny, sx, sy);
    for (let j = 0; j < SF.ny; j++) for (let i = 0; i < SF.nx; i++) {   // the ports and inland water keep their original field
      const k = j * SF.nx + i, lat = SF.latN - j * SF.step, lon = SF.lonW + i * SF.step;
      if (inPort(lat, lon, 0.001)) continue;
      const ci = Math.round((lon - CM.lonW) / CM.step), cj = Math.round((CM.latN - lat) / CM.step);
      if (ci >= 0 && cj >= 0 && ci < nx && cj < ny && cls[cj * nx + ci] === 8) continue;
      F[k] = Math.min(255, Math.round(D[k] / (SF.scale || 3)));
    }
    if (assets.field.needsUpdate !== undefined) assets.field.needsUpdate = true;
  }

  // --- (f) colour map: dry / wet sand, dunes with marram, heath with gorse, sandy verges
  { const C = M.color, img = assets.color.image, W = img.width, H = img.height;
    let cv = img; if (!(img instanceof HTMLCanvasElement)) { cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').drawImage(img, 0, 0); }
    const g = cv.getContext('2d', { willReadFrequently: true }), id = g.getImageData(0, 0, W, H), px = id.data;
    const sx = (C.lonE - C.lonW) / W, sy = (C.latN - C.latS) / H, cpx = sx * 111320 * Math.cos(47.27 * Math.PI / 180), cpy = sy * 111320;
    const mix = (q, r, gg, b, a) => { px[q] += (r - px[q]) * a; px[q + 1] += (gg - px[q + 1]) * a; px[q + 2] += (b - px[q + 2]) * a; };
    for (let j = 0; j < H; j++) { const lat = C.latN - (j + 0.5) * sy, cj = Math.round((CM.latN - lat) / CM.step); if (cj < 0 || cj >= ny) continue;
      for (let i = 0; i < W; i++) {
        const lon = C.lonW + (i + 0.5) * sx, ci = Math.round((lon - CM.lonW) / CM.step); if (ci < 0 || ci >= nx) continue;
        const k = cj * nx + ci, c = cls[k], q = (j * W + i) * 4, X = i * cpx, Y = j * cpy;
        if (tide[k]) { mix(q, 0xb4, 0xa0, 0x7a, 0.85); continue; }                          // wet sand under the high tide
        if (c === 2) { const n = fbm(X / 6, Y / 6), b = bd[k];
          const dry = [0xee + (n - 0.5) * 18, 0xdf + (n - 0.5) * 18, 0xb8 + (n - 0.5) * 20];
          mix(q, dry[0], dry[1], dry[2], 0.82);
          if (b < 10) mix(q, 0xc9, 0xb2, 0x88, 0.75 * (1 - b / 10));                          // wet band along the waterline
          continue; }
        if (c === DUNE) { const n = fbm(X / 7, Y / 7), m = vnoise(X / 1.7 + 30, Y / 1.7);
          // clean warm golden / ivory sand, subtle warm shading (no olive)
          const sh = (n - 0.5) * 14 + (m - 0.5) * 8;
          mix(q, 0xec + sh, 0xdb + sh, 0xb0 + sh * 1.1, 0.9);
          continue; }
        if (c === HEATH) { const n = fbm(X / 6, Y / 6), m = vnoise(X / 1.5, Y / 1.5 + 50);
          // coastal heath: sandy ground (warm golden sand) mottled with fresh coastal green, never olive / khaki
          const sh = (n - 0.5) * 12 + (m - 0.5) * 6;
          if (n > 0.56) { const lum = 0.9 + m * 0.18; mix(q, 0x74 * lum, 0xa8 * lum, 0x56 * lum, 0.85); }   // fresh green patches
          else if (m > 0.86) mix(q, 0xdc, 0xb8, 0x3a, 0.8);                                       // a little gorse in flower
          else mix(q, 0xe4 + sh, 0xd2 + sh, 0xa6 + sh * 1.1, 0.86);                               // warm sand
          continue; }
        if (verge[k]) { const n = fbm(X / 3, Y / 3); mix(q, 0xe6, 0xd5, 0xaa, 0.55 + 0.3 * n); continue; }
        // grassy ground near the road: fresh sea-breeze green instead of the aerial photo's khaki / olive
        if (coastal[k] && c !== 1 && c !== 2 && c !== 3 && c !== 4 && c !== 8 && c !== DUNE) {
          const r0 = px[q], g0 = px[q + 1], b0 = px[q + 2];
          // dry khaki / olive lawn, verge or 'dune grass' (incl. the khaki repaint of the Bonne Source seafront strip)
          const khaki = r0 > 110 && g0 > 110 && g0 > b0 + 22 && r0 > b0 + 18 && r0 > g0 - 28 && r0 < g0 + 22;
          // dull grey-olive strip beside the road (e.g. sea side of the dune stretches): repaint as warm sand
          const greyOlive = r0 > 80 && r0 < 185 && g0 > b0 + 6 && r0 > b0 + 2 && Math.abs(r0 - g0) < 16 && !(r0 > b0 + 40);
          if (greyOlive && !khaki) { const n = fbm(X / 4, Y / 4); mix(q, 0xe6 + (n - 0.5) * 12, 0xd5 + (n - 0.5) * 12, 0xaa + (n - 0.5) * 12, 0.8); }
          else if (khaki || ((c === 6 || c === 9) ? (g0 >= r0 - 10 && g0 > b0 + 8) : (g0 > r0 + 4 && g0 > b0 + 18))) { const n = fbm(X / 5, Y / 5), m = vnoise(X / 1.6, Y / 1.6);
            const lum = 0.86 + n * 0.2 + (m - 0.5) * 0.08;
            mix(q, 0x7c * lum, 0xae * lum, 0x58 * lum, 0.78); }
        }
      } }
    g.putImageData(id, 0, 0);
    assets.color.image = cv; assets.color.needsUpdate = true;
  }

  // v0.5.63: sand mask for the terrain shader (R = blond sand, G = wet band, B = heath sand), built from the
  // recoloured classes at class resolution (~5.6 m/px), so the detail comes from the shader, not the map.
  const mask = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) {
    const c = cls[k], q = k * 4; let s = 0, wet = 0, hs = 0;
    if (tide[k]) { s = 255; wet = 200; }
    else if (c === 2) { s = 255; wet = Math.round(255 * Math.max(0, Math.min(1, (11 - bd[k]) / 9))); }
    else if (c === DUNE) s = 255;
    else if (c === HEATH) { const i = k % nx, j = (k / nx) | 0, X = i * ax, Y = j * ay, n = fbm(X / 6, Y / 6), m = vnoise(X / 1.5, Y / 1.5 + 50);
      hs = (n > 0.56 || m > 0.86) ? 0 : 255; }
    else if (verge[k] && c !== 1 && c !== 8) s = 150;
    mask[q] = s; mask[q + 1] = wet; mask[q + 2] = hs; mask[q + 3] = 255;
  }
  const [mx0, mz0] = toXZ(CM.latN + CM.step / 2, CM.lonW - CM.step / 2), [mx1, mz1] = toXZ(CM.latN + CM.step / 2 - ny * CM.step, CM.lonW - CM.step / 2 + nx * CM.step);
  const maskTex = new THREE.DataTexture(mask, nx, ny, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTex.magFilter = maskTex.minFilter = THREE.LinearFilter; maskTex.needsUpdate = true;
  const maskRect = [mx0, mz0, mx1 - mx0, mz1 - mz0];
  // v0.5.63: pale luminous blond-yellow sand (mockup iteration 5): lift the painted sand toward #F7E7A8 tones
  { const img = assets.color.image, W = img.width, H = img.height, g = img.getContext('2d', { willReadFrequently: true }), id = g.getImageData(0, 0, W, H), px = id.data;
    const C = M.color, sx = (C.lonE - C.lonW) / W, sy = (C.latN - C.latS) / H;
    for (let j = 0; j < H; j++) { const lat = C.latN - (j + 0.5) * sy, cj = Math.round((CM.latN - lat) / CM.step); if (cj < 0 || cj >= ny) continue;
      for (let i = 0; i < W; i++) {
        const lon = C.lonW + (i + 0.5) * sx, ci = Math.round((lon - CM.lonW) / CM.step); if (ci < 0 || ci >= nx) continue;
        const k = cj * nx + ci, q = (j * W + i) * 4, a = Math.max(mask[k * 4], mask[k * 4 + 2]) / 255 * 0.9; if (a <= 0) continue;
        const wet = mask[k * 4 + 1] / 255;
        const tr = 244 - wet * 26, tg = 218 - wet * 26, tb = 158 - wet * 20;   // warm sunlit golden coastal sand / darker wet tide band
        px[q] += (tr - px[q]) * a; px[q + 1] += (tg - px[q + 1]) * a; px[q + 2] += (tb - px[q + 2]) * a;
      } }
    g.putImageData(id, 0, 0); assets.color.needsUpdate = true; }

  assets.seaside = { bd, verge, tide, DUNE, HEATH, pix, maskTex, maskRect, stats: { tide: nTide, dune: nDune, heath: nHeath } };
  console.log('Seaside rasters', (performance.now() - t0).toFixed(0) + 'ms', 'tide px', nTide, 'dune px', nDune, 'heath px', nHeath);
  return assets.seaside;
}

// ---------------------------------------------------------------- decor
function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// instanced meshes per ~1.2 km square, hidden beyond `far` (update every few frames)
function chunks(scene, geo, mat, items, fill, far, cat, list, C = 1200) {
  const groups = new Map();
  for (const it of items) { const k = `${Math.floor(it.x / C)},${Math.floor(it.z / C)}`; (groups.get(k) || groups.set(k, []).get(k)).push(it); }
  const m = new THREE.Matrix4(), col = new THREE.Color();
  for (const [k, g] of groups) {
    const im = new THREE.InstancedMesh(geo, mat, g.length);
    g.forEach((it, i) => fill(m, col, it, i, im));
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); im.castShadow = false; im.receiveShadow = false; im.userData.cat = cat; scene.add(im);
    const [a, b] = k.split(',').map(Number); list.push({ im, cx: (a + 0.5) * C, cz: (b + 0.5) * C, far: far + C * 0.72 });
  }
}

function colorGeo(geo, f) { const P = geo.attributes.position, c = new Float32Array(P.count * 3), o = new THREE.Color();
  for (let i = 0; i < P.count; i++) { f(P.getX(i), P.getY(i), P.getZ(i), o); c[i * 3] = o.r; c[i * 3 + 1] = o.g; c[i * 3 + 2] = o.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; }

const GRASS_MODE = 'A'; // natural arching Atlantic marram grass (oyats) alpha-card tussocks
function grassCardTexture(mode) {
  let sd = mode === 'A' ? 97 : 211; const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  // transparent mid-sage fill prevents dark mipmap halos
  g.fillStyle = 'rgba(116,134,84,0)'; g.fillRect(0, 0, W, H);
  // fanning cluster of slender arching marram blades (oyats): olive/sage base -> sun-bleached straw tips
  const n = 46;
  for (let k = 0; k < n; k++) {
    const u = (k / (n - 1)) * 2 - 1 + (r() - 0.5) * 0.16; // -1..+1 fan angle
    const x0 = W * (0.5 + u * 0.18 + (r() - 0.5) * 0.06), y0 = H;
    const h = H * (0.42 + (1 - Math.abs(u) * 0.35) * 0.42 + (r() - 0.5) * 0.18);
    const fan = u * (58 + r() * 34) + 12; // gentle outward arch + slight sea-breeze lean
    const droop = 0.22 + Math.abs(u) * 0.28 + r() * 0.15;
    const wBase = 2.0 + r() * 1.5;
    const tipX = Math.max(4, Math.min(W - 4, x0 + fan * (1 + droop * 0.45)));
    const tipY = Math.max(8, y0 - h * (1 - droop * 0.38));
    const cx = x0 + fan * 0.45, cy = y0 - h * 0.88;
    const dry = r() < 0.38;
    const grad = g.createLinearGradient(0, y0, 0, tipY);
    grad.addColorStop(0, '#465e36');
    grad.addColorStop(0.32, dry ? '#7c8754' : '#5e7a45');
    grad.addColorStop(0.72, dry ? '#b2a978' : '#8fa16c');
    grad.addColorStop(1, dry ? '#d8cca0' : '#bab282');
    g.fillStyle = grad; g.beginPath();
    g.moveTo(x0 - wBase, y0);
    g.quadraticCurveTo(cx - wBase * 0.45, cy, tipX, tipY);
    g.quadraticCurveTo(cx + wBase * 0.45, cy, x0 + wBase, y0);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.premultiplyAlpha = false; return t;
}
function tuftGeometry(mode = GRASS_MODE) { // 3 gently tilted crossed cards = 6 tris (full organic tussock from every angle)
  const parts = [], nCards = 3, w = 1.28, h = 0.78;
  for (let k = 0; k < nCards; k++) {
    const p = new THREE.PlaneGeometry(w, h);
    p.translate(0, h / 2 - 0.06, 0);
    p.rotateX(0.12);
    p.rotateY(k * Math.PI / nCards + 0.3);
    parts.push(p.toNonIndexed());
  }
  const P = [], U = [], N = [];
  for (const p of parts) { const a = p.attributes.position, u = p.attributes.uv; for (let i = 0; i < a.count; i++) { P.push(a.getX(i), a.getY(i), a.getZ(i)); U.push(u.getX(i), u.getY(i)); N.push(0, 1, 0); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return geo;
}

function gorseCardTexture() { // low wind-sculpted coastal gorse (ajoncs) & heath: ragged olive sprigs + delicate golden blossom tips
  let sd = 517; const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  g.fillStyle = 'rgba(78,98,52,0)'; g.fillRect(0, 0, W, H);
  // 1) low spreading woody/olive-green gorse sprigs radiating in an irregular organic cushion (wider than tall)
  const sprigs = 72;
  for (let k = 0; k < sprigs; k++) {
    const u = (k / (sprigs - 1)) * 2 - 1 + (r() - 0.5) * 0.18;
    const x0 = W * (0.5 + u * 0.24 + (r() - 0.5) * 0.08), y0 = H * (0.96 - r() * 0.08);
    // irregular wind-sculpted dome envelope (asymmetric, ragged edges)
    const env = Math.max(0.18, 1 - u * u * 0.72) * (0.62 + r() * 0.44);
    const len = H * 0.56 * env;
    const ang = -Math.PI / 2 + u * 1.18 + (r() - 0.5) * 0.35 + 0.1;
    const tx = Math.max(6, Math.min(W - 6, x0 + Math.cos(ang) * len * 1.15));
    const ty = Math.max(18, Math.min(H - 6, y0 + Math.sin(ang) * len));
    const w = 3.2 + r() * 3.4;
    const shade = r();
    g.strokeStyle = shade < 0.33 ? '#3b522a' : shade < 0.7 ? '#4e6a37' : '#658046';
    g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + tx) * 0.5 + (r() - 0.5) * 14, (y0 + ty) * 0.5 - 8, tx, ty); g.stroke();
    // small side thorns / fine foliage tufts along the sprig
    for (let s = 0; s < 3; s++) {
      const f = 0.45 + s * 0.24;
      const px = x0 + (tx - x0) * f + (r() - 0.5) * 8, py = y0 + (ty - y0) * f + (r() - 0.5) * 6;
      g.fillStyle = s === 2 ? '#6f894b' : '#4a6434';
      g.beginPath(); g.ellipse(px, py, 4.5 + r() * 4.5, 2.5 + r() * 2.5, ang + (r() - 0.5) * 0.8, 0, Math.PI * 2); g.fill();
    }
    // delicate golden-yellow gorse blossom clusters near outer/upper tips
    if (r() < 0.48 && ty < H * 0.76) {
      const nb = 2 + Math.floor(r() * 3);
      for (let b = 0; b < nb; b++) {
        const bx = tx + (r() - 0.5) * 14, by = ty + (r() - 0.5) * 10;
        g.fillStyle = r() < 0.55 ? '#e4b830' : '#f1ce54';
        g.beginPath(); g.arc(bx, by, 2.2 + r() * 2.1, 0, Math.PI * 2); g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.premultiplyAlpha = false; return t;
}
function gorseCardGeometry() { // 4 organic cards (3 tilted radiating + 1 low angled canopy) = 8 tris (down from 20-tri icosahedron)
  const parts = [], w = 1.55, h = 0.72;
  for (let k = 0; k < 3; k++) {
    const p = new THREE.PlaneGeometry(w, h);
    p.translate(0, h / 2 - 0.08, 0);
    p.rotateX(0.18);
    p.rotateY(k * Math.PI / 3 + 0.25);
    parts.push(p.toNonIndexed());
  }
  const cap = new THREE.PlaneGeometry(w * 0.85, w * 0.78);
  cap.rotateX(-Math.PI / 2 + 0.22);
  cap.translate(0, h * 0.34, 0);
  parts.push(cap.toNonIndexed());
  const P = [], U = [], N = [];
  for (const p of parts) { const a = p.attributes.position, u = p.attributes.uv; for (let i = 0; i < a.count; i++) { P.push(a.getX(i), a.getY(i), a.getZ(i)); U.push(u.getX(i), u.getY(i)); N.push(0, 1, 0); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return geo;
}

function fenceTexture() { // ganivelle: chestnut slats between two wires
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  for (let i = 0; i < 32; i++) { const x = i * 8 + 1, top = 2 + ((i * 7) % 5); g.fillStyle = i % 3 ? '#8a6a48' : '#7a5c3e'; g.fillRect(x, top, 4, 64 - top); g.fillStyle = '#a5845e'; g.fillRect(x, top, 1, 64 - top); }
  g.fillStyle = '#5d5a54'; g.fillRect(0, 16, 256, 2); g.fillRect(0, 46, 256, 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 2; return t;
}

function flagAtlas() { // 4 × 2 designs, hoist on the left
  const W = 512, H = 256, cw = 128, ch = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  const cell = (i, f) => { const x = (i % 4) * cw, y = Math.floor(i / 4) * ch; g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip(); g.translate(x, y); f(g); g.restore(); };
  cell(0, (g) => { g.fillStyle = '#1d3f8f'; g.fillRect(0, 0, 43, 128); g.fillStyle = '#f7f7f2'; g.fillRect(43, 0, 42, 128); g.fillStyle = '#d4242e'; g.fillRect(85, 0, 43, 128); });           // tricolour
  cell(1, (g) => { for (let s = 0; s < 9; s++) { g.fillStyle = s % 2 ? '#f7f7f2' : '#151515'; g.fillRect(0, s * 128 / 9, 128, 128 / 9 + 1); }                                               // Gwenn-ha-Du
    g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, 58, 71); g.fillStyle = '#151515'; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const x = 10 + a * 18 + (b % 2) * 9, y = 12 + b * 20; g.fillRect(x - 2, y - 4, 4, 9); g.fillRect(x - 4, y - 2, 8, 3); } });
  cell(2, (g) => { g.fillStyle = '#1f4aa8'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#ffd21f'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.arc(64 + Math.cos(a) * 36, 64 + Math.sin(a) * 36, 5, 0, 7); g.fill(); } }); // EU
  cell(3, (g) => { g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#1e5fb4'; g.fillRect(0, 0, 128, 40); g.fillRect(0, 88, 128, 40); g.fillStyle = '#e03a2f'; g.beginPath(); g.moveTo(0, 0); g.lineTo(54, 64); g.lineTo(0, 128); g.fill(); }); // beach club
  cell(4, (g) => { g.fillStyle = '#ffcc1f'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#e8452c'; g.beginPath(); g.moveTo(0, 128); g.lineTo(128, 0); g.lineTo(128, 128); g.fill(); });          // club yellow / red
  cell(5, (g) => { g.fillStyle = '#2fa34a'; g.fillRect(0, 0, 128, 128); });                                                                                                     // lifeguard green
  cell(6, (g) => { g.fillStyle = '#d8262e'; g.beginPath(); g.moveTo(0, 8); g.lineTo(128, 64); g.lineTo(0, 120); g.fill(); g.fillStyle = '#f7f7f2'; g.fillRect(0, 50, 60, 28); });        // pennant
  cell(7, (g) => { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { g.fillStyle = (a + b) % 2 ? '#f7f7f2' : '#1e5fb4'; g.fillRect(a * 32, b * 32, 32, 32); } });               // signal flag
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return t;
}

function flagMaterial() {
  const mat = new THREE.MeshLambertMaterial({ map: flagAtlas(), side: THREE.DoubleSide, alphaTest: 0.5 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SEASIDE_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec2 aFlag;')
      .replace('#include <beginnormal_vertex>', `
        float fu = clamp(position.x, 0.0, 1.0), fph = aFlag.y + position.y * 0.6;
        float fw = sin(fu * 6.0 - uTime * 8.0 + fph) * 0.13 * fu + sin(fu * 13.0 - uTime * 13.0 + fph * 1.7) * 0.035 * fu;
        float fd = cos(fu * 6.0 - uTime * 8.0 + fph) * 0.78 * fu + 0.13 * sin(fu * 6.0 - uTime * 8.0 + fph);
        vec3 objectNormal = normalize(vec3(-fd, 0.0, 1.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); transformed.z += fw; transformed.y -= fu * fu * 0.05; transformed.x -= abs(fw) * 0.25;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = (vMapUv + vec2(mod(aFlag.x, 4.0), 1.0 - floor(aFlag.x / 4.0))) / vec2(4.0, 2.0);');
  };
  return mat;
}

export function addSeasideDecor(scene, track, T, town) {
  const t0 = performance.now(), rnd = mulberry(46021), SEA = T.SEA;
  const list = [], counts = {};
  const pts = track.pts, dense = [];
  for (let i = 0; i < pts.length - 1; i++) { const A = pts[i], B = pts[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z), k = Math.max(1, Math.ceil(L / 6));
    for (let s = 0; s < k; s++) { const t = s / k; dense.push({ x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, tx: (B.x - A.x) / L, tz: (B.z - A.z) / L }); } }
  const free = (x, z, r) => T.distNear(x, z, 60) > r;
  const occ = new Set(), oKey = (x, z, g) => `${Math.floor(x / g)},${Math.floor(z / g)}`;
  const mounds = [], tufts = [], fences = [], gorse = [], parasols = [], flags = [], poles = [];
  const WIND = Math.atan2(0.45, 1);   // wind from the WSW: flags stream towards the ENE (+x, -z)
  const addFlag = (x, y, z, h, design, size = 1) => {
    poles.push({ x, y, z, h });
    flags.push({ x, y: y + h - 0.95 * size, z, design, size, ang: WIND + (rnd() - 0.5) * 0.35, ph: rnd() * 6.28 });
  };

  // ---- walk the seaward strips
  for (let q = 0; q < dense.length; q++) {
    const p = dense[q];
    for (const s of [1, -1]) {
      const nx = -p.tz * s, nz = p.tx * s;
      let front = 0, kind = 0, shore = 0;
      for (let t = 8; t <= 252; t += 3) { const c = T.classAt(p.x + nx * t, p.z + nz * t);
        if (c === DUNE || c === HEATH) { kind = kind || c; front = t; continue; }
        if (c === 1 || c === 2 || c === 3 || c === 8) shore = c;
        break; }
      if (!kind) continue;
      for (let t = 9; t < front; t += 3) {
        const j = (rnd() - 0.5) * 5, x = p.x + nx * t + p.tx * j, z = p.z + nz * t + p.tz * j, c = T.classAt(x, z);
        if (c !== DUNE && c !== HEATH) continue;
        if (hermitageBeachClear(T, x, z)) continue;
        const r = rnd();
        if (c === DUNE) {
          if (r < 0.06 && t > 12 && t < front - 4 && !occ.has(oKey(x, z, 12))) {
            const len = 14 + rnd() * 16, wid = 7 + rnd() * 5, h = Math.min(2.4, 0.7 + (t - 10) * 0.03 + rnd() * 1.0);
            if (free(x, z, 8.5 + wid / 2) && free(x + p.tx * len / 2, z + p.tz * len / 2, 9) && free(x - p.tx * len / 2, z - p.tz * len / 2, 9)) {
              occ.add(oKey(x, z, 12)); mounds.push({ x, z, y: T.heightAt(x, z) - 0.35 * h, len, wid, h, ang: Math.atan2(-p.tz, p.tx) + (rnd() - 0.5) * 0.5, tone: rnd() });
              for (let k = 0; k < 7; k++) { const a = rnd() * 6.283, u = Math.sqrt(rnd()) * 0.8, lx = Math.cos(a) * u, lz = Math.sin(a) * u, ca = Math.cos(mounds.at(-1).ang), sa = Math.sin(mounds.at(-1).ang);
                const ox = lx * len / 2 * ca + lz * wid / 2 * sa, oz = -lx * len / 2 * sa + lz * wid / 2 * ca, hh = mounds.at(-1).y + h * Math.sqrt(Math.max(0, 1 - u * u)) - 0.1;
                tufts.push({ x: x + ox, z: z + oz, y: hh, s: 0.9 + rnd() * 0.7, a: rnd() * 6.28, tone: rnd() }); }
            }
          } else if (r < 0.23 && free(x, z, 5.8)) {
            const y0 = T.heightAt(x, z), pk = T.assets.seaside?.pix(x, z), dw = pk >= 0 ? T.assets.seaside.bd[pk] : 99;
            if (y0 >= SEA + 1.5 && dw >= 8 && t < front - 3) tufts.push({ x, z, y: y0 - 0.06, s: 0.85 + rnd() * 0.75, a: rnd() * 6.28, tone: rnd() });
          }
        } else if (r < 0.15 && free(x, z, 6.0)) {
          // Coastal heath: keep vegetation well back on upper dune crest / grassy verge / cliff shoulder (never on bare lower beach sand near the surf!)
          const y0 = T.heightAt(x, z), pk = T.assets.seaside?.pix(x, z), dw = pk >= 0 ? T.assets.seaside.bd[pk] : 99;
          if (y0 >= SEA + 2.2 && dw >= 11 && t < front - 5) {
            if (rnd() < 0.58) tufts.push({ x, z, y: y0 - 0.06, s: 0.85 + rnd() * 0.75, a: rnd() * 6.28, tone: rnd() });
            else gorse.push({ x, z, y: y0 - 0.06, s: 0.62 + rnd() * 0.52, a: rnd() * 6.28, bloom: rnd() < 0.45 });
          }
        }
      }
      // sand fence along the dune front (sandy shore only), every second sample
      if (kind === DUNE && shore !== 3 && front > 14 && (q & 1) === 0) {
        const x = p.x + nx * (front - 1.5), z = p.z + nz * (front - 1.5);
        if (free(x, z, 8) && !occ.has(oKey(x, z, 6)) && !hermitageBeachClear(T, x, z)) { occ.add(oKey(x, z, 6)); fences.push({ x, z, y: T.heightAt(x, z) - 0.15, ang: Math.atan2(-p.tz, p.tx) }); }
      }
    }
  }

  // ---- bay: parasol groups + beach-club flags on the wide dry sand; lifeguard flags on the other beaches
  const clubCell = new Set();
  for (let q = 0; q < dense.length; q += 3) {
    const p = dense[q], [lat, lon] = T.toLL(p.x, p.z);
    if (inPort(lat, lon, 0.002)) continue;
    const bay = inBay(lat, lon);
    for (const s of [1, -1]) {
      const nx = -p.tz * s, nz = p.tx * s;
      let E = 0; for (let t = 6; t <= 160; t += 2) { const c = T.classAt(p.x + nx * t, p.z + nz * t); if (c === 2) { E = t; break; } if (c === 1 || c === 3) break; }
      if (!E) continue;
      let wet = 0; for (let t = E; t <= E + 140; t += 2) { const c = T.classAt(p.x + nx * t, p.z + nz * t); if (c !== 2) { wet = t; break; } }
      const width = wet - E; if (width < 18) continue;
      const ck = oKey(p.x, p.z, bay ? 380 : 700); if (clubCell.has(ck)) continue;
      if (hash01(p.x, p.z) > (bay ? 0.85 : 0.6)) continue;
      clubCell.add(ck);
      const fx = p.x + nx * (E + 5), fz = p.z + nz * (E + 5);
      if (!free(fx, fz, 7)) continue;
      const y = T.heightAt(fx, fz);
      if (bay) { [3, 0, 4].forEach((d, k) => addFlag(fx + p.tx * (k - 1) * 2.6, y, fz + p.tz * (k - 1) * 2.6, 6.2 - Math.abs(k - 1) * 0.6, d, 1.0)); counts.clubs = (counts.clubs || 0) + 1; }
      else { addFlag(fx, y, fz, 5.2, 5, 0.85); counts.lifeguard = (counts.lifeguard || 0) + 1; }
      // parasols: a loose group further down the beach
      const n = bay ? 7 + Math.floor(rnd() * 7) : 3 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) { const tt = E + 12 + rnd() * Math.max(6, width - 22), aa = (rnd() - 0.5) * 70, x = p.x + nx * tt + p.tx * aa, z = p.z + nz * tt + p.tz * aa;
        if (T.classAt(x, z) !== 2 || !free(x, z, 8) || hermitageBeachClear(T, x, z)) continue;
        parasols.push({ x, z, y: T.heightAt(x, z), tilt: (rnd() - 0.5) * 0.3, a: rnd() * 6.28, col: [0xe8452c, 0x1e5fb4, 0xffcc1f, 0xf7f7f2, 0x2fa38a, 0xef7fa0][Math.floor(rnd() * 6)] }); }
    }
  }
  // beach huts rows get a flag at one end
  const hutCell = new Set();
  for (const h of town?.huts || []) { const k = oKey(h.x, h.z, 160); if (hutCell.has(k)) continue; hutCell.add(k); if (free(h.x + 2, h.z + 2, 6)) addFlag(h.x + 2, h.y + 0.1, h.z + 2, 5.5, rnd() < 0.5 ? 1 : 0, 0.8); }

  // ---- the two ports: flags along the quays (tricolour, Breton, EU, signal) + pennants on sailing masts
  const portFlags = { 'Le Croisic': 0, 'Le Pouliguen': 0 }, pCell = new Set();
  for (const ln of T.assets.features?.lines || []) {
    if (ln.n !== 'Q') continue;
    for (let i = 0; i < ln.pts.length - 1; i++) {
      const [la0, lo0] = ln.pts[i], [la1, lo1] = ln.pts[i + 1], port = PORTS.find((P) => la0 > P.lat0 && la0 < P.lat1 && lo0 > P.lon0 && lo0 < P.lon1); if (!port) continue;
      const [ax, az] = T.toXZ(la0, lo0), [bx, bz] = T.toXZ(la1, lo1), L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
      for (let t = 0; t < L; t += 6) {
        const x0 = ax + (bx - ax) * t / L, z0 = az + (bz - az) * t / L, ck = oKey(x0, z0, 55); if (pCell.has(ck)) continue;
        const ex = -(bz - az) / L, ez = (bx - ax) / L; let x = 0, z = 0, ok = false;
        for (const sg of [1, -1]) { const cx = x0 + ex * sg * 1.6, cz = z0 + ez * sg * 1.6, c = T.classAt(cx, cz), c2 = T.classAt(x0 - ex * sg * 4, z0 - ez * sg * 4); if (c !== 1 && c !== 8 && (c2 === 1 || c2 === 8)) { x = cx; z = cz; ok = true; break; } }
        if (!ok || !free(x, z, 5) || T._onBuilding?.(x, z)) continue;
        pCell.add(ck); portFlags[port.name]++;
        const d = [0, 1, 0, 2, 7, 1][portFlags[port.name] % 6];
        addFlag(x, T.heightAt(x, z), z, 7.5, d, 1.0);
      }
    }
  }
  let pennants = 0;
  for (const b of town?.boats || []) { if (!b.sail) continue;
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), mx = b.x + 0.05 * b.L * ca, mz = b.z - 0.05 * b.L * sa, top = SEA + 0.02 + 1.44 * b.L;
    flags.push({ x: mx, y: top - 0.42, z: mz, design: 6, size: 0.45, ang: WIND + (rnd() - 0.5) * 0.3, ph: rnd() * 6.28 }); pennants++; }

  // ---- meshes
  const sandMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const moundGeo = colorGeo(new THREE.SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), (x, y, z, o) => o.setRGB(0.86, 0.78, 0.46).lerp(new THREE.Color(0.97, 0.90, 0.58), Math.min(1, Math.max(0, (y - 0.35) / 0.5)) * 0.8));
  { const P = moundGeo.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i); const w = 1 + (hash01(Math.round(x * 9), Math.round(z * 9)) - 0.5) * 0.18 * y; P.setXYZ(i, x * w, y * (0.85 + 0.3 * hash01(Math.round(z * 7), Math.round(x * 7))), z * w); } moundGeo.computeVertexNormals(); }
  chunks(scene, moundGeo, sandMat, mounds, (m, c, it, i, im) => { m.compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.ang), new THREE.Vector3(it.len / 2, it.h, it.wid / 2)); im.setMatrixAt(i, m); im.setColorAt(i, c.setRGB(0.96 + it.tone * 0.06, 0.97 + it.tone * 0.03, 0.95)); }, 1100, 'veg', list, 800);
  const tuftMat = new THREE.MeshLambertMaterial({ map: grassCardTexture(GRASS_MODE), alphaTest: 0.45, side: THREE.DoubleSide });
  const tuftGeo = tuftGeometry();
  chunks(scene, tuftGeo, tuftMat, tufts, (m, c, it, i, im) => { m.compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.a), new THREE.Vector3(it.s, it.s * (0.9 + it.tone * 0.4), it.s)); im.setMatrixAt(i, m); im.setColorAt(i, c.setRGB(0.92 + it.tone * 0.12, 0.95 + it.tone * 0.08, 0.9)); }, 240, 'veg', list, 550);
  const fenceGeo = new THREE.PlaneGeometry(6.2, 1.15); fenceGeo.translate(0, 0.575, 0);
  const fenceMat = new THREE.MeshLambertMaterial({ map: fenceTexture(), side: THREE.DoubleSide, alphaTest: 0.5 });
  chunks(scene, fenceGeo, fenceMat, fences, (m, c, it, i, im) => { m.compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.ang), new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m); }, 700, 'veg', list);
  const gorseMat = new THREE.MeshLambertMaterial({ map: gorseCardTexture(), alphaTest: 0.42, side: THREE.DoubleSide });
  const gorseGeo = gorseCardGeometry();
  chunks(scene, gorseGeo, gorseMat, gorse, (m, c, it, i, im) => {
    m.compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.a), new THREE.Vector3(it.s * 1.1, it.s * 0.85, it.s * 1.1));
    im.setMatrixAt(i, m);
    im.setColorAt(i, it.bloom ? c.setRGB(1.04, 1.0, 0.86) : c.setRGB(0.82 + (i % 4) * 0.04, 0.90 + (i % 3) * 0.03, 0.78));
  }, 600, 'veg', list);
  // parasol: pole + 8-sided canopy (merged, vertex colours: white pole, canopy tinted by instance colour)
  const pole = new THREE.CylinderGeometry(0.03, 0.03, 2.1, 4).translate(0, 1.05, 0), canopy = new THREE.ConeGeometry(1.15, 0.45, 8, 1, true).translate(0, 2.15, 0);
  const pg = mergeTwo(colorGeo(pole, (x, y, z, o) => o.setRGB(0.55, 0.55, 0.55)), colorGeo(canopy, (x, y, z, o) => o.setRGB(1, 1, 1)));
  const parMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  chunks(scene, pg, parMat, parasols, (m, c, it, i, im) => { m.compose(new THREE.Vector3(it.x, it.y - 0.1, it.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(it.tilt, it.a, 0)), new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m); im.setColorAt(i, c.setHex(it.col)); }, 900, 'veg', list);
  // flags + poles: one draw call each (~a few hundred instances)
  const poleGeo = new THREE.CylinderGeometry(0.045, 0.07, 1, 5).translate(0, 0.5, 0);
  const poleMesh = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0xf2f2ee }), Math.max(1, poles.length));
  const m4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  poles.forEach((p, i) => poleMesh.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y - 0.2, p.z), Q.identity(), new THREE.Vector3(1, p.h + 0.2, 1))));
  poleMesh.count = poles.length; poleMesh.computeBoundingSphere(); poleMesh.userData.cat = 'town'; scene.add(poleMesh);
  const flagGeo = new THREE.PlaneGeometry(1, 0.66, 8, 2).translate(0.5, 0.33, 0);
  const aFlag = new Float32Array(Math.max(1, flags.length) * 2); flags.forEach((f, i) => { aFlag[i * 2] = f.design; aFlag[i * 2 + 1] = f.ph; });
  flagGeo.setAttribute('aFlag', new THREE.InstancedBufferAttribute(aFlag, 2));
  const flagMesh = new THREE.InstancedMesh(flagGeo, flagMaterial(), Math.max(1, flags.length));
  flags.forEach((f, i) => flagMesh.setMatrixAt(i, m4.compose(new THREE.Vector3(f.x, f.y, f.z), Q.setFromAxisAngle(UP, f.ang), new THREE.Vector3(1.5 * f.size, 1.5 * f.size, 1.5 * f.size))));
  flagMesh.count = flags.length; flagMesh.computeBoundingSphere(); flagMesh.frustumCulled = false; flagMesh.userData.cat = 'town'; scene.add(flagMesh);

  const update = (cam) => { if (!cam) return; for (const c of list) c.im.visible = (cam.position.x - c.cx) ** 2 + (cam.position.z - c.cz) ** 2 < c.far * c.far; };
  const res = { mounds: mounds.length, tufts: tufts.length, fences: fences.length, gorse: gorse.length, parasols: parasols.length, flags: flags.length, poles: poles.length, pennants, portFlags, ...counts, meshes: list.length + 2, ms: Math.round(performance.now() - t0) };
  console.log('Seaside decor:', JSON.stringify(res));
  return { update, ...res, debug: { flags, poles, mounds, parasols } };
}

function hash01(x, y) { return h2(x * 0.0137, y * 0.0219); }
function mergeTwo(a, b) {
  const A = a.index ? a.toNonIndexed() : a, B = b.index ? b.toNonIndexed() : b, g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const x = A.attributes[k], y = B.attributes[k], arr = new Float32Array(x.array.length + y.array.length); arr.set(x.array); arr.set(y.array, x.array.length); g.setAttribute(k, new THREE.BufferAttribute(arr, x.itemSize)); }
  return g;
}
