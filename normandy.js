// Décor Normandie ULTRA-RÉALISTE — Three.js avec PBR, textures procédurales, atmosphère
import * as THREE from 'three';
import { makeRoofGeometry } from './decor.js';
import { PAL, toonMat, toonInstanceMat, toonSkyMaterial, addToonClouds, makeOutline, setSmoothOutlineDir, setCentroidOutlineDir } from './normandy-toon.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { prepareWater, addWater, makeProj, makeRoadQuery } from './normandy-ign.js';

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
let seed = 42;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

export const NORMANDY_ZONE_COLORS = {
  meadow: 'rgba(110,165,90,.8)',
  pasture: 'rgba(85,140,75,.8)',
  hedgerow: 'rgba(55,95,50,.85)',
  orchard: 'rgba(130,155,90,.8)',
  colza: 'rgba(220,210,80,.75)',
  village: 'rgba(180,160,120,.85)'
};

// Texture procédurale herbe réaliste avec variations
function createGrassTexture(baseColor, size = 512) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const img = g.createImageData(size, size);
  const D = img.data;
  
  const [br, bg, bb] = baseColor;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const n1 = fbm(i * 0.05, j * 0.05, 4) * 0.6;
      const n2 = fbm(i * 0.2, j * 0.2, 3) * 0.3;
      const n3 = fbm(i * 0.8, j * 0.8, 2) * 0.1;
      const n = n1 + n2 + n3;
      
      // Grass blade variation
      const grassNoise = hash(Math.floor(i / 8), Math.floor(j / 8));
      const brightness = 0.85 + n * 0.25 + grassNoise * 0.15;
      const k = (j * size + i) * 4;
      D[k] = Math.min(255, br * brightness);
      D[k + 1] = Math.min(255, bg * brightness);
      D[k + 2] = Math.min(255, bb * brightness);
      D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(50, 50);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildNormandyTerrain(scene, track, dem, ign = null) {
  const pts = track.pts;
  const box = new THREE.Box3(); pts.forEach((p) => box.expandByPoint(new THREE.Vector3(p.x, 0, p.z)));
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());

  const dense = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i], B = pts[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z), n = Math.max(1, Math.ceil(L / 15));
    for (let k = 0; k < n; k++) { const t = k / n; dense.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t }); }
  }
  dense.push(pts[pts.length - 1]);
  const CELL = 150, idx = new Map();
  for (const p of dense) { const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; (idx.get(k) || idx.set(k, []).get(k)).push(p); }
  const nearest = (x, z, r = 2) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let best = Infinity, y = 0;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const l = idx.get(`${cx + i},${cz + j}`); if (!l) continue;
      for (const p of l) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; y = p.y; } }
    }
    return { d: Math.sqrt(best), y };
  };
  const distTo = (x, z) => nearest(x, z, 1).d;

  const o = track.origin, R = 6371000, kLat = Math.cos((o.lat0 * Math.PI) / 180);
  const toLL = (x, z) => [o.lat0 - (z / R) * 180 / Math.PI, o.lon0 + (x / (R * kLat)) * 180 / Math.PI];
  const M = dem.meta, HD = dem.data, DK = M.unit === 'dm' ? 0.1 : 1; // IGN RGE ALTI is stored in decimetres
  const demAt = (x, z) => {
    const [lat, lon] = toLL(x, z);
    const fx = Math.max(0, Math.min(M.nx - 1.001, (lon - M.lonW) / M.step)), fy = Math.max(0, Math.min(M.ny - 1.001, (M.latN - lat) / M.step));
    const i = Math.floor(fx), j = Math.floor(fy), ax = fx - i, ay = fy - j, g = (u, v) => HD[v * M.nx + u] * DK;
    return (g(i, j) * (1 - ax) + g(i + 1, j) * ax) * (1 - ay) + (g(i, j + 1) * (1 - ax) + g(i + 1, j + 1) * ax) * ay;
  };

  // real water (IGN BD TOPO): Charentonne, brooks, lakes -> level profiles + valley field
  const water = ign ? prepareWater(ign, track, demAt) : null;

  const W = size.x + 4000, H = size.z + 4000;
  c.set(c.x, 0, c.z);
  const CS = 30, SX = Math.round(W / CS), SZ = Math.round(H / CS);
  const geo = new THREE.PlaneGeometry(W, H, SX, SZ); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + c.x, z = pos.getZ(i) + c.z;
    let y = demAt(x, z);
    const nr = nearest(x, z, 1);
    if (nr.d < 300) {
      // Road corridor: terrain always below road (road at nr.y + 0.25)
      const t = THREE.MathUtils.smoothstep(nr.d, 14, 70);
      y = (nr.y - 0.35) * (1 - t) + y * t;
      // Under road: must be at least 50cm below
      if (nr.d < 7) {
        y = Math.min(y, nr.y - 0.5);
      } else {
        y = Math.min(y, nr.y - 0.5 + Math.max(0, nr.d - 7) * 0.03);
      }
    }
    pos.setY(i, y);
  }
  // keep the road-fitted terrain as the 'natural' ground, then carve the valleys of the water
  const natY = new Float32Array(pos.count); for (let i = 0; i < pos.count; i++) natY[i] = pos.getY(i);
  if (water) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + c.x, z = pos.getZ(i) + c.z, y = pos.getY(i);
      const cv = water.carve(x, z);
      if (cv.v < y) {
        const nr = nearest(x, z, 1), wr = cv.bridge ? 1 : THREE.MathUtils.smoothstep(nr.d, 6, 18);
        pos.setY(i, y - wr * (y - cv.v));
      }
      const lk = water.lakeAt(x, z, 3); if (lk) pos.setY(i, Math.min(pos.getY(i), lk.level - 1.0));
    }
  }
  geo.computeVertexNormals();

  const heightAt = (x, z) => {
    const x0 = c.x - W / 2, z0 = c.z - H / 2;
    const gx = ((x - x0) / W) * SX, gz = ((z - z0) / H) * SZ;
    const i = Math.max(0, Math.min(SX - 1, Math.floor(gx))), j = Math.max(0, Math.min(SZ - 1, Math.floor(gz)));
    const fx = gx - i, fz = gz - j, Y = (a, b) => pos.getY(b * (SX + 1) + a);
    return (Y(i, j) * (1 - fx) + Y(i + 1, j) * fx) * (1 - fz) + (Y(i, j + 1) * (1 - fx) + Y(i + 1, j + 1) * fx) * fz;
  };
  // exact height of the rendered grid triangles (PlaneGeometry split along the (i, j+1)-(i+1, j) diagonal)
  const heightTri = (x, z) => {
    const x0 = c.x - W / 2, z0 = c.z - H / 2;
    const gx = ((x - x0) / W) * SX, gz = ((z - z0) / H) * SZ;
    const i = Math.max(0, Math.min(SX - 1, Math.floor(gx))), j = Math.max(0, Math.min(SZ - 1, Math.floor(gz)));
    const fx = gx - i, fz = gz - j, Y = (a, b) => pos.getY(b * (SX + 1) + a);
    if (fx + fz <= 1) return Y(i, j) + (Y(i + 1, j) - Y(i, j)) * fx + (Y(i, j + 1) - Y(i, j)) * fz;
    return Y(i + 1, j + 1) + (Y(i, j + 1) - Y(i + 1, j + 1)) * (1 - fx) + (Y(i + 1, j) - Y(i + 1, j + 1)) * (1 - fz);
  };
  const naturalAt = (x, z) => {
    const x0 = c.x - W / 2, z0 = c.z - H / 2, gx = ((x - x0) / W) * SX, gz = ((z - z0) / H) * SZ;
    const i = Math.max(0, Math.min(SX - 1, Math.floor(gx))), j = Math.max(0, Math.min(SZ - 1, Math.floor(gz))), fx = gx - i, fz = gz - j, Y = (a, b) => natY[b * (SX + 1) + a];
    return (Y(i, j) * (1 - fx) + Y(i + 1, j) * fx) * (1 - fz) + (Y(i, j + 1) * (1 - fx) + Y(i + 1, j + 1) * fx) * fz;
  };
  if (water) {
    // fix-up: the coarse grid must stay under the water surface everywhere inside a channel
    let lowered = 0;
    for (let pass = 0; pass < 3; pass++) {
      for (const L of water.lines) for (let pi = 0; pi < L.pts.length; pi++) for (const o of [-L.w / 2, 0, L.w / 2]) {
        const p = L.pts[pi], a = L.pts[Math.min(L.pts.length - 1, pi + 1)], b = L.pts[Math.max(0, pi - 1)];
        const tx = a.x - b.x, tz = a.z - b.z, Ln = Math.hypot(tx, tz) || 1, x = p.x - tz / Ln * o, z = p.z + tx / Ln * o;
        if (heightAt(x, z) <= p.y - 0.18) continue;
        if (!p.bridge && nearest(x, z, 1).d < 4.5) continue;
        const x0 = c.x - W / 2, z0 = c.z - H / 2, gi = Math.floor(((x - x0) / W) * SX), gj = Math.floor(((z - z0) / H) * SZ);
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (gj + dj) * (SX + 1) + gi + di; if (k >= 0 && k < pos.count && pos.getY(k) > p.y - 1.25) { pos.setY(k, p.y - 1.25); lowered++; } }
      }
    }
    if (lowered) { geo.computeVertexNormals(); }
    water.stats.gridLowered = lowered;
  }
  const slopeAt = (x, z) => { const e = 20; return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e); };

  const parcelSize = 180;
  // Bocage parcels: grid warped by low-frequency noise so fields are irregular
  const warp = (x, z) => [x + (vnoise(x * 0.0045 + 7.1, z * 0.0045) - 0.5) * 90, z + (vnoise(x * 0.0045, z * 0.0045 + 3.3) - 0.5) * 90];
  const hedgeAt = (x, z) => {
    const [wx, wz] = warp(x, z);
    const px = ((wx % parcelSize) + parcelSize) % parcelSize;
    const pz = ((wz % parcelSize) + parcelSize) % parcelSize;
    return (px < 6 || px > parcelSize - 6 || pz < 6 || pz > parcelSize - 6);
  };
  const parcelId = (x, z) => { const [wx, wz] = warp(x, z); return [Math.floor(wx / parcelSize), Math.floor(wz / parcelSize)]; };
  const orchardMask = (x, z) => {
    const [cellX, cellZ] = parcelId(x, z);
    return hash(cellX, cellZ) < 0.12;
  };

  // crop of a field parcel (meadow/pasture only): 'wheat' (harvested, bales), 'flax' (= ploughed brown furrows), 'maize', or 'grass'
  const fieldKind = (x, z) => {
    const [pcx, pcz] = parcelId(x, z), ph = hash(pcx * 1.7 + 3, pcz * 2.3 + 1);
    return ph < 0.09 ? 'wheat' : ph < 0.11 ? 'flax' : ph < 0.15 ? 'maize' : 'grass';
  };
  const start = pts[0];
  const classify = (x, z) => {
    if (Math.hypot(x - start.x, z - start.z) < 180 + vnoise(x * 0.01, z * 0.01) * 60) return 'village';
    if (distTo(x, z) < 8) return 'roadside';
    if (water) { const wd = water.wetDist(x, z); if (wd < 6.5) return 'riverbank'; } // the water meshes paint the water: a blue texel (~8 m) would only bleed a blurry blue halo onto the banks
    if (hedgeAt(x, z) && distTo(x, z) > 12) return 'hedgerow';
    if (orchardMask(x, z)) return 'orchard';
    const [pcx, pcz] = parcelId(x, z), pn = hash(pcx, pcz);
    if (pn < 0.05) return 'colza';
    if (pn < 0.35) return 'pasture';
    return 'meadow';
  };

  // Carte de couleurs haute qualité avec textures d'herbe
  const FX = 1024, FZ = Math.round((FX * H) / W), PX = W / FX;
  const x0 = c.x - W / 2, z0 = c.z - H / 2;
  const cv = document.createElement('canvas'); cv.width = FX; cv.height = FZ;
  const g2 = cv.getContext('2d'), img = g2.createImageData(FX, FZ), D = img.data;
  
  // Toon patchwork (Messenger-like flat pastel colours, one tone per field + mowing stripes)
  const C = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const FIELD = [0x8fcf5c, 0x9fd866, 0x7cc455, 0x6db850, 0xa9d96e, 0x86c95a].map(C);
  const COL = {
    hedgerow: C(0x3f8a44), orchard: C(0x96d06c), colza: C(0xf2d64a), wheat: C(0xe8cf7e), flax: C(0xc89a66), maize: C(0x5f9e45),
    village: C(0xa8d475), roadside: C(0x8fcf5c), water: C(0x5aa6c8), riverbank: C(0x62b24c)
  };
  for (let j = 0; j < FZ; j++) {
    for (let i = 0; i < FX; i++) {
      const x = x0 + (i + 0.5) * PX, z = z0 + (j + 0.5) * PX;
      const k = classify(x, z);
      let col;
      if (k === 'hedgerow') col = COL.hedgerow;
      else if (k === 'colza') col = COL.colza;
      else if (k === 'orchard') col = COL.orchard;
      else if (k === 'village') col = COL.village;
      else if (k === 'roadside') col = COL.roadside;
      else if (k === 'water') col = COL.water;
      else if (k === 'riverbank') col = COL.riverbank;
      else {
        const [pcx, pcz] = parcelId(x, z), ph = hash(pcx * 1.7 + 3, pcz * 2.3 + 1);
        const fk = fieldKind(x, z);
        col = fk === 'wheat' ? COL.wheat : fk === 'flax' ? COL.flax : fk === 'maize' ? COL.maize : FIELD[Math.floor(hash(pcx + 11, pcz - 5) * FIELD.length) % FIELD.length];
        // mowing stripes, direction per field
        const ang = hash(pcx - 2, pcz + 9) * Math.PI, sx = Math.cos(ang) * x + Math.sin(ang) * z;
        if (fk === 'flax' && Math.floor(sx / 8) % 2 === 0) col = [col[0] * 0.86, col[1] * 0.84, col[2] * 0.8]; // ploughed furrows
        else if (fk === 'maize' && Math.floor(sx / 9) % 2 === 0) col = [col[0] * 0.82, col[1] * 0.86, col[2] * 0.8];
        else if ((ph > 0.55 || fk === 'wheat') && Math.floor(sx / 22) % 2 === 0) col = [col[0] * 0.94, col[1] * 0.96, col[2] * 0.92];
      }
      // very soft large-scale variation only (no per-pixel noise: flat toon colour)
      const v = 0.97 + (vnoise(x * 0.003, z * 0.003) - 0.5) * 0.06;
      const o = (j * FX + i) * 4;
      D[o] = Math.min(255, col[0] * v);
      D[o + 1] = Math.min(255, col[1] * v);
      D[o + 2] = Math.min(255, col[2] * v);
      D[o + 3] = 255;
    }
  }
  g2.putImageData(img, 0, 0);
  const fieldTex = new THREE.CanvasTexture(cv);
  fieldTex.colorSpace = THREE.SRGBColorSpace; fieldTex.anisotropy = 4;
  const land = new THREE.Mesh(geo, toonMat({ map: fieldTex }));
  land.position.set(c.x, 0, c.z);
  land.receiveShadow = true;
  scene.add(land);

  const isLand = (x, z) => slopeAt(x, z) < 0.35 && classify(x, z) !== 'hedgerow' && (!water || water.wetDist(x, z) > 2);
  const T = { land, isLand, classify, fieldKind, distTo, heightAt, slopeAt, orchardMask, hedgeAt, houses: [], center: c, span: Math.max(size.x, size.z), water, naturalAt, _track: track, toXZ: makeProj(track.origin).toXZ };
  // wet(x,z,m): true when a point is within m metres of water (rivers, brooks, lakes)
  T.heightTri = heightTri; // exact rendered ground height (the 30 m grid is split into triangles)
  T.wet = (x, z, m = 1) => !!water && water.wetDist(x, z) < m;
  T.ign = ign;
  T.roadQ = water ? water.road : makeRoadQuery(track);
  if (localStorage.getItem('vv.debug') === '1') window._nIGN = { toXZ: T.toXZ, terrain: T, water, waterAt: (x, z) => { const l = water && water.levelAt(x, z); return l == null ? -1e9 : l; } };
  if (water) {
    const x0 = c.x - W / 2, z0 = c.z - H / 2;
    const grid = { heightAt, heightTri, natural: naturalAt, uv: (x, z) => [(x - x0) / W, 1 - (z - z0) / H],
      stripMat: toonMat({ map: fieldTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }) };
    water.stats.render = addWater(scene, water, T, grid);
    console.log('IGN water:', JSON.stringify(water.stats));
  }
  return T;
}

