// PROTOTYPE — Pornichet – Le Croisic (côte d'Amour). Décor côtier fidèle aux données IGN :
// trait de côte / estran / marais / végétation / bâtiments (BD TOPO V3), relief RGE ALTI.
// Assets pré-calculés (public/coast-croisic*) par /workspace/croisicproto/prep/*.py
import * as THREE from 'three';
import { normandyAtmosphere } from './normandy.js';
import { makeRoofGeometry } from './decor.js';

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Cells (default 50 m) within radiusM of the track — cheap reject before distNear.
export function nearTrackCells(track, radiusM, cell = 50) {
  const near = new Set(), R = Math.ceil(radiusM / cell) + 1;
  for (const p of track.pts) {
    const cx = Math.floor(p.x / cell), cz = Math.floor(p.z / cell);
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      if (a * a + b * b <= R * R) near.add((cx + a) + ',' + (cz + b));
    }
  }
  return { has: (x, z) => near.has(Math.floor(x / cell) + ',' + Math.floor(z / cell)), set: near, cell };
}
export const COAST_ZONE_COLORS = {
  sea: 'rgba(40,120,180,.85)', beach: 'rgba(235,220,170,.9)', rocks: 'rgba(120,112,100,.9)',
  saltpan: 'rgba(170,200,205,.9)', marsh: 'rgba(150,155,120,.85)', wood: 'rgba(55,100,50,.85)',
  town: 'rgba(190,175,160,.85)', land: 'rgba(120,165,85,.8)'
};
const CLASS_NAME = ['land', 'sea', 'beach', 'rocks', 'saltpan', 'marsh', 'wood', 'town', 'sea', 'wood', 'beach', 'land']; // 10 dune, 11 heath (coast-seaside)

function loadImageData(url) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const rgba = g.getImageData(0, 0, im.width, im.height).data, out = new Uint8Array(im.width * im.height);
      for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4];
      res({ data: out, w: im.width, h: im.height });
    };
    im.onerror = rej; im.src = url;
  });
}

// Chargé avant setupTerrain (asynchrone) : classes IGN, champ de distance mer, carte de couleurs, bâtiments.
export async function preloadCoast(meta) {
  const [cls, field, color, buildings, rockmask] = await Promise.all([
    loadImageData(meta.cls.png), loadImageData(meta.cls.seafield.png),
    new THREE.TextureLoader().loadAsync(meta.color.jpg),
    fetch(meta.buildings).then((r) => r.json()),
    loadImageData(meta.cls.rockmask.png),
  ]);
  const features = meta.features ? await fetch(meta.features).then((r) => r.json()).catch(() => null) : null;
  return { cls, field, color, buildings, rockmask, features };
}

