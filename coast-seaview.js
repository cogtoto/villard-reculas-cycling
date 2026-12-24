// Plage de Bonne Source / Boulevard des Océanides (Pornichet → La Baule bay): bring the beach
// and the sea closer to the road so the seascape reads from the ride camera, and dress the
// cleared ground with light, instanced coastal vegetation.
//
// Real geometry (IGN ortho + BD TOPO classes): the road runs ~50 m from the dry sand and
// ~110–150 m from the water, with one row of seafront houses in between (removed in
// coast-town via bonneSourceMask). warpSeafront() slides everything seaward of the road
// (terrain classes, DEM, sea-distance field, rock mask, colour map) landward by up to
// SHIFT m, with smooth ramps, so the sand starts ~10–15 m from the road and the sea ~70 m.
import * as THREE from 'three';

export const BONNE_SOURCE = [[47.246608,-2.320617],[47.246904,-2.321178],[47.247200,-2.321748],[47.247484,-2.322290],[47.247750,-2.322762],[47.247941,-2.323099],[47.248152,-2.323507],[47.248388,-2.323937],[47.248590,-2.324371],[47.248773,-2.324862],[47.248966,-2.325392],[47.249140,-2.325937],[47.249349,-2.326524],[47.249597,-2.327134],[47.249817,-2.327737],[47.250001,-2.328269],[47.250191,-2.328759],[47.250382,-2.329289],[47.250571,-2.329811],[47.250788,-2.330290],[47.251030,-2.330747],[47.251278,-2.331225],[47.251538,-2.331701],[47.251792,-2.332194],[47.252046,-2.332680],[47.252295,-2.333153],[47.252543,-2.333621],[47.252789,-2.334090],[47.253040,-2.334559],[47.253285,-2.335036],[47.253537,-2.335513],[47.253783,-2.335971],[47.254011,-2.336449],[47.254268,-2.336914],[47.254546,-2.337355]];

const LAT0 = 47.25, LON0 = -2.33, MLAT = 111320, MLON = 111320 * Math.cos(47.25 * Math.PI / 180);
const toM = (lat, lon) => [(lon - LON0) * MLON, (lat - LAT0) * MLAT];
const toLL = (x, y) => [LAT0 + y / MLAT, LON0 + x / MLON];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };

const P = BONNE_SOURCE.map(([a, b]) => toM(a, b));
const SEG = []; let TOTAL = 0;
for (let i = 0; i < P.length - 1; i++) {
  const [ax, ay] = P[i], [bx, by] = P[i + 1], L = Math.hypot(bx - ax, by - ay);
  SEG.push({ ax, ay, dx: (bx - ax) / L, dy: (by - ay) / L, L, s0: TOTAL, nx: -(by - ay) / L, ny: (bx - ax) / L }); // n = left of travel = seaward (SW)
  TOTAL += L;
}
const BB = (() => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const pad = 560; return { x0: x0 - pad, x1: x1 + pad, y0: y0 - pad, y1: y1 + pad }; })();