// Toon Normandy (Messenger-inspired): vivid blue sky, cream horizon, cel sun, warm light
export function normandyAtmosphere(scene, renderer, sun, sunDir) {
  scene.background = new THREE.Color(PAL.skyTop);
  // installHeightFog(): near/far are fog-band HEIGHTS (m). Ground is ~150-190 m, so a
  // thin band keeps a light pastel haze at distance instead of a white-out.
  scene.fog = new THREE.Fog(PAL.fog, 110, 245);
  scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.sunPosition) o.visible = false; });

  // Warm sun, high-ish and to the side (long readable shadows, lit facades from the road)
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 34), THREE.MathUtils.degToRad(145));
  sun.color.set(0xfff1d6);
  sun.intensity = 2.5;
  // Neutral tone mapping keeps the pastel palette saturated (ACES greys it out)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  // Fill: cool sky / warm ground hemisphere -> bluish cel shadows
  scene.traverse((o) => { if (o.isHemisphereLight) { o.color.set(0xb8d8ff); o.groundColor.set(0xc8c08a); o.intensity = 1.25; } });

  // Sky dome with the sun drawn as a hard cel disc (the old 3 km sun sphere sat outside camera.far)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), toonSkyMaterial(sunDir));
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  scene.add(dome);
  window._skyDome = dome;

  const clouds = addToonClouds(scene, 8);
  const ambient = new THREE.AmbientLight(0xfff4e0, 0.35);
  scene.add(ambient);
  return { dome, clouds, fog: scene.fog };
}