export function buildCoastTerrain(scene, track, dem, assets) {
  const M = dem.meta, SEA = M.sea ?? 0.2;
  const HD = new Float32Array(dem.data.length); for (let i = 0; i < HD.length; i++) HD[i] = dem.data[i] / 10; // dm -> m
  const o = track.origin, R = 6371000, kLat = Math.cos((o.lat0 * Math.PI) / 180);
  const toLL = (x, z) => [o.lat0 - (z / R) * 180 / Math.PI, o.lon0 + (x / (R * kLat)) * 180 / Math.PI];
  const toXZ = (lat, lon) => [((lon - o.lon0) * Math.PI / 180) * R * kLat, -((lat - o.lat0) * Math.PI / 180) * R];
  const demAt = (x, z) => {
    const [lat, lon] = toLL(x, z);
    const fx = Math.max(0, Math.min(M.nx - 1.001, (lon - M.lonW) / M.step)), fy = Math.max(0, Math.min(M.ny - 1.001, (M.latN - lat) / M.step));
    const i = Math.floor(fx), j = Math.floor(fy), ax = fx - i, ay = fy - j, g = (u, v) => HD[v * M.nx + u];
    return (g(i, j) * (1 - ax) + g(i + 1, j) * ax) * (1 - ay) + (g(i, j + 1) * (1 - ax) + g(i + 1, j + 1) * ax) * ay;
  };
  const CM = M.cls, CD = assets.cls.data;
  const classAt = (x, z) => {
    const [lat, lon] = toLL(x, z);
    const i = Math.round((lon - CM.lonW) / CM.step), j = Math.round((CM.latN - lat) / CM.step);
    return i < 0 || j < 0 || i >= CM.nx || j >= CM.ny ? 1 : CD[j * CM.nx + i];
  };
  const SF = CM.seafield, FD = assets.field.data;
  const seaDistAt = (x, z) => { // distance (m) de l'eau à la terre sèche
    const [lat, lon] = toLL(x, z);
    const i = Math.round((lon - SF.lonW) / SF.step), j = Math.round((SF.latN - lat) / SF.step);
    return i < 0 || j < 0 || i >= SF.nx || j >= SF.ny ? 765 : FD[j * SF.nx + i] * SF.scale;
  };

  // --- Altitude de la route = RGE ALTI le long du tracé, lissée (~±70 m), jamais sous la mer
  const pts = track.pts, n = pts.length, cum = track.cum;
  const raw = pts.map((p) => demAt(p.x, p.z));
  for (let i = 0; i < n; i++) {
    let s = 0, w = 0;
    for (let j = i; j >= 0 && cum[i] - cum[j] <= 70; j--) { const k = 1 - (cum[i] - cum[j]) / 80; s += raw[j] * k; w += k; }
    for (let j = i + 1; j < n && cum[j] - cum[i] <= 70; j++) { const k = 1 - (cum[j] - cum[i]) / 80; s += raw[j] * k; w += k; }
    let py = Math.max(SEA + 0.9, s / w);
    { // Le Croisic harbor quay: keep road & quay promenade ~1.95 m above sea level (smooth 45 m blend)
      const dx = Math.max(0, -6620 - pts[i].x, pts[i].x - -6120), dz = Math.max(0, -2680 - pts[i].z, pts[i].z - -2080);
      const dm = Math.hypot(dx, dz);
      if (dm < 45) { const t = 1 - dm / 45, sm = t * t * (3 - 2 * t); py = Math.max(py, SEA + 0.9 + 1.08 * sm); }
    }
    pts[i].y = py;
  }

  // --- Index des points denses du tracé (pas 3 m) : distance + altitude route
  const dense = [];
  for (let i = 0; i < n - 1; i++) {
    const A = pts[i], B = pts[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z), k = Math.max(1, Math.ceil(L / 3));
    for (let s = 0; s < k; s++) { const t = s / k; dense.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t }); }
  }
  dense.push(pts[n - 1]);
  const CELL = 40, idx = new Map();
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
  const distNear = (x, z, maxD = 300) => nearest(x, z, Math.ceil(maxD / CELL)).d;   // recherche élargie (distTo ne voit qu'à ~40-80 m)

  // --- Relief : MNT + classes IGN, route toujours dégagée et affleurante
  const SS = assets.seaside;   // seaside pass: distance to water (m) for the beach slope
  const naturalY = (x, z) => {
    const k = classAt(x, z), d = demAt(x, z);
    if (SS && (k === 2 || k === 3)) { const pi = SS.pix(x, z), b = pi < 0 ? 0 : SS.bd[pi];
      return k === 2 ? Math.max(SEA + 0.1 + b * 0.03, Math.min(d, SEA + 0.35 + b * 0.07)) : Math.max(SEA + 0.25 + b * 0.05, Math.min(d, 9)); }
    if (k === 1) { const dl = seaDistAt(x, z); return Math.min(d > -2.9 ? d : -9, SEA - 0.5 - Math.min(10, dl * 0.04)); }
    if (k === 2 || k === 3) return Math.max(SEA - 2.5, Math.min(d, 9));
    if (k === 4) return Math.max(SEA + 1.2, d - 0.15); // oeillets
    if (k === 8 && x > -6700 && x < -6050 && z > -2750 && z < -2000) return SEA - 1.6; // Le Croisic inner harbor basin water
    return Math.max(SEA + 0.35, d);
  };
  const C = M.color;
  const [X0, Z0] = toXZ(C.latN, C.lonW), [X1, Z1] = toXZ(C.latS, C.lonE);
  // Grille 24 m ; tuiles de ~1 km ; pleine résolution près du tracé, 1/4 ailleurs (+ jupes contre les fissures)
  const TX = 24, TZ = 12, FINE = 1, COARSE = 4;
  const W = X1 - X0, H = Z1 - Z0;
  const SX = Math.round(W / 24 / (TX * COARSE)) * TX * COARSE, SZ = Math.round(H / 24 / (TZ * COARSE)) * TZ * COARSE;
  const tW = SX / TX, tH = SZ / TZ, cellX = W / SX, cellZ = H / SZ;
  // tuiles fines : à moins de 450 m du tracé
  const fine = new Uint8Array(TX * TZ);
  for (const p of dense) {
    for (const [ox, oz] of [[0, 0], [450, 0], [-450, 0], [0, 450], [0, -450], [320, 320], [-320, 320], [320, -320], [-320, -320]]) {
      const ti = Math.floor((p.x + ox - X0) / (tW * cellX)), tj = Math.floor((p.z + oz - Z0) / (tH * cellZ));
      if (ti >= 0 && tj >= 0 && ti < TX && tj < TZ) fine[tj * TX + ti] = 1;
    }
  }
  const stepOf = (ti, tj) => (fine[tj * TX + ti] ? FINE : COARSE);
  // contrainte route : plafond = min sur toutes les chaussées proches (boucles parallèles), talus depuis la plus proche
  const roadLimits = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let best = Infinity, by = 0, cap = Infinity;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const l = idx.get(`${cx + i},${cz + j}`); if (!l) continue;
      for (const p of l) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < best) { best = d; by = p.y; }
        if (d < 120) cap = Math.min(cap, p.y - 0.12 + Math.max(0, d - 30) * 0.15);
      }
    }
    return { d: best, y: by, cap };
  };
  const hy = new Float32Array((SX + 1) * (SZ + 1));
  const need = new Uint8Array((SX + 1) * (SZ + 1));
  for (let tj = 0; tj < TZ; tj++) for (let ti = 0; ti < TX; ti++) {
    const s = stepOf(ti, tj);
    for (let j = tj * tH; j <= (tj + 1) * tH; j += s) for (let i = ti * tW; i <= (ti + 1) * tW; i += s) need[j * (SX + 1) + i] = 1;
  }
  { const t0 = performance.now(); let nv = 0;
  for (let j = 0; j <= SZ; j++) for (let i = 0; i <= SX; i++) {
    const k = j * (SX + 1) + i; if (!need[k]) continue; nv++;
    const x = X0 + i * cellX, z = Z0 + j * cellZ;
    let y = naturalY(x, z);
    const r = roadLimits(x, z);
    if (r.d < 120) {
      const inCroisicBasin = classAt(x, z) === 8 && x > -6700 && x < -6050 && z > -2750 && z < -2000;
      const slope = inCroisicBasin ? 0.85 : 0.25;
      const d0 = inCroisicBasin ? 9.0 : 6.0;
      if (r.d < 90) y = Math.max(y, r.y - 0.12 - Math.max(0, r.d - d0) * slope);
      y = Math.min(y, r.cap);
    }
    hy[k] = y;
  }
  console.log('PHASE terrain-height-grid', (performance.now() - t0).toFixed(0) + 'ms', 'verts', nv, 'SX,SZ', SX, SZ); }
  const heightAt = (x, z) => {
    const gx = (x - X0) / cellX, gz = (z - Z0) / cellZ;
    const ti = Math.max(0, Math.min(TX - 1, Math.floor(gx / tW))), tj = Math.max(0, Math.min(TZ - 1, Math.floor(gz / tH))), s = stepOf(ti, tj);
    const i = Math.max(ti * tW, Math.min((ti + 1) * tW - s, Math.floor(gx / s) * s)), j = Math.max(tj * tH, Math.min((tj + 1) * tH - s, Math.floor(gz / s) * s));
    const fx = Math.min(1, Math.max(0, (gx - i) / s)), fz = Math.min(1, Math.max(0, (gz - j) / s)), Y = (a, b) => hy[b * (SX + 1) + a];
    const a = Y(i, j), b = Y(i + s, j), c = Y(i, j + s), d = Y(i + s, j + s);   // même diagonale que le maillage
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };

  // --- Maillage en tuiles (culling) avec normales globales + jupes
  assets.color.colorSpace = THREE.SRGBColorSpace; assets.color.anisotropy = 4;
  const landMat = new THREE.MeshStandardMaterial({ map: assets.color, roughness: 0.95, metalness: 0 });
  // détail de près : bruit tuilé en coordonnées monde (casse le flou de la carte 5,6 m/px), estompé au loin
  const DS = 256, dd = new Uint8Array(DS * DS);
  for (let j = 0; j < DS; j++) for (let i = 0; i < DS; i++) {
    let v = 0, a = 0.5, f = 8 / DS;
    for (let o = 0; o < 4; o++) { const P = DS * f; v += a * vnoise((i * f) % P, (j * f) % P); a *= 0.5; f *= 2; }
    dd[j * DS + i] = Math.min(255, (v * 0.6 + hash(i, j) * 0.4) * 255);
  }
  const detail = new THREE.DataTexture(dd, DS, DS, THREE.RedFormat, THREE.UnsignedByteType);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.magFilter = THREE.LinearFilter; detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.generateMipmaps = true; detail.needsUpdate = true;
  // platier granitique : masque d'estran rocheux IGN -> dalles à diaclases, patines, lichens, roche mouillée
  const RMm = M.cls.rockmask, RM = assets.rockmask;
  const rockTex = new THREE.DataTexture(RM.data, RM.w, RM.h, THREE.RedFormat, THREE.UnsignedByteType);
  rockTex.magFilter = rockTex.minFilter = THREE.LinearFilter; rockTex.needsUpdate = true;
  const [RX0, RZ0] = toXZ(RMm.latN + RMm.step / 2, RMm.lonW - RMm.step / 2), [RX1, RZ1] = toXZ(RMm.latN + RMm.step / 2 - RM.h * RMm.step, RMm.lonW - RMm.step / 2 + RM.w * RMm.step);
  const rockRect = new THREE.Vector4(RX0, RZ0, RX1 - RX0, RZ1 - RZ0);
  const SM = assets.seaside?.maskTex ? assets.seaside : null;
  if (SM) landMat.defines = { VV_SAND: 1 };
  landMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detail };
    if (SM) { sh.uniforms.uSandMask = { value: SM.maskTex }; sh.uniforms.uSandRect = { value: new THREE.Vector4(...SM.maskRect) }; }
    sh.uniforms.uRock = { value: rockTex }; sh.uniforms.uRockRect = { value: rockRect }; sh.uniforms.uSea = { value: SEA };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vDW; uniform sampler2D uDetail; uniform sampler2D uRock; uniform vec4 uRockRect; uniform float uSea;${SM ? ' uniform sampler2D uSandMask; uniform vec4 uSandRect;' : ''}
      float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec2 gh2(vec2 p){ return vec2(gh(p), gh(p + 17.3)); }
      // cellules (diaclases) : x = F2-F1 (distance au joint), y = id de cellule
      vec2 worley(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0; float id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = gh2(i + g) * 0.8 + 0.1; vec2 r = g + o - f; float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = gh(i + g + 3.1); } else if (d < d2) d2 = d; }
        return vec2(sqrt(d2) - sqrt(d1), id); }
      float rockMask(vec2 p){ vec2 uv = (p - uRockRect.xy) / uRockRect.zw; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0; return texture2D(uRock, uv).r; }
      float vnz(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x), mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x), f.y); }
      float fb(vec2 p){ return vnz(p) * 0.5 + vnz(p * 2.1) * 0.27 + vnz(p * 4.3) * 0.15 + vnz(p * 8.7) * 0.08; }
      vec2 warp(vec2 p){ return p + vec2(fb(p * 0.11), fb(p * 0.11 + 9.0)) * 9.0; }
      float rockH(vec2 p){ vec2 q = warp(p); vec2 w2 = worley(q / 9.0);
        float rid = 1.0 - abs(vnz(q * 0.35) * 2.0 - 1.0);
        return fb(p * 0.5) * 0.6 + w2.y * 0.25 - (1.0 - smoothstep(0.0, 0.05, w2.x)) * 0.25 - pow(rid, 10.0) * 0.25; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dn = texture2D(uDetail, vDW.xz / 9.0).r * 0.6 + texture2D(uDetail, vDW.xz / 41.0).r * 0.4;
        float camD = length(vDW - cameraPosition);
        float fade = 1.0 - smoothstep(120.0, 700.0, camD);
        diffuseColor.rgb *= mix(1.0, 0.8 + dn * 0.4, fade);
        float rk = smoothstep(0.25, 0.6, rockMask(vDW.xz));
        float rkFine = 0.0;
        if (rk > 0.01) {
          vec2 q = warp(vDW.xz); vec2 w2 = worley(q / 9.0);
          float big = fb(vDW.xz * 0.03), mid = fb(vDW.xz * 0.4);
          vec3 g = mix(vec3(0.50, 0.47, 0.42), vec3(0.52, 0.42, 0.32), smoothstep(0.4, 0.65, big * 0.7 + w2.y * 0.3));   // gris / ocre
          g *= (0.55 + mid * 0.35) * (0.8 + big * 0.4);
          float rid = 1.0 - abs(vnz(q * 0.35) * 2.0 - 1.0);
          float joint = (1.0 - smoothstep(0.0, 0.05, w2.x)) * 0.7 + smoothstep(0.93, 1.0, rid) * 0.8;
          g = mix(g, vec3(0.13, 0.12, 0.10), clamp(joint, 0.0, 1.0) * mix(0.25, 0.75, fade));
          float lich = smoothstep(0.66, 0.8, fb(vDW.xz * 0.9 + 3.7));
          g = mix(g, vec3(0.74, 0.58, 0.3), lich * 0.35 * fade);
          float pool = smoothstep(0.62, 0.66, fb(vDW.xz * 0.08 + 1.3)) * (1.0 - smoothstep(uSea + 1.5, uSea + 2.5, vDW.y));
          g = mix(g, vec3(0.16, 0.24, 0.26), pool * 0.85);                                  // flaques
          g = mix(g, vec3(0.24, 0.22, 0.12), smoothstep(0.55, 0.75, fb(vDW.xz * 0.12 + 7.0)) * (1.0 - smoothstep(uSea + 0.5, uSea + 2.0, vDW.y)) * 0.6); // goémon
          float wet = 1.0 - smoothstep(uSea + 0.15, uSea + 1.0 + big * 0.6, vDW.y);
          g = mix(g, g * 0.5, wet);
          g = mix(g, vec3(0.2, 0.19, 0.1), (1.0 - smoothstep(uSea - 0.3, uSea + 0.4, vDW.y)) * 0.75);
          g *= 0.36 * vec3(1.0, 0.98, 0.95);   // albédo linéaire réaliste (granite ~0.08-0.12) : avant, 0.5 linéaire ≈ pierre presque blanche sous ACES
          diffuseColor.rgb = mix(diffuseColor.rgb, g, rk);
          rkFine = rk * fade;
        }
{ // coastal meadow grain : only on green-dominant ground, fades with distance
          vec3 gc = diffuseColor.rgb; float gd = smoothstep(0.02, 0.08, gc.g - max(gc.r, gc.b) * 0.92) * (1.0 - rk);
          if (gd > 0.0) {
            float n1 = texture2D(uDetail, vDW.xz / 2.3).r, n2 = texture2D(uDetail, vDW.xz / 7.0 + 0.37).r, n3 = texture2D(uDetail, vDW.xz / 31.0 + 0.71).r;
            float lum = dot(gc, vec3(0.3, 0.59, 0.11));
            vec3 olive = vec3(0.20, 0.27, 0.09), sage = vec3(0.30, 0.40, 0.17), sun = vec3(0.42, 0.52, 0.18);
            vec3 m = mix(olive, sage, smoothstep(0.3, 0.7, n3)); m = mix(m, sun, smoothstep(0.55, 0.8, n2) * 0.7);
            m *= 0.78 + n1 * 0.44;
            m *= clamp(lum / 0.40, 0.75, 1.25);
            diffuseColor.rgb = mix(gc, m, gd * mix(0.55, 0.9, fade));
          }
        }
        #ifdef VV_SAND
        { vec2 suv = (vDW.xz - uSandRect.xy) / uSandRect.zw;
          if (all(greaterThan(suv, vec2(0.0))) && all(lessThan(suv, vec2(1.0)))) {
            vec4 sm = texture2D(uSandMask, suv);
            float sand = max(sm.r, sm.b) * (1.0 - rk);
            if (sand > 0.01) {
              float sNear = 1.0 - smoothstep(25.0, 260.0, camD);
              // mockup sand texture: soft mottling (two scales) + fine grain, no stripes
              float m1 = fb(vDW.xz * 0.085), m2 = fb(vDW.xz * 0.31 + 4.0);
              float mot = (m1 - 0.5) * 0.13 + (m2 - 0.5) * 0.07;
              float grain = gh(floor(vDW.xz * 7.0)) - 0.5;
              vec3 blond = vec3(0.97, 0.83, 0.50) * (1.0 + mot) * (1.0 + grain * 0.07 * sNear);
              blond = mix(blond, blond * vec3(0.84, 0.82, 0.72), sm.g);          // soft beige-yellow wet band
              diffuseColor.rgb = mix(diffuseColor.rgb, blond, sand * 0.92);
            }
          }
        }
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (rkFine > 0.01) {
          float e = 0.35, h0 = rockH(vDW.xz), hx = rockH(vDW.xz + vec2(e, 0.0)), hz = rockH(vDW.xz + vec2(0.0, e));
          vec3 dW = vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * 1.6 * rkFine;
          normal = normalize(normal + (viewMatrix * vec4(dW, 0.0)).xyz);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.45, rk * (1.0 - smoothstep(uSea + 0.15, uSea + 1.2, vDW.y)));`);
  };
  const land = new THREE.Group(), blocks = new Map();
  let tris = 0;
  for (let tj = 0; tj < TZ; tj++) for (let ti = 0; ti < TX; ti++) {
    const s = stepOf(ti, tj), i0 = ti * tW, j0 = tj * tH, nx = tW / s + 1, nz = tH / s + 1;
    const pos = [], nor = [], uv = [], ind = [];
    const Yg = (a, b) => hy[Math.max(0, Math.min(SZ, b)) * (SX + 1) + Math.max(0, Math.min(SX, a))];
    const vert = (gi, gj, dy) => {
      const y = Yg(gi, gj);
      const dx = (Yg(gi + s, gj) - Yg(gi - s, gj)) / (2 * s * cellX), dz = (Yg(gi, gj + s) - Yg(gi, gj - s)) / (2 * s * cellZ);
      const L = Math.hypot(dx, 1, dz);
      pos.push(X0 + gi * cellX, y + dy, Z0 + gj * cellZ); nor.push(-dx / L, 1 / L, -dz / L); uv.push(gi / SX, 1 - gj / SZ);
      return pos.length / 3 - 1;
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) vert(i0 + i * s, j0 + j * s, 0);
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; ind.push(a, c, b, c, d, b); }
    // jupes : bande verticale de 4 m sous chaque bord
    const edge = (list) => { for (let e = 0; e < list.length - 1; e++) { const [a, b] = [list[e], list[e + 1]]; const p = pos; const a2 = vert(Math.round((p[a * 3] - X0) / cellX), Math.round((p[a * 3 + 2] - Z0) / cellZ), -4), b2 = vert(Math.round((p[b * 3] - X0) / cellX), Math.round((p[b * 3 + 2] - Z0) / cellZ), -4); ind.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2); } };
    const top = [], bot = [], lef = [], rig = [];
    for (let i = 0; i < nx; i++) { top.push(i); bot.push((nz - 1) * nx + i); }
    for (let j = 0; j < nz; j++) { lef.push(j * nx); rig.push(j * nx + nx - 1); }
    [top, bot, lef, rig].forEach(edge);
    // perf : tuiles regroupées par blocs de 2 x 2 (4x moins d'appels de rendu, géométrie identique)
    const bk = `${ti >> 1},${tj >> 1}`, B = blocks.get(bk) || blocks.set(bk, { pos: [], nor: [], uv: [], ind: [] }).get(bk), o = B.pos.length / 3;
    for (const v of pos) B.pos.push(v); for (const v of nor) B.nor.push(v); for (const v of uv) B.uv.push(v); for (const v of ind) B.ind.push(v + o);
    tris += ind.length / 3;
  }
  for (const B of blocks.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); g.setIndex(B.ind); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, landMat); m.receiveShadow = true; m.userData.cat = 'terrain'; land.add(m);
  }
  scene.add(land);
  console.log(`Coast terrain: ${SX}x${SZ} cells of ${cellX.toFixed(1)} m, ${fine.reduce((a, b) => a + b, 0)}/${TX * TZ} fine tiles, ${tris} triangles`);

  // --- Mer scintillante
  const fieldTex = new THREE.DataTexture(FD, SF.nx, SF.ny, THREE.RedFormat, THREE.UnsignedByteType);
  fieldTex.magFilter = fieldTex.minFilter = THREE.LinearFilter; fieldTex.needsUpdate = true;
  const [FX0, FZ0] = toXZ(SF.latN + SF.step / 2, SF.lonW - SF.step / 2), [FX1, FZ1] = toXZ(SF.latN + SF.step / 2 - SF.ny * SF.step, SF.lonW - SF.step / 2 + SF.nx * SF.step);
  const sea = buildSea(scene, fieldTex, new THREE.Vector4(FX0, FZ0, FX1 - FX0, FZ1 - FZ0), SEA, (X0 + X1) / 2, (Z0 + Z1) / 2);

  const classify = (x, z) => CLASS_NAME[classAt(x, z)] || 'land';
  const isLand = (x, z) => { const k = classAt(x, z); return (k === 0 || k === 9) && distTo(x, z) > 6; };
  const box = new THREE.Box3(); pts.forEach((p) => box.expandByPoint(new THREE.Vector3(p.x, 0, p.z)));
  const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const res = {
    meta: M, land, sea: sea.mesh, seaMat: sea.mat, SEA, classify, classAt, isLand, distTo, distNear, heightAt, demAt, seaDistAt, toXZ, toLL,
    houses: [], center, span: Math.max(size.x, size.z), assets,
  };
  if (localStorage.getItem('vv.debug') === '1') window._coastTerrain = res; // audit hook (prototype)
  return res;
}

function buildSea(scene, fieldTex, rect, SEA, cx, cz) {
  const geo = new THREE.PlaneGeometry(40000, 40000, 160, 160); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    fog: true, transparent: true, depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSun: { value: new THREE.Vector3(-0.45, 0.42, 0.78) },
      uDeep: { value: new THREE.Color(0x0c4f8f) },
      uMid: { value: new THREE.Color(0x1688bc) },
      uShallow: { value: new THREE.Color(0x3fe0cc) },
      uSky: { value: new THREE.Color(0x9ed4f5) },
      uField: { value: null }, uRect: { value: rect },
    }]),
    vertexShader: `
      uniform float uTime; uniform sampler2D uField; uniform vec4 uRect;
      varying vec3 vW; varying float vAmp;
      #include <fog_pars_vertex>
      float fieldD(vec2 p){ vec2 uv = (p - uRect.xy) / uRect.zw; if(any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 765.0; return texture2D(uField, uv).r * 765.0; }
      void main(){
        vec4 wp0 = modelMatrix * vec4(position, 1.0);
        vAmp = smoothstep(18.0, 320.0, fieldD(wp0.xz));
        vec3 p = position;
        p.y += (sin(wp0.x*0.0045 + uTime*0.65)*0.30 + sin(wp0.z*0.0065 - uTime*0.82)*0.22) * vAmp;
        vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        vec3 transformed = p;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uSun, uDeep, uMid, uShallow, uSky; uniform float uTime; uniform sampler2D uField; uniform vec4 uRect;
      varying vec3 vW; varying float vAmp;
      #include <fog_pars_fragment>
      float fieldD(vec2 p){ vec2 uv = (p - uRect.xy) / uRect.zw; if(any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 765.0; return texture2D(uField, uv).r * 765.0; }
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float waveH(vec2 p, float t){
        float w = 0.0;
        w += sin(p.x * 0.14 + p.y * 0.09 + t * 1.45) * 0.42;
        w += sin(p.x * -0.09 + p.y * 0.18 - t * 1.15) * 0.34;
        w += (vn(p * 0.18 + vec2(t * 0.38, -t * 0.24)) - 0.5) * 0.85;
        w += (vn(p * 0.48 + vec2(-t * 0.52, t * 0.44)) - 0.5) * 0.42;
        return w;
      }
      void main(){
        vec2 q = vW.xz;
        float dRaw = fieldD(q);
        // Sheltered Le Croisic inner harbor basin: deep Breton harbor blue-teal (no surf foam blanket where fieldD=0)
        float inHarb = (smoothstep(-6680.0, -6640.0, q.x) - smoothstep(-6120.0, -6080.0, q.x)) * (smoothstep(-2720.0, -2680.0, q.y) - smoothstep(-2100.0, -2060.0, q.y));
        float d = mix(dRaw, max(dRaw, 55.0), inHarb);
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 v = toCam / max(dist, 0.001);
        vec3 L = normalize(uSun);
        // Dual-layer scrolling procedural wave normal perturbation (attenuated at far distance to prevent aliasing)
        float att = 1.0 / (1.0 + dist * 0.0018);
        float eps = 0.65;
        float hc = waveH(q, uTime);
        float hx = waveH(q + vec2(eps, 0.0), uTime);
        float hz = waveH(q + vec2(0.0, eps), uTime);
        vec2 grad = vec2(hx - hc, hz - hc) * (0.28 * att);
        // Fine crisp capillary ripples
        grad.x += (cos(q.x * 0.95 + q.y * 0.62 + uTime * 2.6) * 0.032 + cos(q.x * 1.85 - q.y * 1.1 + uTime * 3.4) * 0.018) * att;
        grad.y += (cos(q.y * 0.88 - q.x * 0.54 - uTime * 2.2) * 0.032 + cos(q.y * 1.72 + q.x * 1.25 - uTime * 3.1) * 0.018) * att;
        vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));

        // Smooth depth gradient: turquoise-emerald shallows -> luminous azure-teal -> Atlantic cobalt
        float shallow = 1.0 - smoothstep(0.0, 80.0, d);
        float midT = 1.0 - smoothstep(22.0, 320.0, d);
        vec3 water = mix(uDeep, uMid, smoothstep(0.0, 1.0, midT));
        water = mix(water, uShallow, pow(shallow, 1.05) * 0.95);
        water += vec3(0.02, 0.07, 0.05) * shallow * shallow; // Tidepool-like luminous turquoise over sand

        // Sunlit subsurface turquoise glow on wave crests
        float crest = clamp(hc * 0.35 + 0.5, 0.0, 1.0);
        float sunDiff = max(dot(n, L), 0.0);
        water += vec3(0.04, 0.16, 0.15) * crest * (0.45 + 0.55 * shallow) * att;
        water *= 0.86 + 0.24 * sunDiff;

        // Realistic Fresnel sky reflection
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 4.2);
        vec3 col = mix(water, uSky, fres * 0.52);

        // Crisp sunlit specular + sparkling wave glints (Zwift coastal feel)
        vec3 H = normalize(L + v);
        float ndh = max(dot(n, H), 0.0);
        float broadSpec = pow(ndh, 38.0) * 0.45;
        float sharpSpec = pow(ndh, 210.0) * 1.55;
        // Micro-glints on sunlit wave facets
        float cs = 1.15 / (1.0 + dist * 0.008);
        vec2 cell = floor(q * cs);
        float r1 = h21(cell + floor(uTime * 5.0 + h21(cell) * 6.0));
        vec2 fc = fract(q * cs) - 0.5;
        float dotm = 1.0 - smoothstep(0.06, 0.32, length(fc));
        vec3 nf = normalize(n + vec3(r1 - 0.5, 0.0, h21(cell.yx + r1) - 0.5) * 0.55);
        float spark = pow(max(dot(nf, H), 0.0), 90.0);
        float glint = smoothstep(0.28, 0.72, spark) * step(0.45, r1) * dotm;
        // Subtle sunlit ripple highlights even away from direct sun path
        float rippleHi = smoothstep(0.56, 0.88, crest) * (0.14 + 0.14 * shallow) * att;
        col += vec3(1.0, 0.98, 0.91) * (broadSpec + sharpSpec + glint * 1.45) + vec3(0.85, 0.97, 1.0) * rippleHi;

        // Soft organic animated shoreline foam lace (never harsh solid harbor blobs)
        float nz = vn(q * 0.14 + vec2(uTime * 0.18, -uTime * 0.12)) * 0.55 + vn(q * 0.42 - uTime * 0.28) * 0.45;
        float surge = sin(uTime * 1.35 + vn(q * 0.03) * 6.0) * 0.7;
        float edgeBand = 1.0 - smoothstep(0.0, 1.8 + nz * 2.6 + surge * 0.5, d);
        float lace = smoothstep(0.32, 0.75, nz) * edgeBand;
        float innerEdge = (1.0 - smoothstep(0.0, 1.1 + nz * 0.9, d)) * 0.92;
        float waveLine = smoothstep(0.86, 0.96, sin(d * 0.38 - uTime * 1.55 + nz * 3.2)) * smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(8.0, 26.0, d)) * (0.45 + 0.55 * nz);
        float foam = clamp(max(innerEdge, lace * 0.85) + waveLine * 0.55, 0.0, 1.0);
        col = mix(col, vec3(0.98, 0.99, 1.0), foam * 0.88);

        float alpha = mix(0.97, 0.68, shallow * shallow);
        alpha = max(alpha, foam * 0.92);
        alpha = max(alpha, min(1.0, sharpSpec + glint));
        alpha = mix(alpha, 1.0, fres * 0.42);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.uField.value = fieldTex;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(cx, SEA, cz); mesh.renderOrder = 1; mesh.frustumCulled = false;
  scene.add(mesh);
  return { mesh, mat };
}