// frame of a metric point relative to the Bonne Source road: t = signed distance (+ seaward), along (m), weight
export function frameAt(x, y) {
  if (x < BB.x0 || x > BB.x1 || y < BB.y0 || y > BB.y1) return null;
  let best = 1e18, bs = null, bu = 0;
  for (const s of SEG) {
    const u = Math.max(0, Math.min(s.L, (x - s.ax) * s.dx + (y - s.ay) * s.dy)), px = s.ax + s.dx * u, py = s.ay + s.dy * u, d = (x - px) ** 2 + (y - py) ** 2;
    if (d < best) { best = d; bs = s; bu = u; }
  }
  const along = bs.s0 + bu, t = (x - bs.ax) * bs.nx + (y - bs.ay) * bs.ny;
  const end = Math.min(smooth(0, 90, along), smooth(0, 90, TOTAL - along));
  return { t, along, seg: bs, end, d: Math.sqrt(best) };
}
// Edge profile: for each metre along the road, the distance E (m) from the road to the first
// sand / rock / sea pixel of the ORIGINAL class map (measured before warping).
const EDGE = { step: 5, e: null };
function measureEdge(assets, CM) {
  const n = Math.ceil(TOTAL / EDGE.step) + 1, raw = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const s = Math.min(TOTAL - 0.01, k * EDGE.step); let i = 0; while (i < SEG.length - 1 && SEG[i].s0 + SEG[i].L < s) i++;
    const g = SEG[i], u = s - g.s0, px = g.ax + g.dx * u, py = g.ay + g.dy * u; let e = 160;
    for (let t = 4; t < 160; t += 2) {
      const [la, lo] = toLL(px + g.nx * t, py + g.ny * t), ci = Math.round((lo - CM.lonW) / CM.step), cj = Math.round((CM.latN - la) / CM.step), c = assets.cls.data[cj * CM.nx + ci];
      if (c === 1 || c === 2 || c === 3) { e = t; break; }
    }
    raw[k] = e;
  }
  EDGE.e = new Float32Array(n);
  for (let k = 0; k < n; k++) { const w = []; for (let d = -8; d <= 8; d++) w.push(raw[Math.max(0, Math.min(n - 1, k + d))]); w.sort((a, b) => a - b); EDGE.e[k] = w[8]; }
}
export const NEW_EDGE = 14; // sand starts this far from the road (a narrow promenade verge in between)
const edgeAt = (along) => { const k = Math.min(EDGE.e.length - 1, Math.max(0, Math.round(along / EDGE.step))); return EDGE.e[k]; };
// source distance (m) whose content is shown at seaward distance t
function srcT(f) {
  const t = f.t; if (t <= 6) return t;
  const e = Math.max(NEW_EDGE + 2, edgeAt(f.along)) , w = f.end, ee = NEW_EDGE + (e - NEW_EDGE) * w; // end-fade: no shift at both ends
  if (t < NEW_EDGE) return 6 + (t - 6) * (ee - 6) / (NEW_EDGE - 6);
  return t + (ee - NEW_EDGE) * (1 - smooth(130, 420, t));
}
const shiftOf = (f) => (f && f.t > 6 ? srcT(f) - f.t : 0);

function sample(data, nx, ny, fx, fy, bilinear, stride = 1) {
  if (!bilinear) { const i = Math.max(0, Math.min(nx - 1, Math.round(fx))), j = Math.max(0, Math.min(ny - 1, Math.round(fy))); return data[j * nx + i]; }
  const x = Math.max(0, Math.min(nx - 1.001, fx)), y = Math.max(0, Math.min(ny - 1.001, fy)), i = Math.floor(x), j = Math.floor(y), ax = x - i, ay = y - j;
  const g = (a, b) => data[b * nx + a];
  return (g(i, j) * (1 - ax) + g(i + 1, j) * ax) * (1 - ay) + (g(i, j + 1) * (1 - ax) + g(i + 1, j + 1) * ax) * ay;
}
// warp one georeferenced raster (pixel centre = lonW + i*step, latN - j*step) in place
function warpRaster(data, nx, ny, lonW, latN, step, bilinear) {
  const [bx0, by0] = [BB.x0, BB.y0], [la0, lo0] = toLL(BB.x0, BB.y0), [la1, lo1] = toLL(BB.x1, BB.y1);
  const i0 = Math.max(0, Math.floor((lo0 - lonW) / step)), i1 = Math.min(nx - 1, Math.ceil((lo1 - lonW) / step));
  const j0 = Math.max(0, Math.floor((latN - la1) / step)), j1 = Math.min(ny - 1, Math.ceil((latN - la0) / step));
  const src = data.slice();
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const [x, y] = toM(latN - j * step, lonW + i * step), f = frameAt(x, y), S = shiftOf(f);
    if (!S) continue;
    const [la, lo] = toLL(x + f.seg.nx * S, y + f.seg.ny * S);
    const v = sample(src, nx, ny, (lo - lonW) / step, (latN - la) / step, bilinear);
    data[j * nx + i] = bilinear && !(data instanceof Float32Array) ? Math.round(v) : v;
  }
}