// ---------- Toon foliage: smooth low-poly blobs, cel-shaded, outlined ----------
// Vertex colour white = takes the instance (leaf) colour, anything else is kept (trunk, apples).
function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
function blob(r, x, y, z, sy = 0.9, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail); g.scale(1, sy, 1); g.translate(x, y, z); return paint(g, 0xffffff);
}
function trunk(r0, r1, h) {
  const g = new THREE.CylinderGeometry(r0, r1, h, 6, 1, true); g.translate(0, h / 2, 0); return paint(g, PAL.trunk);
}
function finish(parts) { const g = mergeGeometries(parts); g.computeBoundingSphere(); return setSmoothOutlineDir(g); }
function createToonOak() {
  return finish([trunk(0.24, 0.34, 4.6), blob(2.7, 0, 5.9, 0), blob(2.1, -1.2, 5.2, 0.8), blob(1.9, 1.1, 5.4, -0.7), blob(1.7, 0.2, 7.0, 0.3, 0.85)]);
}
function createToonBeech() {
  return finish([trunk(0.2, 0.3, 5.0), blob(2.4, 0, 6.2, 0, 1.1), blob(1.8, -0.8, 5.4, 0.5), blob(1.6, 0.5, 7.4, -0.2, 1.0)]);
}
function createToonApple() {
  const parts = [trunk(0.17, 0.26, 2.6), blob(2.2, 0, 3.7, 0, 0.8), blob(1.6, -1.0, 3.4, 0.6, 0.8), blob(1.5, 0.9, 3.5, -0.6, 0.8)];
  // a few red apples dotted on the crown
  const ap = [[1.6, 3.4, 1.2], [-1.9, 3.1, -0.4], [0.4, 3.0, 2.0], [-0.6, 4.3, -1.7], [2.0, 3.8, -0.6], [-1.2, 2.8, 1.6], [0.9, 4.6, 1.1]];
  for (const [x, y, z] of ap) { const g = new THREE.IcosahedronGeometry(0.2, 0); g.translate(x, y, z); parts.push(paint(g, 0xd9412f)); }
  return finish(parts);
}
// Lombardy poplar: tall slim column (field edges, along lanes)
function createToonPoplar() {
  return finish([trunk(0.18, 0.28, 3.0), blob(1.5, 0, 5.0, 0, 1.9), blob(1.25, 0, 8.4, 0, 2.0), blob(0.85, 0, 11.0, 0, 1.6)]);
}
// Pollarded willow ("têtard" of the Norman bocage): thick short trunk, round puffy crown
function createToonWillow() {
  return finish([trunk(0.45, 0.55, 2.2), blob(1.6, 0, 3.4, 0, 0.75), blob(1.2, 1.0, 3.2, 0.4, 0.7), blob(1.1, -0.9, 3.3, -0.5, 0.7)]);
}
// Hedge segment ~3 m long along local X (aligned with the road / field edge)
function createToonHedge() {
  return finish([blob(1.0, -0.95, 0.85, 0, 0.85), blob(1.15, 0.05, 0.95, 0.05, 0.85), blob(0.95, 1.0, 0.8, -0.05, 0.85)]);
}