// Atmosphère : ciel azur lumineux, nuages cumulus sculptés, brume chaude d'horizon (style côte ensoleillée).
export function coastAtmosphere(scene, renderer, sun, sunDir) {
  const before = new Set(scene.children);
  const res = normandyAtmosphere(scene, renderer, sun, sunDir);
  // Warm sunny directional + hemisphere lighting (lively sand/rocks/grass without clipping pure white walls)
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 32), THREE.MathUtils.degToRad(-32));
  sun.color.set(0xfff1d6);
  sun.intensity = 2.65;
  scene.traverse((o) => {
    if (o.isHemisphereLight) {
      o.color.set(0xc0e2ff);
      o.groundColor.set(0xd9c394);
      o.intensity = 1.35;
    }
  });
  for (const c of scene.children) if (!before.has(c) && c.isMesh && c.geometry?.parameters?.radius === 90) c.visible = false;
  scene.background = new THREE.Color(0xdbeaf3);
  // Horizon-matched atmospheric distance fog (smoothly blends distant headlands & buildings)
  scene.fog = new THREE.FogExp2(new THREE.Color(0xdbeaf3), 0.00050);
  renderer.toneMappingExposure = 1.08;
  seasideSky(res);
  return res;
}

// Azure sky dome + sculpted fluffy white cumulus clouds + warm horizon glow (0 extra draw calls)
function seasideSky(res) {
  const dome = res?.dome; if (!dome) return;
  const U = dome.material.uniforms;
  U.uHorizon.value.set(0xddeff6);
  U.uMid.value.set(0x66b2eb);
  U.uTop.value.set(0x2574cc);
  dome.material.fragmentShader = `
    uniform vec3 uHorizon, uMid, uTop, uDisc, uHalo, uSun;
    varying vec3 vDir;
    float skHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float skNoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(skHash(i), skHash(i + vec2(1.0, 0.0)), f.x),
                 mix(skHash(i + vec2(0.0, 1.0)), skHash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float skFbm(vec2 p){
      float s = 0.0, a = 0.52;
      for (int i = 0; i < 5; i++) {
        s += a * skNoise(p);
        p = p * 2.03 + vec2(3.1, 7.4);
        a *= 0.48;
      }
      return s;
    }
    // Distinct billowy cumulus banks: macro cloud islands modulated by rounded puffy cauliflower lobes
    float cumulusDensity(vec2 p){
      float macro = skFbm(p * 0.58 + vec2(1.7, -2.3));
      float puffs = skFbm(p * 1.85 + vec2(macro * 0.9, -macro * 0.7));
      float detail = skNoise(p * 4.2 + vec2(2.1, 5.3));
      return macro * 0.58 + puffs * 0.30 + detail * 0.12;
    }
    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);
      // Bright sunny azure sky fading cleanly to warm sunlit pale-cyan horizon
      vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.19, h));
      c = mix(c, uTop, smoothstep(0.14, 0.68, h));
      // Soft natural atmospheric sun glow
      vec3 sunN = normalize(uSun);
      float s = max(dot(d, sunN), 0.0);
      c += vec3(1.0, 0.96, 0.86) * (pow(s, 9.0) * 0.14 + pow(s, 72.0) * 0.32 + pow(s, 480.0) * 0.55);

      if (d.y > -0.02) {
        // Project onto curved sky plane so distinct cumulus banks sit cleanly above the horizon (~65% clear blue sky)
        vec2 p = d.xz / (max(d.y, 0.0) + 0.36) * 0.82;
        float raw = cumulusDensity(p);
        float band = smoothstep(0.012, 0.075, d.y) * (1.0 - smoothstep(0.36, 0.64, d.y));
        // Higher threshold -> crisp, distinct fluffy white cumulus clouds with wide sunlit azure sky between them
        float cov = smoothstep(0.525, 0.595, raw) * band;
        // Volumetric-feeling sunlit white tops & soft cool-blue-grey bases
        vec2 sunOff = sunN.xz * 0.09;
        float rawSun = cumulusDensity(p + sunOff);
        float topLit = clamp((raw - rawSun) * 4.5 + 0.52 + d.y * 0.65, 0.0, 1.0);
        vec3 cloudTop = vec3(1.0, 0.996, 0.98);
        vec3 cloudBase = vec3(0.75, 0.83, 0.92);
        vec3 cc = mix(cloudBase, cloudTop, smoothstep(0.18, 0.80, topLit));
        // Bright crisp white cauliflower core
        cc = mix(cc, cloudTop, smoothstep(0.59, 0.72, raw) * 0.62);
        // Blend low horizon cloud edges gently into horizon mist
        cc = mix(uHorizon, cc, smoothstep(0.01, 0.09, d.y));
        c = mix(c, cc, cov * 0.96);
        // Warm pale horizon atmospheric haze band
        c = mix(c, uHorizon, (1.0 - smoothstep(0.0, 0.065, d.y)) * 0.52);
      }
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  dome.material.needsUpdate = true;
  for (const c of res.clouds || []) c.visible = false;
}

// ---------- rochers de granite (estran rocheux IGN + pied de côte) ----------
export function addCoastRocks(scene, track, terrain, max = 3800) {
  const list = [];
  for (let tries = 0; tries < max * 32 && list.length < max; tries++) {
    const d = rand() * track.length, s0 = sampleAlong(track, d);
    const off = (rand() - 0.5) * 2 * (14 + rand() * 320);
    const x = s0.x - s0.tz * off + (rand() - 0.5) * 24, z = s0.z + s0.tx * off + (rand() - 0.5) * 24;
    const k = terrain.classAt(x, z);
    let ok = k === 3;
    if (!ok && (k === 0 || k === 2 || k === 10 || k === 11)) { // terre, sable ou dune au contact d'un estran rocheux / côte sauvage
      for (let a = 0; a < 6 && !ok; a++) { const ang = a * 1.047; ok = terrain.classAt(x + Math.cos(ang) * 12, z + Math.sin(ang) * 12) === 3; }
      if (ok && rand() < 0.38) ok = false;
    }
    if (!ok || terrain.distTo(x, z) < 9.0) continue;
    const big = rand() < 0.24, s = big ? 2.1 + rand() * 3.3 : 0.75 + rand() * 1.75;
    const y = Math.max(terrain.heightAt(x, z), terrain.SEA - 1.1) - s * 0.32;
    list.push({ x, y, z, s, sy: 0.42 + rand() * 0.46, r: rand() * 6.28, t: rand() });
  }
  const geo = new THREE.DodecahedronGeometry(1, 0), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = 0.80 + 0.32 * vnoise(v.x * 2.1 + 3, v.z * 2.1 + v.y * 1.6);
    v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02, flatShading: true });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  // Warm sunlit Atlantic granite & golden-ochre coastal boulders
  const A = new THREE.Color(0xc4a27b), B = new THREE.Color(0x968574), ROSE = new THREE.Color(0xc59072);
  instChunks(scene, geo, mat, list, (im, i, r) => {
    q.setFromEuler(e.set(rand() * 0.35, r.r, rand() * 0.35));
    im.setMatrixAt(i, m.compose(new THREE.Vector3(r.x, r.y, r.z), q, new THREE.Vector3(r.s, r.s * r.sy, r.s)));
    col.copy(A).lerp(B, r.t); if (rand() < 0.32) col.lerp(ROSE, 0.42);
    im.setColorAt(i, col.offsetHSL(0, 0, (rand() - 0.5) * 0.07));
  }, false);
  return list.length;
}

// InstancedMesh découpés en carrés de 800 m : le frustum culling écarte ce qui est hors champ (PC faible)
function instChunks(scene, geo, mat, items, fill, cast = true) {
  const groups = new Map();
  for (const it of items) { const k = `${Math.floor(it.x / 1200)},${Math.floor(it.z / 1200)}`; (groups.get(k) || groups.set(k, []).get(k)).push(it); }
  const meshes = [];
  for (const list of groups.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => fill(im, i, it));
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); im.castShadow = cast; im.receiveShadow = true;
    im.userData.cat = 'veg'; scene.add(im); meshes.push(im);
  }
  return meshes;
}

function sampleAlong(track, d) {
  const { pts, cum } = track; let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const A = pts[lo], B = pts[hi], s = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / s;
  return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, tx: (B.x - A.x) / s, tz: (B.z - A.z) / s };
}

// ---------- bâtiments BD TOPO (emprise orientée + hauteur réelle) ----------
export function addCoastBuildings(scene, track, terrain, maxDist = 220) {
  const list = [];
  for (const [lat, lon, w, l, ang, h, d] of terrain.assets.buildings) {
    if (d > maxDist) continue;
    const [x, z] = terrain.toXZ(lat, lon);
    // emprise qui touche la chaussée (écart GPS) : on saute
    const ca = Math.cos(ang), sa = Math.sin(ang); let clash = terrain.distTo(x, z) < 4;
    for (const [u, v] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      if (clash) break;
      const px = x + (u * w * ca - v * l * sa), pz = z - (u * w * sa + v * l * ca);
      clash = terrain.distTo(px, pz) < 3.6;
    }
    if (clash) continue;
    let y = Infinity;
    for (const [u, v] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) y = Math.min(y, terrain.heightAt(x + (u * w * ca - v * l * sa), z - (u * w * sa + v * l * ca)));
    list.push({ x, z, y: y - 0.2, w, l, ang, h });
  }
  const houses = list.filter((b) => b.h <= 12), blocks = list.filter((b) => b.h > 12);
  const body = new THREE.BoxGeometry(1, 1, 1); body.translate(0, 0.5, 0);
  const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const blockMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  blockMat.onBeforeCompile = (sh) => { // étages + fenêtres procéduraux (immeubles du front de mer)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * instanceMatrix * vec4(transformed,1.0)).xyz; vWN = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (abs(vWN.y) < 0.5) {
          float fy = fract(vWP.y / 3.0); float fx = fract((vWP.x + vWP.z) / 3.2);
          float win = step(0.3, fy) * step(fy, 0.8) * step(0.2, fx) * step(fx, 0.8);
          float balcony = step(0.0, fy) * step(fy, 0.12);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.30, 0.38), win * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97), balcony * 0.6);
        }`);
  };
  const roofGeo = makeRoofGeometry();
  const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true, side: THREE.DoubleSide });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const walls = [0xf4f1ea, 0xf0e9da, 0xe8dcc4, 0xfbfaf6].map((v) => new THREE.Color(v));
  const slate = [0x3b414b, 0x474e59, 0x535a66].map((v) => new THREE.Color(v)), tile = new THREE.Color(0xa65a3e);
  houses.forEach((b) => { if (b.l > b.w) { [b.w, b.l] = [b.l, b.w]; b.ang += Math.PI / 2; } b.wall = Math.max(2.6, b.h * 0.68); b.roofH = Math.min(b.l * 0.45, Math.max(1.6, b.h - b.wall)); });
  instChunks(scene, body, wallMat, houses, (im, i, b) => {
    q.setFromAxisAngle(up, b.ang);
    im.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w, b.wall + 0.2, b.l)));
    im.setColorAt(i, walls[Math.floor(hash(b.x, b.z) * 4)]);
  });
  instChunks(scene, roofGeo, roofMat, houses, (im, i, b) => {
    q.setFromAxisAngle(up, b.ang);
    im.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y + b.wall + 0.2, b.z), q, new THREE.Vector3(b.w * 1.04, b.roofH, b.l * 1.08)));
    im.setColorAt(i, hash(b.z, b.x) < 0.12 ? tile : slate[Math.floor(hash(b.x * 0.3, b.z) * 3)]);
  });
  instChunks(scene, body, blockMat, blocks, (im, i, b) => {
    q.setFromAxisAngle(up, b.ang);
    im.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w, b.h + 0.2, b.l)));
    im.setColorAt(i, c.setHex(0xf2eee4).offsetHSL(0, 0, (hash(b.x, b.z) - 0.5) * 0.06));
  });
  terrain.houses = list;
  const occ = new Set(), G = 6;
  for (const b of list) { const r = Math.ceil(Math.max(b.w, b.l) / 2 / G) + 1; const cx = Math.floor(b.x / G), cz = Math.floor(b.z / G); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) occ.add(`${cx + i},${cz + j}`); }
  terrain._onBuilding = (x, z) => occ.has(`${Math.floor(x / G)},${Math.floor(z / G)}`);
  return { houses: houses.length, blocks: blocks.length };
}