// Called before buildCoastTerrain (dem.meta + assets from preloadCoast). Mutates the data in place.
export function warpSeafront(dem, assets) {
  const t0 = performance.now(), M = dem.meta, CM = M.cls, SF = CM.seafield, RM = CM.rockmask, C = M.color;
  measureEdge(assets, CM);
  warpRaster(dem.data, M.nx, M.ny, M.lonW, M.latN, M.step, true);
  warpRaster(assets.cls.data, CM.nx, CM.ny, CM.lonW, CM.latN, CM.step, false);
  warpRaster(assets.field.data, SF.nx, SF.ny, SF.lonW, SF.latN, SF.step, true);
  warpRaster(assets.rockmask.data, RM.nx, RM.ny, RM.lonW, RM.latN, RM.step, true);
  // colour map: slide + repaint the cleared ground (grass, dune grass, a pale promenade verge)
  const img = assets.color.image, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const sx = (C.lonE - C.lonW) / img.width, sy = (C.latN - C.latS) / img.height;
  const [la0, lo0] = toLL(BB.x0, BB.y0), [la1, lo1] = toLL(BB.x1, BB.y1);
  const i0 = Math.max(0, Math.floor((lo0 - C.lonW) / sx)), i1 = Math.min(img.width - 1, Math.ceil((lo1 - C.lonW) / sx));
  const j0 = Math.max(0, Math.floor((C.latN - la1) / sy)), j1 = Math.min(img.height - 1, Math.ceil((C.latN - la0) / sy));
  const w = i1 - i0 + 1, h = j1 - j0 + 1, id = g.getImageData(i0, j0, w, h), src = new Uint8ClampedArray(id.data), px = id.data;
  const clsAt = (lat, lon) => { const i = Math.round((lon - CM.lonW) / CM.step), j = Math.round((CM.latN - lat) / CM.step); return assets.cls.data[j * CM.nx + i]; };
  const mixC = (o, hex, a) => { o[0] += (((hex >> 16) & 255) - o[0]) * a; o[1] += (((hex >> 8) & 255) - o[1]) * a; o[2] += ((hex & 255) - o[2]) * a; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const lat = C.latN - (j0 + j + 0.5) * sy, lon = C.lonW + (i0 + i + 0.5) * sx, [x, y] = toM(lat, lon), f = frameAt(x, y);
    if (!f) continue;
    const S = shiftOf(f), o = [0, 0, 0];
    if (S) { // slide
      const [la, lo] = toLL(x + f.seg.nx * S, y + f.seg.ny * S);
      const fi = (lo - C.lonW) / sx - 0.5 - i0, fj = (C.latN - la) / sy - 0.5 - j0, a = Math.max(0, Math.min(w - 1, Math.round(fi))), b = Math.max(0, Math.min(h - 1, Math.round(fj)));
      for (let c = 0; c < 3; c++) o[c] = src[(b * w + a) * 4 + c];
    } else for (let c = 0; c < 3; c++) o[c] = src[(j * w + i) * 4 + c];
    // repaint ground that is neither sand, sea nor rock, close to the road (where the houses were)
    const k = clsAt(lat, lon), n1 = vnoise(x / 9, y / 9), n2 = vnoise(x / 3.1 + 40, y / 3.1), n = n1 * 0.6 + n2 * 0.4;
    const ok = k !== 1 && k !== 2 && k !== 3 && k !== 8, wEnd = smooth(0, 60, f.along) * smooth(0, 60, TOTAL - f.along);
    if (ok && wEnd > 0) {
      if (f.t >= -46 && f.t <= -5.5) { mixC(o, n > 0.55 ? 0x86a84f : n > 0.3 ? 0x6e9a45 : 0x5f8c3e, 0.9 * smooth(-46, -40, f.t) * wEnd); }
      else if (f.t > 6 && f.t < 11) mixC(o, 0xd3cbb8, 0.7 * wEnd);                                  // promenade strip
      else if (f.t >= 11 && f.t < 300) mixC(o, n > 0.6 ? 0xb0b06a : n > 0.35 ? 0x8fa956 : 0xa0a064, 0.85 * wEnd); // dune grass
    }
    const q = (j * w + i) * 4; px[q] = o[0]; px[q + 1] = o[1]; px[q + 2] = o[2];
  }
  g.putImageData(id, i0, j0);
  assets.color.image = cv; assets.color.needsUpdate = true;
  console.log('PHASE seafront-warp', (performance.now() - t0).toFixed(0) + 'ms', 'edge→', NEW_EDGE, 'm');
}

