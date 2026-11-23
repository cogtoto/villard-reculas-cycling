// Route côtière Pornichet–Le Croisic : une seule chaussée (aller-retour fusionné),
// aspect ville (asphalte lisse + trottoir beige) en agglomération, asphalte
// craquelé et bas-côtés graviers/herbe (comme Villard) hors agglomération.
// La mer et la plage ne sont pas touchées.
import * as THREE from 'three';
import { ROAD_Y_LIFT, ROAD_VERGE_LIFT, ROAD_WIDTH } from './road-corridor.js';
import { makeAsphaltTexture, makeShoulderTexture } from './road-surface.js';

const ROAD_TILE_M = 12;
const SH_UNDER = 0.45, SH_W = 2.6;
const TOWN_VERGE = 0.9;
const TOWN_VERGE_COL = 0xc9c2b2; // même beige que recolorVerges (trottoir / promenade)
const APRON_PAVE = 3.6;          // promenade juste à côté de la chaussée unique
const APRON_MAX = 18;            // recouvre l'ancienne 2e chaussée + terre-plein

function normalsOf(pts) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1;
    return [-tz / L, tx / L];
  });
}

// Segments dessinables : on saute les points collés (dup) pour ne pas retracer
// l'autre sens, ni tracer la diagonale au moment de la fusion.
function liveIndices(pts) {
  const idx = [];
  for (let i = 0; i < pts.length - 1; i++) {
    if (pts[i].dup || pts[i + 1].dup) continue;
    const k = i * 2;
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  return idx;
}

function ribbon(pts, cum, normals, offA, offB, yLift, uA, uB, vScale, index) {
  const n = pts.length;
  const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [nx, nz] = normals[i], p = pts[i];
    pos.set([p.x + nx * offA, p.y + yLift, p.z + nz * offA, p.x + nx * offB, p.y + yLift, p.z + nz * offB], i * 6);
    uv.set([uA, cum[i] / vScale, uB, cum[i] / vScale], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

function paveTex() {
  const W = 256, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), D = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, u = x / W, v = y / H;
    const jx = Math.abs((u * 8) % 1 - 0.5), jy = Math.abs((v * 6) % 1 - 0.5);
    const joint = (jx > 0.46 || jy > 0.46) ? -18 : 0;
    const n = (Math.sin(x * 0.7 + y * 0.3) + Math.sin(x * 1.3 - y * 0.9)) * 3;
    const g0 = 201 + n + joint + (Math.random() - 0.5) * 8;
    D[o] = g0; D[o + 1] = g0 - 6; D[o + 2] = g0 - 16; D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function lawnTex() {
  const W = 256, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), D = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    const b = (Math.random() - 0.5) * 22;
    D[o] = 127 + b; D[o + 1] = 168 + b * 0.8; D[o + 2] = 86 + b * 0.4; D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}

// Ville : Pornichet / La Baule (toute la baie), noyaux denses du Pouliguen et du Croisic.
// Côte Sauvage, falaises, presqu'île : campagne, même s'il y a des maisons le long de la mer.
function urbanMask(track, terrain) {
  const { pts, cum } = track, n = pts.length, raw = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = pts[i], lon = terrain.toLL(p.x, p.z)[1];
    if (lon > -2.415) { raw[i] = 1; continue; }               // Pornichet + baie de La Baule
    let built = 0, tot = 0, nearNat = false;
    for (let a = 0; a < 12; a++) {
      const c = Math.cos(a * 0.5236), s = Math.sin(a * 0.5236);
      for (const r of [14, 30, 55, 80]) {
        const k = terrain.classAt(p.x + c * r, p.z + s * r);
        tot++; if (k === 7) built++;
        if (r >= 30 && (k === 1 || k === 2 || k === 3 || k === 4)) nearNat = true;
      }
    }
    const lat = terrain.toLL(p.x, p.z)[0], dens = built / tot;
    // Le Pouliguen (port / rues), pas la Côte Sauvage plus au sud
    if (lon > -2.438 && lon <= -2.415 && lat > 47.268 && dens > 0.12) raw[i] = 1;
    else if (dens > 0.26 && !nearNat) raw[i] = 1;             // rues denses à l'intérieur des terres
    else if (dens > 0.32 && lat > 47.285 && lon < -2.497 && lon > -2.520) raw[i] = 1; // centre du Croisic
  }
  // lissage le long du tracé : trous < 90 m refermés, îlots < 90 m ignorés
  const out = new Uint8Array(n);
  const within = (i, want) => {
    for (let j = i - 1; j >= 0 && cum[i] - cum[j] <= 90; j--) if (raw[j] === want) return true;
    for (let j = i + 1; j < n && cum[j] - cum[i] <= 90; j++) if (raw[j] === want) return true;
    return false;
  };
  for (let i = 0; i < n; i++) out[i] = raw[i] ? (within(i, 0) && !within(i, 1) ? 0 : 1) : (within(i, 1) && !within(i, 0) ? 1 : 0);
  return out;
}

function seaSign(terrain, p, nx, nz) {
  let sea = 0;
  for (let r = 20; r <= 220; r += 20) {
    const a = terrain.classAt(p.x + nx * r, p.z + nz * r), b = terrain.classAt(p.x - nx * r, p.z - nz * r);
    const nat = (k) => k === 1 || k === 2 || k === 8;
    sea += (nat(a) ? 1 : 0) - (nat(b) ? 1 : 0);
  }
  return sea >= 0 ? 1 : -1;
}

function apronReach(terrain, p, nx, nz, sg, stop = (k) => k === 1 || k === 2 || k === 8 || k === 7) {
  for (let r = 4; r <= APRON_MAX; r += 1) {
    const k = terrain.classAt(p.x + nx * sg * r, p.z + nz * sg * r);
    if (stop(k)) return Math.max(6, r - 2); // s'arrête avant plage / mer / bâtiments
  }
  return APRON_MAX;
}

function nudgeOffBeach(pts, normals, terrain) {
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const [lat, lon] = terrain.toLL(p.x, p.z);
    // uniquement la baie de La Baule : ailleurs (ports, estran) on ne déplace pas le tracé
    if (lat < 47.276 || lat > 47.284 || lon < -2.407 || lon > -2.372) continue;
    const k0 = terrain.classAt(p.x, p.z);
    if (k0 !== 1 && k0 !== 2 && k0 !== 8) continue;
    const [nx, nz] = normals[i], sea = seaSign(terrain, p, nx, nz);
    for (let r = 1; r <= 10; r++) {
      const x = p.x - nx * sea * r, z = p.z - nz * sea * r, k = terrain.classAt(x, z);
      if (k !== 1 && k !== 2 && k !== 8) { p.x = x; p.z = z; n++; break; }
    }
  }
  return n;
}