// Upgraded maritime-pine bough texture: lush multi-toned sunlit needle clusters (alpha cut-out)
function pineBoughTexture() {
  let sd = 321; const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  // Subtle dark pine interior backing so crowns read solid and lush from eye level
  const blob = (cx, cy, rx, ry, col) => {
    g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  };
  blob(128, 132, 74, 56, '#1e4522');
  blob(84, 152, 54, 42, '#224d26');
  blob(174, 150, 54, 42, '#224d26');
  blob(128, 92, 66, 48, '#2b5f2c');
  // Branch structure
  g.strokeStyle = '#5c3c24'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 246); g.quadraticCurveTo(124, 180, 128, 120); g.stroke();
  const tuft = (cx, cy, rx, ry, count) => {
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd());
      const px = cx + Math.cos(a) * rx * rr, py = cy + Math.sin(a) * ry * rr;
      const dir = -Math.PI / 2 + (rnd() - 0.5) * 2.4 + (px - cx) / rx * 0.7;
      const l = 9 + rnd() * 12;
      // Top of cluster catches warm sunlight, bottom holds rich pine shadow
      const heightBias = 1.0 - (py / 256);
      const tone = rnd() * 0.65 + heightBias * 0.45;
      g.strokeStyle = tone < 0.34 ? '#1b4220' : tone < 0.62 ? '#2f6b30' : tone < 0.84 ? '#4d8738' : '#76a648';
      g.lineWidth = 2.2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(dir) * l, py + Math.sin(dir) * l); g.stroke();
    }
  };
  tuft(128, 86, 78, 56, 220);
  tuft(76, 134, 64, 48, 170);
  tuft(180, 132, 64, 48, 170);
  tuft(128, 154, 72, 46, 160);
  tuft(128, 54, 52, 34, 110);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// Multi-tier organic umbrella maritime-pine crown: crossed & gently domed bough cards (20 tris, full silhouette from eye level!)