export function addNormandyVegetation(scene, track, terrain, maxField = 6500) {
  const oaks = [], beeches = [], apples = [], roadHedges = [], fieldHedges = [], poplars = [], willows = [];
  const { pts, cum, length } = track;
  const along = (d) => {
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const A = pts[lo], B = pts[hi], s = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / s;
    return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, tx: (B.x - A.x) / s, tz: (B.z - A.z) / s };
  };
  const nearHouseRaw = terrain.nearHouse ? (x, z) => terrain.nearHouse(x, z, 2) // spatial grid (thousands of IGN buildings)
    : (x, z, r2) => (terrain.allHouses || terrain.houses).some((h) => (h.x - x) ** 2 + (h.z - z) ** 2 < (h.r ? (h.r + 2) ** 2 : r2));
  // nothing in the water or on a side lane
  const nearHouse = (x, z, r2) => nearHouseRaw(x, z, r2) || (terrain.wet && terrain.wet(x, z, 1.8)) || (terrain.onLane && terrain.onLane(x, z, 1.2));

  // ROADSIDE HEDGES: continuous-looking rows of 3 m segments, with field gates / gaps
  for (const side of [-1, 1]) {
    let gapUntil = 0;
    for (let d = 0; d < length; d += 2.6 + rand() * 0.8) {
      if (d < gapUntil || (terrain.fenceAt && terrain.fenceAt(d, side))) continue;
      if (rand() < 0.012) { gapUntil = d + 12 + rand() * 40; continue; }
      const p = along(d), off = side * (5.6 + rand() * 0.8);
      const x = p.x - p.tz * off, z = p.z + p.tx * off;
      if (terrain.distTo(x, z) < 3.5) continue;
      if (terrain.noProps && terrain.noProps(x, z)) continue; // woodland stretch (normandy-forest.js)
      if (nearHouse(x, z, 70)) continue;
      const y = terrain.heightAt(x, z);
      roadHedges.push({ x, y: y - 0.15, z, s: 0.75 + rand() * 0.3, r: Math.atan2(-p.tz, p.tx) + (rand() - 0.5) * 0.25 });
    }
  }

  // FIELD TREES, BOCAGE HEDGEROWS, ORCHARDS
  const fieldCount = () => oaks.length + beeches.length + apples.length + fieldHedges.length + poplars.length + willows.length;
  for (let tries = 0; tries < 160000 && fieldCount() < maxField; tries++) {
    const p = pts[Math.floor(rand() * pts.length)];
    const a = rand() * Math.PI * 2, r = 9 + Math.pow(rand(), 1.5) * 1100;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (terrain.noProps && terrain.noProps(x, z)) continue;
    const zc = terrain.classify(x, z);
    if (zc === 'hedgerow') {
      if (terrain.distTo(x, z) < 8 || nearHouse(x, z, 65)) continue;
      const y = terrain.heightAt(x, z);
      // orient along the hedgerow: probe which direction stays in the hedge band
      const e = 7, hx = terrain.classify(x + e, z) === 'hedgerow' && terrain.classify(x - e, z) === 'hedgerow';
      const item = { x, y: y - 0.18, z, s: 0.8 + rand() * 0.45, r: (hx ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.3 };
      const tc = rand();
      if (tc < 0.16) oaks.push(item);
      else if (tc < 0.24) beeches.push(item);
      else if (tc < 0.28) poplars.push(item);
      else if (tc < 0.32) willows.push(item);
      else fieldHedges.push(item);
    } else if (zc === 'orchard') {
      if (terrain.distTo(x, z) < 8 || nearHouse(x, z, 65)) continue;
      apples.push({ x, y: terrain.heightAt(x, z) - 0.18, z, s: 0.8 + rand() * 0.35, r: rand() * 6.28 });
    } else if ((zc === 'meadow' || zc === 'pasture') && rand() < 0.03) {
      if (terrain.distTo(x, z) < 8 || nearHouse(x, z, 75)) continue;
      const item = { x, y: terrain.heightAt(x, z) - 0.18, z, s: 0.9 + rand() * 0.6, r: rand() * 6.28 };
      const tt = rand();
      if (tt < 0.5) oaks.push(item); else if (tt < 0.8) beeches.push(item); else willows.push(item);
    }
  }

  // RIVERSIDE: willows and poplars along the Charentonne and the brooks (a bank or two metres back)
  if (terrain.water) {
    let n = 0;
    for (const L of terrain.water.lines) {
      const P = L.pts, hw = L.w / 2;
      for (let i = 1; i < P.length - 1 && n < 1400; i++) {
        if (rand() > (L.main ? 0.16 : 0.1)) continue;
        const a = P[i - 1], b = P[i + 1], tl = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / tl, nz = (b.x - a.x) / tl;
        const sd = rand() < 0.5 ? 1 : -1, off = hw + 2.4 + rand() * 4.5, x = P[i].x + nx * sd * off, z = P[i].z + nz * sd * off;
        if (terrain.distTo(x, z) < 9 || nearHouse(x, z, 40)) continue;
        const item = { x, y: terrain.heightAt(x, z) - 0.18, z, s: 0.8 + rand() * 0.45, r: rand() * 6.28 };
        if (rand() < 0.62) willows.push(item); else if (rand() < 0.7) poplars.push(item); else oaks.push(item);
        n++;
      }
    }
    terrain.riverTrees = n;
  }

  // Spatial chunks (500 m tiles): frustum culling works for the view AND the
  // ±60 m shadow camera, and far chunks / outlines are switched off by distance.
  const TILE = 700, chunks = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const build = (geo, mat, list, palette, far, outline) => {
    const tiles = new Map();
    for (const it of list) { const k = `${Math.floor(it.x / TILE)},${Math.floor(it.z / TILE)}`; (tiles.get(k) || tiles.set(k, []).get(k)).push(it); }
    for (const items of tiles.values()) {
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        q.setFromAxisAngle(up, it.r); sc.set(it.s * (it.sx || 1), it.s, it.s); v.set(it.x, it.y, it.z);
        im.setMatrixAt(i, m.compose(v, q, sc));
        col.set(palette[Math.floor(rand() * palette.length)]).offsetHSL((rand() - 0.5) * 0.015, 0, (rand() - 0.5) * 0.04);
        im.setColorAt(i, col);
      });
      im.computeBoundingSphere();
      im.castShadow = true; im.receiveShadow = true;
      scene.add(im);
      const ch = { im, far, center: im.boundingSphere.center.clone(), radius: im.boundingSphere.radius, ol: null };
      if (outline) { ch.ol = makeOutline(im); scene.add(ch.ol); }
      chunks.push(ch);
    }
  };
  const leafMat = toonInstanceMat(), hedgeMat = toonInstanceMat();
  build(createToonOak(), leafMat, oaks, PAL.leaf, 2600, true);
  build(createToonBeech(), leafMat, beeches, PAL.leaf, 2600, true);
  build(createToonApple(), leafMat, apples, PAL.apple, 2000, true);
  build(createToonPoplar(), leafMat, poplars, [0x5aa64a, 0x6cb550, 0x4c9a44], 2600, true);
  build(createToonWillow(), leafMat, willows, [0x9cc27a, 0x8fbb78, 0xa8c98a], 2000, true);
  // road + field hedges share one geometry -> one instanced mesh per tile
  build(createToonHedge(), hedgeMat, roadHedges.concat(fieldHedges), PAL.hedge, 1600, true);

  const OUTLINE_DIST = 380;
  (window._coastUpdaters = window._coastUpdaters || []).push((camera) => {
    const cp = camera.position;
    for (const ch of chunks) {
      const d = Math.max(0, Math.hypot(ch.center.x - cp.x, ch.center.z - cp.z) - ch.radius);
      ch.im.visible = d < ch.far;
      if (ch.ol) ch.ol.visible = d < OUTLINE_DIST;
    }
  });
  window._normandyVegChunks = chunks.length;
  return oaks.length + beeches.length + apples.length + fieldHedges.length + roadHedges.length + poplars.length + willows.length;
}