function makeClassicAsphalt() {
  const s = 512, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const g = cv.getContext('2d'), img = g.createImageData(s, s);
  const hash = (x, y) => { const k = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return k - Math.floor(k); };
  const vnoise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y) => { let s2 = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { s2 += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s2; };
  for (let i = 0; i < s * s; i++) {
    const x = i % s, y = (i / s) | 0;
    const aggregate = fbm(x * 0.08, y * 0.08) * 18, wear = fbm(x * 0.02, y * 0.02) * 10;
    const gravel = (Math.random() < 0.015 ? 25 : 0);
    const v = 48 + aggregate + wear + gravel + Math.random() * 8;
    img.data.set([v, v + 1, v + 3, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildCoastRoad(scene, track, width = ROAD_WIDTH, terrain) {
  const { pts, cum } = track, n = pts.length, h = width / 2, side = THREE.DoubleSide;
  const normals = normalsOf(pts);
  const nudged = nudgeOffBeach(pts, normals, terrain);
  if (nudged) normalsOf(pts).forEach((v, i) => { normals[i] = v; });
  const urban = urbanMask(track, terrain);
  const live = liveIndices(pts);
  const townIdx = [], countryIdx = [];
  for (let i = 0; i < n - 1; i++) {
    if (pts[i].dup || pts[i + 1].dup) continue;
    const k = i * 2, tri = [k, k + 2, k + 1, k + 1, k + 2, k + 3];
    (urban[i] || urban[i + 1] ? townIdx : countryIdx).push(...tri);
  }

  const matOpts = { roughness: 0.95, metalness: 0, side, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 };
  if (townIdx.length) {
    const asphalt = makeClassicAsphalt();
    const g = ribbon(pts, cum, normals, h, -h, ROAD_Y_LIFT, 0, 1, 6, townIdx);
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0, side, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 }));
    road.receiveShadow = true; road.frustumCulled = false; road.renderOrder = 3; scene.add(road);
    const vergeMat = new THREE.MeshStandardMaterial({
      color: TOWN_VERGE_COL, roughness: 1, side,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4
    });
    for (const [a, b] of [[h + TOWN_VERGE, h], [-h, -h - TOWN_VERGE]]) {
      const vg = ribbon(pts, cum, normals, a, b, ROAD_VERGE_LIFT, 0, 1, ROAD_TILE_M, townIdx);
      const m = new THREE.Mesh(vg, vergeMat);
      m.renderOrder = 2; m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
    }
  }
  if (countryIdx.length) {
    const OVER = 0.3;
    const asphalt = makeAsphaltTexture(width + OVER * 2, ROAD_TILE_M);
    const g = ribbon(pts, cum, normals, h + OVER, -h - OVER, ROAD_Y_LIFT, 0, 1, ROAD_TILE_M, countryIdx);
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: asphalt, ...matOpts, alphaTest: 0.5 }));
    road.receiveShadow = true; road.frustumCulled = false; road.renderOrder = 3; scene.add(road);
    const turf = { meadow: [142, 160, 104], meadowDark: [118, 140, 86] }; // moins acidulé que Villard, plus proche du gazon côtier
    const texDown = makeShoulderTexture(SH_W, ROAD_TILE_M, SH_UNDER, false, turf);
    const texUp = makeShoulderTexture(SH_W, ROAD_TILE_M, SH_UNDER, true, turf);
    const shMat = (map) => new THREE.MeshStandardMaterial({
      map, roughness: 1, side, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4
    });
    const mats = [shMat(texDown), shMat(texUp)];
    for (const s of [1, -1]) {
      const inner = s * (h - SH_UNDER), outer = s * (h - SH_UNDER + SH_W);
      const sg = ribbon(pts, cum, normals, inner, outer, ROAD_VERGE_LIFT, 0, 1, ROAD_TILE_M, []);
      const up = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const [nx, nz] = normals[i], p = pts[i];
        up[i] = terrain.heightAt(p.x + nx * s * 17, p.z + nz * s * 17) - p.y > 1.2 ? 1 : 0;
      }
      const lists = [[], []];
      for (let i = 0; i < n - 1; i++) {
        if (pts[i].dup || pts[i + 1].dup) continue;
        if (urban[i] && urban[i + 1]) continue;
        const k = i * 2; lists[up[i]].push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      sg.setIndex([...lists[0], ...lists[1]]);
      sg.clearGroups(); sg.addGroup(0, lists[0].length, 0); sg.addGroup(lists[0].length, lists[1].length, 1);
      sg.computeVertexNormals();
      const mesh = new THREE.Mesh(sg, mats);
      mesh.renderOrder = 2; mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
    }
  }

  // Baie de La Baule : la chaussée unique est côté mer. On recouvre l'ancienne
  // bande landward (côté immeubles) par une promenade puis de la pelouse,
  // sans avancer sur la plage ni sur les bâtiments.
  const apronPave = [], apronLawn = [];
  const stopLand = (k) => k === 7 || k === 1 || k === 2 || k === 8;
  for (let i = 0; i < n - 1; i++) {
    if (pts[i].dup || pts[i + 1].dup) continue;
    const lon0 = terrain.toLL(pts[i].x, pts[i].z)[1], lon1 = terrain.toLL(pts[i + 1].x, pts[i + 1].z)[1];
    if (lon0 > -2.372 && lon1 > -2.372) continue;           // trop à l'est (Pornichet hors baie large)
    if (lon0 < -2.407 && lon1 < -2.407) continue;           // ouest de la baie
    if (!urban[i] && !urban[i + 1]) continue;
    const sea = seaSign(terrain, pts[i], normals[i][0], normals[i][1]);
    const sg = -sea; // vers les immeubles, pas vers la mer
    const reach = Math.min(apronReach(terrain, pts[i], normals[i][0], normals[i][1], sg, stopLand),
      apronReach(terrain, pts[i + 1], normals[i + 1][0], normals[i + 1][1], sg, stopLand));
    if (reach < h + TOWN_VERGE + 3) continue;
    const k = i * 2, tri = [k, k + 2, k + 1, k + 1, k + 2, k + 3];
    apronPave.push({ i, sg, inner: sg * (h + TOWN_VERGE - 0.05), outer: sg * (h + TOWN_VERGE + APRON_PAVE), tri });
    if (reach > h + TOWN_VERGE + APRON_PAVE + 1) {
      apronLawn.push({ i, sg, inner: sg * (h + TOWN_VERGE + APRON_PAVE - 0.15), outer: sg * reach, tri });
    }
  }
  const addApron = (items, innerOf, outerOf, mat) => {
    if (!items.length) return 0;
    const idx = []; for (const it of items) idx.push(...it.tri);
    // ruban à largeur variable : on écrit les offsets par point
    const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4);
    const used = new Set(items.map((it) => it.i).concat(items.map((it) => it.i + 1)));
    for (let i = 0; i < n; i++) {
      const [nx, nz] = normals[i], p = pts[i];
      const hit = items.find((it) => it.i === i || it.i + 1 === i);
      const inner = hit ? innerOf(hit) : 0, outer = hit ? outerOf(hit) : 0;
      pos.set([p.x + nx * inner, p.y + ROAD_VERGE_LIFT, p.z + nz * inner,
        p.x + nx * outer, p.y + ROAD_VERGE_LIFT, p.z + nz * outer], i * 6);
      uv.set([0, cum[i] / 8, 1, cum[i] / 8], i * 4);
      void used;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
    return items.length;
  };
  const paveN = addApron(apronPave, (it) => it.inner, (it) => it.outer, new THREE.MeshStandardMaterial({
    map: paveTex(), roughness: 0.95, side, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  }));
  const lawnN = addApron(apronLawn, (it) => it.inner, (it) => it.outer, new THREE.MeshStandardMaterial({
    map: lawnTex(), roughness: 1, side, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
  }));

  const townM = townIdx.length / 6, countryM = countryIdx.length / 6, liveM = live.length / 6;
  const info = { town: townM | 0, country: countryM | 0, live: liveM | 0, apronPave: paveN, apronLawn: lawnN, nudgedOffBeach: nudged };
  console.log('Coast road:', JSON.stringify(info));
  if (typeof window !== 'undefined') window._coastRoad = info;
  return info;
}