function pineCrownCards() {
  const parts = [];
  const addCard = (w, h, rx, ry, rz, tx, ty, tz) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(tx, ty, tz);
    parts.push(g);
  };
  // Lower spreading umbrella skirt (3 angled outward-tilted cards)
  for (let k = 0; k < 3; k++) {
    const a = k * (Math.PI * 2 / 3) + 0.25;
    addCard(1.30, 0.96, -0.42, a, 0, Math.sin(a) * 0.20, 0.30 + (k % 2) * 0.07, Math.cos(a) * 0.20);
  }
  // Mid full billowing crown (3 crossed vertical-ish cards -> full volume from every rider angle)
  for (let k = 0; k < 3; k++) {
    const a = k * (Math.PI / 3) + 0.15;
    addCard(1.42, 1.08, -0.16, a, 0, 0, 0.60 + (k % 2) * 0.07, 0);
  }
  // Upper sunlit umbrella cap (1 domed top card)
  addCard(1.24, 1.24, -Math.PI / 2 + 0.18, 0.5, 0, 0, 0.94, 0);

  const P = [], U = [];
  for (const g of parts) {
    const gg = g.index ? g.toNonIndexed() : g, p = gg.attributes.position, u = gg.attributes.uv;
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); U.push(u.getX(i), u.getY(i)); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.computeVertexNormals();
  // Bias normals softly upward/outward so foliage catches warm sunlight evenly instead of dark flat backface banding
  const N = geo.attributes.normal;
  for (let i = 0; i < N.count; i++) {
    const vx = P[i * 3], vy = P[i * 3 + 1] - 0.35, vz = P[i * 3 + 2];
    const len = Math.hypot(vx, vy + 0.65, vz) || 1;
    N.setXYZ(i, vx / len, (vy + 0.65) / len, vz / len);
  }
  return geo;
}