// ---- coastal vegetation: shrubs, tamarisks, a few maritime pines, grass tufts (4 instanced meshes)
export function addSeaviewVegetation(scene, track, T) {
  let seed = 8841; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const XZ = BONNE_SOURCE.map(([la, lo]) => T.toXZ(la, lo));
  const cum = [0]; for (let i = 1; i < XZ.length; i++) cum.push(cum[i - 1] + Math.hypot(XZ[i][0] - XZ[i - 1][0], XZ[i][1] - XZ[i - 1][1]));
  const at = (s, off) => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < s) i++; const L = cum[i + 1] - cum[i], u = (s - cum[i]) / L, [ax, az] = XZ[i], [bx, bz] = XZ[i + 1], dx = (bx - ax) / L, dz = (bz - az) / L;
    // left of travel seen from above in x/z = (dz, -dx) mirrored: seaward is the side where the class map says sea; pick by sign convention below
    return [ax + (bx - ax) * u + dz * off, az + (bz - az) * u - dx * off]; };
  // which sign of offset points seaward in x/z (probe the original sea position)
  let seaSign = 1; { const m = cum[cum.length - 1] / 2; const p = at(m, 90), q = at(m, -90); seaSign = (T.classAt(p[0], p[1]) === 1 || T.classAt(p[0], p[1]) === 2 ? 1 : 0) >= (T.classAt(q[0], q[1]) === 1 || T.classAt(q[0], q[1]) === 2 ? 1 : 0) ? 1 : -1; }
  const L = cum[cum.length - 1];
  const items = { shrub: [], tama: [], pine: [], tuft: [] };
  const free = (x, z, minRoad) => { const k = T.classAt(x, z); return (k === 0 || k === 7 || k === 9 || k === 5) && T.distNear(x, z, 60) > minRoad; };
  for (let tries = 0; tries < 9000; tries++) {
    const s = 25 + rnd() * (L - 50), r = rnd();
    // seaward: low dune vegetation only (open view); landward: richer + a few pines
    const sea = rnd() < 0.5, off = (sea ? 1 : -1) * seaSign * (sea ? 7 + rnd() * 22 : 7 + rnd() * 36);
    const [x, z] = at(s, off);
    if (!free(x, z, sea ? 6.4 : 6.8)) continue;
    const y = T.heightAt(x, z);
    if (sea) { if (r < 0.46) items.shrub.push({ x, y, z, s: 0.5 + rnd() * 0.7 }); else if (r < 0.52) items.tama.push({ x, y, z, s: 0.7 + rnd() * 0.5 }); else items.tuft.push({ x, y, z, s: 0.7 + rnd() * 0.7 }); }
    else { if (r < 0.42) items.shrub.push({ x, y, z, s: 0.8 + rnd() * 1.0 }); else if (r < 0.52) items.tama.push({ x, y, z, s: 0.9 + rnd() * 0.6 }); else if (r < 0.6 && off * seaSign < -16) items.pine.push({ x, y, z, s: 0.8 + rnd() * 0.5 }); else items.tuft.push({ x, y, z, s: 0.8 + rnd() * 0.7 }); }
  }
  // dense grass tufts on top of the sampled ones
  for (let i = 0; i < 2600; i++) {
    const s = 20 + rnd() * (L - 40), sea = rnd() < 0.55, off = (sea ? 1 : -1) * seaSign * (6.8 + rnd() * (sea ? 24 : 36)), [x, z] = at(s, off);
    if (!free(x, z, 6.2)) continue; items.tuft.push({ x, y: T.heightAt(x, z), z, s: 0.7 + rnd() * 0.8 });
  }
  const cap = { shrub: 520, tama: 90, pine: 36, tuft: 950 };
  for (const k in items) { const a = items[k]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } a.length = Math.min(a.length, cap[k]); }

  const col = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const merge = (gs) => { const ng = gs.map((g) => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry(); for (const name of ['position', 'normal', 'color']) { const arr = []; for (const g of ng) arr.push(...g.attributes[name].array); out.setAttribute(name, new THREE.Float32BufferAttribute(arr, 3)); } return out; };
  const blob = (r, x, y, z, sy, hex, d = 0) => { const g = new THREE.IcosahedronGeometry(r, d); g.scale(1, sy, 1); g.translate(x, y, z); return col(g, hex); };
  // geometries
  // Replace faceted icosahedron gShrub with an organic multi-blade arching coastal shrub tussock (no flat polyhedra)
  const gShrub = (() => {
    const pos = [], nor = [], cols = [], N = 9;
    for (let b = 0; b < N; b++) {
      const a = (b / N) * Math.PI * 2 + (b % 3) * 0.19, ca = Math.cos(a), sa = Math.sin(a);
      const w = 0.14 + (b % 2) * 0.04, L = 0.52 + (b % 3) * 0.12, lean = 0.42 + (b % 2) * 0.14;
      const P = (r, side, h) => [ca * r - sa * side, h, sa * r + ca * side];
      const v0 = P(0.05, -w, 0), v1 = P(0.05, w, 0), v2 = P(lean * 0.6, w * 0.72, L * 0.65), v3 = P(lean * 0.6, -w * 0.72, L * 0.65), vt = P(lean, 0, L * 0.92);
      const tris = [[v0, v1, v2], [v0, v2, v3], [v3, v2, vt]];
      for (const tri of tris) for (const v of tri) {
        pos.push(...v); nor.push(0, 1, 0);
        const f = 0.65 + 0.35 * Math.min(1, v[1] / (L * 0.9));
        cols.push(f, f * 1.02, f * 0.92);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  })();
  const gTama = (() => { const t = new THREE.CylinderGeometry(0.06, 0.1, 1.4, 4); t.translate(0, 0.7, 0); return merge([col(t, 0x6a4a36), blob(0.95, 0, 1.7, 0, 0.7, 0x9db39a), blob(0.7, 0.55, 1.35, 0.25, 0.7, 0xb2a8b0), blob(0.6, -0.5, 1.45, -0.2, 0.7, 0x8fae92)]); })();
  const gPine = (() => { const t = new THREE.CylinderGeometry(0.16, 0.26, 8.5, 4); t.translate(0, 4.25, 0); return merge([col(t, 0x80583c), blob(2.5, 0.4, 9.3, 0, 0.42, 0x3f7a3a), blob(1.8, -1.6, 8.5, 0.5, 0.45, 0x4f8c40)]); })();
  const gTuft = (() => {
    // flat fan of 5 blades: each blade is a quad, base on the ground, tip leaning outward and slightly bent
    const pos = [], nor = [], cols = [], c = new THREE.Color(0xffffff), N = 5;
    for (let b = 0; b < N; b++) {
      const a = (b / N) * Math.PI * 2 + 0.3, ca = Math.cos(a), sa = Math.sin(a), w = 0.055, L = 0.34 + (b % 2) * 0.07, lean = 0.26;
      const P = (r, side, h) => [ca * r - sa * side, h, sa * r + ca * side];
      const v0 = P(0.02, -w, 0), v1 = P(0.02, w, 0), v2 = P(lean, w * 0.45, L * 0.92), v3 = P(lean, -w * 0.45, L);
      for (const v of [v0, v1, v2, v0, v2, v3]) { pos.push(...v); nor.push(0, 1, 0); cols.push(c.r * (v[1] > 0.05 ? 1 : 0.72), c.g * (v[1] > 0.05 ? 1 : 0.72), c.b * (v[1] > 0.05 ? 1 : 0.72)); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  })();
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color();
  const make = (geo, mat, list, place, tint, shadow) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => { q.setFromEuler(e.set(0, rnd() * 6.28, 0)); m4.compose(new THREE.Vector3(p.x, p.y + (place.dy || 0), p.z), q, new THREE.Vector3(...place.sc(p))); im.setMatrixAt(i, m4); if (tint) im.setColorAt(i, tint(cc, p)); });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.cat = 'seaview'; scene.add(im); return im;
  };
  const shrubGreens = [0x4f7f3a, 0x5d8a43, 0x6f8f4a, 0x7a9a58, 0x4a6e3a, 0x8c9a5a];
  const meshes = [
    make(gShrub, tuftMat, items.shrub, { sc: (p) => [1.15 * p.s, 0.85 * p.s, 1.15 * p.s], dy: -0.05 }, (c, p) => c.setHex(shrubGreens[Math.floor(rnd() * shrubGreens.length)]), false),
    make(gTama, lit, items.tama, { sc: (p) => [1.4 * p.s, 1.1 * p.s, 1.4 * p.s], dy: -0.1 }, null, false),
    make(gPine, lit, items.pine, { sc: (p) => [p.s, p.s * (0.85 + rnd() * 0.3), p.s], dy: -0.2 }, null, true),
    make(gTuft, tuftMat, items.tuft, { sc: (p) => [1.25 * p.s, 1.0 * p.s, 1.25 * p.s], dy: -0.02 }, (c) => c.setHex([0x7d9f4a, 0x93a957, 0x6f9440, 0xa2ad66][Math.floor(rnd() * 4)]), false),
  ].filter(Boolean);
  const tris = items.shrub.length * 20 + items.tama.length * 68 + items.pine.length * 48 + items.tuft.length * 10;
  const update = (cam) => { const c = new THREE.Vector3(cam.position.x, 0, cam.position.z); for (const m of meshes) { const b = m.boundingSphere; m.visible = Math.hypot(b.center.x - c.x, b.center.z - c.z) - b.radius < (m.geometry === gTuft ? 600 : 1800); } };
  console.log('Seaview vegetation:', JSON.stringify({ shrubs: items.shrub.length, tamarisks: items.tama.length, pines: items.pine.length, tufts: items.tuft.length, tris, drawCalls: meshes.length, seaSign }));
  return { update, tris, drawCalls: meshes.length, counts: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, v.length])) };
}