// Cows moved to normandy-cows.js for better organization
export { addNormandyCows } from './normandy-cows.js';

// Maisons à colombages ULTRA-DÉTAILLÉES
function canvasTex(size, draw) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function addNormandyHouses(scene, track, terrain, { village = 20, hamlets = 35 } = {}) {
  const { pts, cum, length } = track, list = [];
  const along = (d) => {
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const A = pts[lo], B = pts[hi], s = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / s;
    return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, tx: (B.x - A.x) / s, tz: (B.z - A.z) / s };
  };

  const ok = (x, z) => terrain.distTo(x, z) > 10 && terrain.slopeAt(x, z) < 0.4 && terrain.classify(x, z) !== 'hedgerow'
    && !list.some((h) => (h.x - x) ** 2 + (h.z - z) ** 2 < 160);

  const push = (x, z) => {
    let y = terrain.heightAt(x, z);
    const w = 7.5 + rand() * 2.5;
    const d = 5 + rand() * 1.3;
    const h = 3.3 + rand() * 0.7;
    list.push({ x, z, y: y - 0.15, rot: rand() * 6.28, w, d, h, v: Math.floor(rand() * 2) });
  };

  const s0 = pts[0];
  for (let t = 0; t < 1500 && list.length < village; t++) {
    const a = rand() * 6.28, r = 18 + rand() * 170;
    const x = s0.x + Math.cos(a) * r, z = s0.z + Math.sin(a) * r;
    if (ok(x, z)) push(x, z);
  }

  const nv = list.length;
  for (let d = 800; d < length - 400 && list.length - nv < hamlets; d += 1500 + rand() * 2200) {
    const n = 2 + Math.floor(rand() * 4);
    for (let i = 0; i < n * 3 && list.length - nv < hamlets; i++) {
      const p = along(d + rand() * 150), side = rand() < 0.5 ? 1 : -1, off = 14 + rand() * 32;
      const x = p.x - p.tz * side * off, z = p.z + p.tx * side * off;
      if (ok(x, z)) push(x, z);
    }
  }

  // Toon half-timbering: white base (walls are tinted per instance), chunky brown
  // beams, blue windows with white frames, coloured door — flat colours only.
  const timberTex = canvasTex(512, (g, s) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#6a4330'; g.lineCap = 'square';
    g.lineWidth = 14;
    for (const x of [0.02, 0.98]) { g.beginPath(); g.moveTo(s * x, 0); g.lineTo(s * x, s); g.stroke(); }
    g.beginPath(); g.moveTo(0, s * 0.03); g.lineTo(s, s * 0.03); g.stroke();
    g.beginPath(); g.moveTo(0, s * 0.62); g.lineTo(s, s * 0.62); g.stroke();
    g.lineWidth = 11;
    for (const x of [0.3, 0.7]) { g.beginPath(); g.moveTo(s * x, 0); g.lineTo(s * x, s); g.stroke(); }
    // diagonal braces (upper storey) and St Andrew's cross under the windows
    g.beginPath(); g.moveTo(s * 0.02, s * 0.62); g.lineTo(s * 0.3, s * 0.03); g.moveTo(s * 0.98, s * 0.62); g.lineTo(s * 0.7, s * 0.03); g.stroke();
    g.beginPath(); g.moveTo(s * 0.3, s * 0.62); g.lineTo(s * 0.7, s); g.moveTo(s * 0.7, s * 0.62); g.lineTo(s * 0.3, s); g.stroke();
    const win = (x, y, w, h) => {
      g.fillStyle = '#fbfaf4'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
      g.fillStyle = '#4f86b5'; g.fillRect(x, y, w, h);
      g.fillStyle = '#8fc1e3'; g.beginPath(); g.moveTo(x, y + h * 0.55); g.lineTo(x + w * 0.55, y); g.lineTo(x + w * 0.8, y); g.lineTo(x, y + h * 0.85); g.fill();
      g.fillStyle = '#fbfaf4'; g.fillRect(x + w / 2 - 3, y, 6, h); g.fillRect(x, y + h / 2 - 3, w, 6);
      g.strokeStyle = '#313b42'; g.lineWidth = 3; g.strokeRect(x - 6, y - 6, w + 12, h + 12);
    };
    win(s * 0.4, s * 0.18, s * 0.2, s * 0.24);
    win(s * 0.1, s * 0.7, s * 0.14, s * 0.18); win(s * 0.76, s * 0.7, s * 0.14, s * 0.18);
    g.fillStyle = '#4c7a5a'; g.fillRect(s * 0.43, s * 0.68, s * 0.14, s * 0.32);
    g.strokeStyle = '#313b42'; g.lineWidth = 3; g.strokeRect(s * 0.43, s * 0.68, s * 0.14, s * 0.32);
    g.fillStyle = '#e8c35a'; g.beginPath(); g.arc(s * 0.54, s * 0.85, 4, 0, 7); g.fill();
  });

  const body = new THREE.BoxGeometry(1, 1, 1);
  body.translate(0, 0.5, 0);
  setCentroidOutlineDir(body, 0, 0.5, 0);
  const roof = makeRoofGeometry();
  setCentroidOutlineDir(roof, 0, 0.35, 0);
  const chim = new THREE.BoxGeometry(1, 1, 1); chim.translate(0, 0.5, 0);
  setCentroidOutlineDir(chim, 0, 0.5, 0);

  const wallMat = toonMat({ map: timberTex });
  const roofMat = toonMat({ side: THREE.DoubleSide });
  const chimMat = toonMat({ color: PAL.chimney });

  const bodyIM = new THREE.InstancedMesh(body, wallMat, list.length);
  const roofIM = new THREE.InstancedMesh(roof, roofMat, list.length);
  const chimIM = new THREE.InstancedMesh(chim, chimMat, list.length);

  const mx = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  list.forEach((h, i) => {
    quat.setFromAxisAngle(up, h.rot);
    bodyIM.setMatrixAt(i, mx.compose(new THREE.Vector3(h.x, h.y, h.z), quat, new THREE.Vector3(h.w, h.h, h.d)));
    // Roof overhang + steep pitch
    const rh = h.d * 0.64;
    roofIM.setMatrixAt(i, mx.compose(new THREE.Vector3(h.x, h.y + h.h + 0.05, h.z), quat, new THREE.Vector3(h.w * 1.15, rh, h.d * 1.22)));
    // brick chimney on the ridge, near one gable
    const lx = h.w * 0.3 * (i % 2 ? 1 : -1);
    chimIM.setMatrixAt(i, mx.compose(new THREE.Vector3(h.x + lx * Math.cos(h.rot), h.y + h.h + rh * 0.45, h.z - lx * Math.sin(h.rot)), quat, new THREE.Vector3(0.75, rh * 0.55 + 1.1, 0.75)));
    bodyIM.setColorAt(i, col.set(PAL.walls[Math.floor(rand() * PAL.walls.length)]));
    roofIM.setColorAt(i, col.set(PAL.roofs[Math.floor(rand() * PAL.roofs.length)]));
  });

  for (const im of [bodyIM, roofIM, chimIM]) {
    im.computeBoundingSphere();
    im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im);
    scene.add(makeOutline(im));
  }
  
  terrain.houses = list;
  return { village: nv, hamlets: list.length - nv };
}