// ---------- pins maritimes (bois IGN) + tamaris/arbustes (haies) ----------
export function addCoastVegetation(scene, track, terrain, max = 4500) {
  const pines = [], shrubs = [];
  for (let tries = 0; tries < max * 25 && pines.length + shrubs.length < max; tries++) {
    const d = rand() * track.length, s0 = sampleAlong(track, d);
    const off = (rand() < 0.5 ? -1 : 1) * (8 + rand() * 320);
    const x = s0.x - s0.tz * off, z = s0.z + s0.tx * off;
    const k = terrain.classAt(x, z);
    if (k !== 6 && k !== 9 && !(k === 0 && rand() < 0.03)) continue;
    if (terrain.distTo(x, z) < 7.0) continue;
    if (terrain._onBuilding && terrain._onBuilding(x, z)) continue;
    const y = terrain.heightAt(x, z);
    if (k === 6) pines.push({ x, y, z, s: 0.8 + rand() * 0.6 }); else shrubs.push({ x, y, z, s: 0.7 + rand() * 0.8 });
  }
  // bois IGN proches du tracé (< 260 m) : semis régulier pour que les pinèdes soient pleines
  { const t0 = performance.now(); const CM = terrain.meta.cls, CD = terrain.assets.cls.data; let scanned = 0;
    const nearWood = nearTrackCells(track, 280);
    for (let j = 0; j < CM.ny; j += 2) for (let i = 0; i < CM.nx; i += 2) {
      if (CD[j * CM.nx + i] !== 6 || rand() > 0.55) continue;
      const [x0, z0] = terrain.toXZ(CM.latN - j * CM.step, CM.lonW + i * CM.step), x = x0 + (rand() - 0.5) * 9, z = z0 + (rand() - 0.5) * 12;
      if (!nearWood.has(x, z)) continue; scanned++;
      const dr = terrain.distNear(x, z, 280); if (dr < 7.0 || dr > 260) continue;
      if (terrain._onBuilding && terrain._onBuilding(x, z)) continue;
      pines.push({ x, y: terrain.heightAt(x, z), z, s: 0.8 + rand() * 0.6 });
    }
    console.log('PHASE veg-ign-wood', (performance.now() - t0).toFixed(0) + 'ms', 'scanned', scanned, 'pines', pines.length); }
  const trunk = new THREE.CylinderGeometry(0.16, 0.34, 1, 5, 1, true); trunk.translate(0, 0.5, 0);
  const crown = pineCrownCards();
  // Organic coastal hedgerow / tamarisk shrub cards (4 intersecting cards = 8 tris vs 20-tri faceted icosahedron)
  const bush = (() => {
    const parts = [], w = 1.6, h = 1.25;
    for (let k = 0; k < 3; k++) {
      const p = new THREE.PlaneGeometry(w, h);
      p.translate(0, h * 0.46, 0);
      p.rotateX(0.14);
      p.rotateY(k * Math.PI / 3 + 0.2);
      parts.push(p.toNonIndexed());
    }
    const cap = new THREE.PlaneGeometry(w * 0.88, w * 0.82);
    cap.rotateX(-Math.PI / 2 + 0.18);
    cap.translate(0, h * 0.48, 0);
    parts.push(cap.toNonIndexed());
    const P = [], U = [], N = [];
    for (const p of parts) { const a = p.attributes.position, u = p.attributes.uv; for (let i = 0; i < a.count; i++) { P.push(a.getX(i), a.getY(i), a.getZ(i)); U.push(u.getX(i), u.getY(i)); N.push(0, 1, 0); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    return g;
  })();
  const shrubTex = (() => {
    let sd = 331; const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    g.fillStyle = 'rgba(78,108,52,0)'; g.fillRect(0, 0, W, H);
    // layered feathery coastal foliage sprigs forming an irregular natural bush silhouette
    for (let k = 0; k < 95; k++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.65);
      const cx = W * 0.5 + Math.cos(a) * W * 0.36 * d;
      const cy = H * 0.62 + Math.sin(a) * H * 0.34 * d - (1 - d) * 14;
      if (cy > H - 4 || cy < 16) continue;
      const rx = 10 + r() * 14, ry = 7 + r() * 10;
      const top = 1 - Math.max(0, Math.min(1, cy / H));
      const c = top > 0.58 ? (r() < 0.5 ? '#6d9148' : '#80a357') : top > 0.35 ? '#527437' : '#3a5727';
      g.fillStyle = c; g.beginPath(); g.ellipse(cx, cy, rx, ry, a + (r() - 0.5), 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.premultiplyAlpha = false; return t;
  })();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5036, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ map: shrubTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.92 });
  const crownMat = new THREE.MeshStandardMaterial({ map: pineBoughTexture(), alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.88 });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  pines.forEach((p) => { p.h = 7.5 + rand() * 5.5; p.tx = (rand() - 0.5) * 0.14; p.tz = (rand() - 0.5) * 0.14; p.r = rand() * 6; p.c = (rand() - 0.5) * 0.08; });
  const vegT = instChunks(scene, trunk, trunkMat, pines, (im, i, p) => {
    q.setFromEuler(e.set(p.tx, 0, p.tz));
    im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y - 0.25, p.z), q, new THREE.Vector3(p.s, p.h * p.s, p.s)));
  }, false);
  const vegC = instChunks(scene, crown, crownMat, pines, (im, i, p) => {
    q.setFromEuler(e.set(p.tx * 0.4, p.r, p.tz * 0.4));
    im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y + (p.h - 2.6) * p.s, p.z), q, new THREE.Vector3(5.2 * p.s, 4.2 * p.s, 5.2 * p.s)));
    // Light warm tint so the lush sunlit pine needle texture shines cleanly instead of multiplying to black
    im.setColorAt(i, c.setHex(0xebf4dc).offsetHSL((rand() - 0.5) * 0.03, 0, p.c));
  }, false);
  const vegB = instChunks(scene, bush, leafMat, shrubs, (im, i, p) => {
    q.setFromEuler(e.set(0, rand() * 6, 0));
    im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y - 0.14, p.z), q, new THREE.Vector3(1.55 * p.s, 1.25 * p.s, 1.55 * p.s)));
    im.setColorAt(i, c.setHex(rand() < 0.4 ? 0xdbe6c8 : 0xc6d8b4).offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.08));
  }, false);
  const all = [...vegT.map((m) => [m, 550]), ...vegC.map((m) => [m, 2500]), ...vegB.map((m) => [m, 1200])];
  const update = (cam) => { for (const [m, D] of all) { const c = m.boundingSphere.center, r = m.boundingSphere.radius; const d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z) - r; m.visible = d < D; } };
  return { pines: pines.length, shrubs: shrubs.length, update };
}

// Bas-côtés : trottoir/promenade clair plutôt que l'herbe (villes et front de mer)
export function recolorVerges(scene) {
  let n = 0;
  scene.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0x7fb856) { o.material.color.setHex(0xc9c2b2); n++; } });
  return n;
}