// Gentle gaze toward the sea along the Bonne Source stretch: the chase camera yaws up to GAZE
// radians towards the water side (left outbound, right on the way back), eased in/out at the ends.
const GAZE = 0.3; let _toM = null;
export function seaGaze(camera, T) {
  if (!T) return 0;
  const [la, lo] = T.toLL(camera.position.x, camera.position.z), [x, y] = toM(la, lo), f = frameAt(x, y);
  if (!f || Math.abs(f.t) > 40) return 0;
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const dot = dir.x * f.seg.dx - dir.z * f.seg.dy; // ENU y = -world z
  if (Math.abs(dot) < 0.5) return 0;
  const w = Math.min(smooth(0, 120, f.along), smooth(0, 120, TOTAL - f.along)) * (1 - smooth(25, 40, Math.abs(f.t)));
  return Math.sign(dot) * GAZE * w;
}

// Is (x, z) on the Bonne Source seafront strip (seaward of the road, within the stretch)?
export function inSeafrontStrip(T, x, z) {
  const [la, lo] = T.toLL(x, z), [mx, my] = toM(la, lo), f = frameAt(mx, my);
  return !!f && f.along > 0 && f.along < TOTAL && f.t > 3 && f.t < 90 && f.end > 0.02;
}

// Tidy seafront: a smooth pale promenade strip between the road verge and a low stone wall,
// following the road; one merged mesh (1 draw call).
export function addSeaviewPromenade(scene, track, T) {
  const XZ = BONNE_SOURCE.map(([la, lo]) => T.toXZ(la, lo));
  const cum = [0]; for (let i = 1; i < XZ.length; i++) cum.push(cum[i - 1] + Math.hypot(XZ[i][0] - XZ[i - 1][0], XZ[i][1] - XZ[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = (s) => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < s) i++; const u = (s - cum[i]) / (cum[i + 1] - cum[i]); return [XZ[i][0] + (XZ[i + 1][0] - XZ[i][0]) * u, XZ[i][1] + (XZ[i + 1][1] - XZ[i][1]) * u, i]; };
  const m = L / 2, p0 = at(m), p1 = at(m + 2), dx = p1[0] - p0[0], dz = p1[1] - p0[1], dl = Math.hypot(dx, dz) || 1;
  const side = (sign) => [p0[0] - sign * dz / dl * 60, p0[1] + sign * dx / dl * 60];
  const sea = (p) => T.classAt(p[0], p[1]) === 1 || T.classAt(p[0], p[1]) === 2;
  const sign = sea(side(1)) || !sea(side(-1)) ? 1 : -1;
  const STEP = 3, n = Math.floor((L - 60) / STEP), S = [];
  for (let k = 0; k <= n; k++) S.push(30 + k * STEP);
  const pos = [], col = [], idx = [];
  const C = (hex) => new THREE.Color(hex);
  const prom = C(0xd9cfba), prom2 = C(0xd2c8b2), wall = C(0xc3bba9), coping = C(0xd6cfc0), face = C(0xa9a291);
  let vcount = 0;
  const quad = (a, b, c, d, color) => { const o = vcount; for (const p of [a, b, c, d]) { pos.push(p[0], p[1], p[2]); col.push(color.r, color.g, color.b); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); vcount += 4; };
  const P = (s, off) => { const [x, z, i] = at(s), a = at(Math.min(L, s + 1.5)), b = at(Math.max(0, s - 1.5)); let tx = a[0] - b[0], tz = a[1] - b[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return [x - sign * tz * off, z + sign * tx * off]; };
  const fade = (s) => Math.min(1, (s - 30) / 25, (L - 30 - s) / 25);
  const OFF0 = 5.6, OFF1 = 13.2, WH = 0.42, WT = 0.38;
  for (let k = 0; k < S.length - 1; k++) {
    const s0 = S[k], s1 = S[k + 1], f = Math.min(fade(s0), fade(s1)); if (f <= 0) continue;
    const A = P(s0, OFF0), B = P(s1, OFF0), Cc = P(s1, OFF1), D = P(s0, OFF1);
    // promenade: a touch above the terrain, never below the road
    const y = (p) => T.heightAt(p[0], p[1]) + 0.06;
    quad([A[0], y(A), A[1]], [B[0], y(B), B[1]], [Cc[0], y(Cc), Cc[1]], [D[0], y(D), D[1]], k % 6 < 3 ? prom : prom2);
    // low wall on the beach edge: top, inner face, outer face
    const W0 = P(s0, OFF1), W1 = P(s1, OFF1), O0 = P(s0, OFF1 + WT), O1 = P(s1, OFF1 + WT);
    const base = (p) => T.heightAt(p[0], p[1]), top = (p) => Math.max(base(p), base(W0)) + WH * f + 0.05;
    quad([W0[0], top(W0), W0[1]], [W1[0], top(W1), W1[1]], [O1[0], top(O1), O1[1]], [O0[0], top(O0), O0[1]], coping);
    quad([W0[0], base(W0) - 0.2, W0[1]], [W1[0], base(W1) - 0.2, W1[1]], [W1[0], top(W1), W1[1]], [W0[0], top(W0), W0[1]], wall);
    quad([O1[0], base(O1) - 0.4, O1[1]], [O0[0], base(O0) - 0.4, O0[1]], [O0[0], top(O0), O0[1]], [O1[0], top(O1), O1[1]], face);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.receiveShadow = true; mesh.userData.cat = 'seaview'; scene.add(mesh);
  const tris = idx.length / 3;
  console.log('Seaview promenade:', JSON.stringify({ tris, drawCalls: 1 }));
  return { tris, drawCalls: 1 };
}
