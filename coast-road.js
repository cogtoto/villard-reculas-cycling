// Route côtière Pornichet–Le Croisic : une seule chaussée (aller-retour fusionné),
// asphalte strié / craquelé sur tout le parcours ; trottoir beige en agglomération,
// bas-côtés graviers/herbe hors ville. La mer et la plage ne sont pas touchées.
import * as THREE from 'three';
import { ROAD_Y_LIFT, ROAD_VERGE_LIFT, ROAD_WIDTH } from './road-corridor.js';
import { makeShoulderTexture } from './road-surface.js';
import { inPort } from './coast-seaside.js';
import { PORNICHET_HOUSE } from './pornichet-house.js';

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


export function buildCoastRoad(scene, track, width = ROAD_WIDTH, terrain) {
  const { pts, cum } = track, n = pts.length, h = width / 2, side = THREE.DoubleSide;
  const normals = normalsOf(pts);
  const nudged = nudgeOffBeach(pts, normals, terrain);
  if (nudged) normalsOf(pts).forEach((v, i) => { normals[i] = v; });
  const urban = urbanMask(track, terrain);
  const live = liveIndices(pts);
  const townIdx = [], countryIdx = [];
  // seaside pass: sides of the road that open onto dunes / beach get sandy verges (never on the asphalt)
  const sandy = { 1: new Uint8Array(n), '-1': new Uint8Array(n) };
  if (terrain.assets?.seaside) for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const [nx, nz] = normals[i], p = pts[i]; let c = 0;
    for (const t of [8, 12, 17]) { const k = terrain.classAt(p.x + nx * s * t, p.z + nz * s * t); if (k === 10 || k === 2) c++; }
    sandy[s][i] = c >= 2 ? 1 : 0;
  }
  // ---- sandy packed-dirt stretches ("route en terre, couleur sable") on scenic coastal sections
  const dirt = dirtMask(track, terrain, normals, pts, cum);
  const dirtIdx = [], transIdx = [];
  for (let i = 0; i < n - 1; i++) {
    if (pts[i].dup || pts[i + 1].dup) continue;
    const k = i * 2, tri = [k, k + 2, k + 1, k + 1, k + 2, k + 3];
    if (dirt.core[i] && dirt.core[i + 1]) dirtIdx.push(...tri);
    else if (dirt.band[i] || dirt.band[i + 1]) transIdx.push(...tri);
  }
  let dirtCalls = 0;
  if (dirtIdx.length) {
    const g = ribbon(pts, cum, normals, h, -h, ROAD_Y_LIFT, 0, 1, ROAD_TILE_M, dirtIdx);
    const dt = makeDirtTexture(width, ROAD_TILE_M);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: dt.map, bumpMap: dt.bump, bumpScale: 0.5, roughness: 1, side, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 }));
    m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 3; scene.add(m); dirtCalls++;
  }
  if (transIdx.length) { // asphalt → dirt over ~9 m, with a ragged front
    const g = ribbon(pts, cum, normals, h, -h, ROAD_Y_LIFT + 0.004, 0, 1, ROAD_TILE_M, transIdx);
    const aA = new Float32Array(n * 2); for (let i = 0; i < n; i++) { aA[i * 2] = dirt.alpha[i]; aA[i * 2 + 1] = dirt.alpha[i]; }
    g.setAttribute('aDirt', new THREE.BufferAttribute(aA, 1));
    const dtt = makeDirtTexture(width, ROAD_TILE_M, true);
    const mat = new THREE.MeshStandardMaterial({ map: dtt.map, bumpMap: dtt.bump, bumpScale: 0.5, roughness: 1, side, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -14 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDirt; varying float vDirt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDirt = aDirt;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDirt;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.a *= smoothstep(0.5 - 0.22 * (diffuseColor.a * 2.0 - 0.5) - 0.12, 0.5 - 0.22 * (diffuseColor.a * 2.0 - 0.5) + 0.12, vDirt);');
    };
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 4; scene.add(m); dirtCalls++;
  }
  function withoutDirt(idx) { const out = []; for (let q = 0; q < idx.length; q += 6) { const i = idx[q] / 2; if (dirt.core[i] && dirt.core[i + 1]) continue; out.push(...idx.slice(q, q + 6)); } return out; }

  for (let i = 0; i < n - 1; i++) {
    if (pts[i].dup || pts[i + 1].dup) continue;
    const k = i * 2, tri = [k, k + 2, k + 1, k + 1, k + 2, k + 3];
    (urban[i] || urban[i + 1] ? townIdx : countryIdx).push(...tri);
  }

  const matOpts = { roughness: 0.95, metalness: 0, side, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 };
  if (townIdx.length) {
    // même asphalte strié qu'hors ville (edgeM=0 : bords opaques, au ras du trottoir)
    const asphalt = makeCoastAsphaltTexture(width, ROAD_TILE_M, false);
    const g = ribbon(pts, cum, normals, h, -h, ROAD_Y_LIFT, 0, 1, ROAD_TILE_M, withoutDirt(townIdx));
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: asphalt.map, bumpMap: asphalt.bump, bumpScale: 0.6, ...matOpts }));
    road.receiveShadow = true; road.frustumCulled = false; road.renderOrder = 3; scene.add(road);
    const vergeMat = new THREE.MeshStandardMaterial({
      color: TOWN_VERGE_COL, roughness: 1, side,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4
    });
    const sandMat = vergeMat.clone(); sandMat.color.setHex(0xdccb9c);
    for (const [a, b, sg] of [[h + TOWN_VERGE, h, 1], [-h, -h - TOWN_VERGE, -1]]) {
      const plain = [], sand = [];
      for (let q = 0; q < townIdx.length; q += 6) { const i = townIdx[q] / 2; (sandy[sg][i] && sandy[sg][i + 1] ? sand : plain).push(...townIdx.slice(q, q + 6)); }
      for (const [idx, mat] of [[plain, vergeMat], [sand, sandMat]]) { if (!idx.length) continue;
        const vg = ribbon(pts, cum, normals, a, b, ROAD_VERGE_LIFT, 0, 1, ROAD_TILE_M, idx);
        const m = new THREE.Mesh(vg, mat);
        m.renderOrder = 2; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
    }
  }
  if (countryIdx.length) {
    const OVER = 0.3;
    const asphalt = makeCoastAsphaltTexture(width + OVER * 2, ROAD_TILE_M, true);
    const g = ribbon(pts, cum, normals, h + OVER, -h - OVER, ROAD_Y_LIFT, 0, 1, ROAD_TILE_M, withoutDirt(countryIdx));
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: asphalt.map, bumpMap: asphalt.bump, bumpScale: 0.6, ...matOpts, alphaTest: 0.5 }));
    road.receiveShadow = true; road.frustumCulled = false; road.renderOrder = 3; scene.add(road);
    const turf = { meadow: [118, 164, 88], meadowDark: [94, 140, 68], gravel: [206, 188, 146], dirt: [190, 172, 130] }; // gazon côtier frais (pas de kaki), bord sable clair (pas de gravier gris)
    const texDown = makeShoulderTexture(SH_W, ROAD_TILE_M, SH_UNDER, false, turf);
    const texUp = makeShoulderTexture(SH_W, ROAD_TILE_M, SH_UNDER, true, turf);
    const shMat = (map) => new THREE.MeshStandardMaterial({
      map, roughness: 1, side, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4
    });
    const texSand = makeShoulderTexture(SH_W, ROAD_TILE_M, SH_UNDER, false, { meadow: [230, 216, 172], meadowDark: [214, 198, 152], gravel: [222, 206, 162], dirt: [210, 192, 148] });
    const mats = [shMat(texDown), shMat(texUp), shMat(texSand)];
    for (const s of [1, -1]) {
      const inner = s * (h - SH_UNDER), outer = s * (h - SH_UNDER + SH_W);
      const sg = ribbon(pts, cum, normals, inner, outer, ROAD_VERGE_LIFT, 0, 1, ROAD_TILE_M, []);
      const up = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const [nx, nz] = normals[i], p = pts[i];
        up[i] = terrain.heightAt(p.x + nx * s * 17, p.z + nz * s * 17) - p.y > 1.2 ? 1 : 0;
      }
      const lists = [[], [], []];
      for (let i = 0; i < n - 1; i++) {
        if (pts[i].dup || pts[i + 1].dup) continue;
        if (urban[i] && urban[i + 1]) continue;
        const k = i * 2; lists[!up[i] && sandy[s][i] ? 2 : up[i]].push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      sg.setIndex([...lists[0], ...lists[1], ...lists[2]]);
      sg.clearGroups(); sg.addGroup(0, lists[0].length, 0); sg.addGroup(lists[0].length, lists[1].length, 1); sg.addGroup(lists[0].length + lists[1].length, lists[2].length, 2);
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
  const info = { town: townM | 0, country: countryM | 0, live: liveM | 0, apronPave: paveN, apronLawn: lawnN, dirt: dirt.info, dirtCalls, nudgedOffBeach: nudged };
  console.log('Coast road:', JSON.stringify(info));
  if (typeof window !== 'undefined') window._coastRoad = info;
  return info;
}

// ---- sandy packed-dirt road ("chemin de terre couleur sable"), v0.5.63: mockup's paler sand track
// Pale blond packed sand, irregular darker wheel ruts, scattered pebbles with a small shadow. Bump from the same canvas.
let dseed = 11; const drnd = () => { dseed = (dseed * 16807) % 2147483647; return (dseed - 1) / 2147483646; };
function tileNoiseFactory(w, h, cells, sd) {
  const g = new Float32Array(cells * cells); let s = sd; const rr = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < g.length; i++) g[i] = rr();
  return (x, y) => { const fx = x / w * cells, fy = y / h * cells, xi = Math.floor(fx), yi = Math.floor(fy); let tx = fx - xi, ty = fy - yi; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const at = (a, b) => g[((b % cells) + cells) % cells * cells + ((a % cells) + cells) % cells];
    return (at(xi, yi) * (1 - tx) + at(xi + 1, yi) * tx) * (1 - ty) + (at(xi, yi + 1) * (1 - tx) + at(xi + 1, yi + 1) * tx) * ty; };
}
function tileFbmFactory(w, h, cells, sd, oct = 4) { const ls = []; for (let o = 0; o < oct; o++) ls.push(tileNoiseFactory(w, h, cells * Math.pow(2, o), sd + o * 17));
  return (x, y) => { let a = 0.5, s = 0, n = 0; for (const f of ls) { s += a * f(x, y); n += a; a *= 0.5; } return s / n; }; }
function bumpFromCanvas(src, strength = 1.0) {
  const w = src.width, h = src.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  g.drawImage(src, 0, 0); const im = g.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const l = 128 + ((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) - 128) * strength; d[i] = d[i + 1] = d[i + 2] = l; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
function roadTex(cv) { const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

function makeDirtTexture(widthM, lenM, withNoise = false) {
  const W = 512, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), D = img.data;
  const np = tileFbmFactory(W, H, 4, 31, 4), wb = tileFbmFactory(W, H, 3, 77, 2), wb2 = tileFbmFactory(W, H, 5, 91, 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const m = (np(x, y) - 0.5) * 1.2, u = x / W;
    let r = 236 + m * 18, gg = 219 + m * 22, b = 150 + m * 30;
    for (const tx of [0.34, 0.66]) { const wob = (wb(0, y) - 0.5) * 0.05 + (wb2(tx * 10, y) - 0.5) * 0.03; const k = Math.exp(-Math.pow((u - tx - wob) / 0.045, 2)); const dep = 0.7 + 0.3 * wb2(0, y * 0.5 + tx);
      r -= k * 34 * dep; gg -= k * 34 * dep; b -= k * 28 * dep; }
    const kc = Math.exp(-Math.pow((u - 0.5) / 0.035, 2)); r += kc * 8; gg += kc * 8; b += kc * 6;
    const i = (y * W + x) * 4; D[i] = r; D[i + 1] = gg; D[i + 2] = b;
    D[i + 3] = withNoise ? Math.round(np(x * 3.1 + 40, y * 1.7) * 255) : 255;
  }
  g.putImageData(img, 0, 0);
  dseed = 11;
  for (let i = 0; i < 26000; i++) { const v = drnd(); g.fillStyle = v < 0.5 ? 'rgba(176,148,62,0.26)' : 'rgba(255,244,180,0.32)'; g.fillRect(drnd() * W, drnd() * H, 1 + drnd() * 2, 1 + drnd() * 2); }
  for (let i = 0; i < 900; i++) {
    const x = drnd() * W, y = drnd() * H, r = 1.2 + drnd() * 2.6, t = drnd();
    for (const dy of [0, -H, H]) { g.save(); g.translate(0, dy);
      g.fillStyle = t < 0.4 ? 'rgba(120,100,75,0.75)' : t < 0.75 ? 'rgba(170,160,140,0.75)' : 'rgba(205,190,160,0.8)';
      g.beginPath(); g.ellipse(x, y, r, r * (0.6 + (t * 7 % 1) * 0.4), t * 3, 0, 7); g.fill();
      g.fillStyle = 'rgba(80,64,44,0.35)'; g.beginPath(); g.ellipse(x + 0.8, y + 0.9, r * 0.8, r * 0.5, 0, 0, 7); g.fill(); g.restore(); }
  }
  // keep the transition noise in alpha (pebbles overwrite it)
  if (withNoise) { const after = g.getImageData(0, 0, W, H); for (let i = 3; i < after.data.length; i += 4) after.data[i] = D[i]; g.putImageData(after, 0, 0); }
  return { map: roadTex(cv), bump: bumpFromCanvas(cv, 1.5) };
}

// ---- v0.5.63 coast asphalt (mockup look): aggregate grain, tonal patches / repairs, worn wheel lines, fine cracks,
// slightly irregular worn white edge lines. Bump from the same canvas. Coast road only (Villard keeps road-surface.js).
function makeCoastAsphaltTexture(widthM, lenM, ragged) {
  const W = 512, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), D = img.data;
  const np = tileFbmFactory(W, H, 3, 5, 4), nf = tileFbmFactory(W, H, 12, 9, 3), ne = tileFbmFactory(W, H, 6, 41, 3), nw = tileFbmFactory(W, H, 4, 63, 3);
  const pxM = W / widthM;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 92 + (np(x, y) - 0.5) * 34 + (nf(x, y) - 0.5) * 16;
    const u = x / W, wl = Math.exp(-Math.pow((u - 0.30) / 0.07, 2)) + Math.exp(-Math.pow((u - 0.70) / 0.07, 2));
    v += wl * 7;
    const i = (y * W + x) * 4; let a = 255;
    if (ragged) { const um = x / pxM, de = Math.min(um, widthM - um), rag = 0.05 + 0.25 * ne(x * 0.3, y); if (de < rag) a = 0; }
    D[i] = v; D[i + 1] = v + 1; D[i + 2] = v + 3; D[i + 3] = a;
  }
  g.putImageData(img, 0, 0);
  dseed = 5;
  for (const dy of [0, -H, H]) {
    dseed = 5; g.save(); g.translate(0, dy);
    for (let i = 0; i < 6; i++) {
      const x = drnd() * W, y = drnd() * H, pw = 50 + drnd() * 120, ph = 40 + drnd() * 110;
      g.fillStyle = drnd() < 0.5 ? 'rgba(50,52,56,0.35)' : 'rgba(125,126,128,0.22)'; g.fillRect(x, y, pw, ph);
      g.strokeStyle = 'rgba(30,31,34,0.45)'; g.lineWidth = 1.5; g.strokeRect(x, y, pw, ph);
    }
    for (let i = 0; i < 42000 * 2; i++) {
      const v = drnd(), c = v < 0.35 ? 45 + drnd() * 20 : v < 0.75 ? 120 + drnd() * 35 : 165 + drnd() * 45;
      const s = 1 + drnd() * 1.8; g.fillStyle = 'rgba(' + (c | 0) + ',' + (c | 0) + ',' + ((c + 2) | 0) + ',' + (0.45 + drnd() * 0.4) + ')'; g.fillRect(drnd() * W, drnd() * H, s, s);
    }
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = 'rgba(28,29,32,' + (0.35 + drnd() * 0.3) + ')'; g.lineWidth = 0.8 + drnd() * 0.8;
      let x = drnd() * W, y = drnd() * H, a = drnd() * Math.PI * 2; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8 + drnd() * 10; k++) { a += (drnd() - 0.5) * 0.9; const l = 4 + drnd() * 8; x += Math.cos(a) * l; y += Math.sin(a) * l; g.lineTo(x, y); }
      g.stroke();
    }
    g.restore();
  }
  // worn white edge lines, slightly irregular and worn in places
  const id = g.getImageData(0, 0, W, H), P = id.data;
  const inset = ragged ? 0.3 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const um = x / pxM, de = Math.min(um, widthM - um) - inset;
    const jit = (ne(x * 0.37, y * 0.37) - 0.5) * 0.12;
    const e0 = 0.16 + jit, e1 = 0.30 + jit;
    if (de > e0 && de < e1 + 0.06) {
      const k = Math.min(1, (de - e0) / 0.03, (e1 + 0.06 - de) / 0.05);
      const wear = 0.5 + 0.5 * Math.min(1, Math.max(0, (nw(x, y * 0.25) - 0.3) / 0.25));
      const t = Math.max(0, k) * wear * 0.85, i = (y * W + x) * 4;
      P[i] += (206 - P[i]) * t; P[i + 1] += (206 - P[i + 1]) * t; P[i + 2] += (200 - P[i + 2]) * t;
    }
  }
  for (let i = 3; i < P.length; i += 4) P[i] = D[i];
  g.putImageData(id, 0, 0);
  return { map: roadTex(cv), bump: bumpFromCanvas(cv, 1.6) };
}

// Dirt stretches: km ranges of the ride (GPX km, house extension included), chosen on scenic
// coastal sections; towns, the ports and the house stay asphalt. Each stretch is trimmed to
// points where the sea side is beach / dunes / heath / rocks and both ends fade over ~9 m.
const DIRT_KM = [
  [0.45, 1.95],    // Bonne Source seafront (outbound)
  [3.0, 8.4],      // La Baule bay, beach road (outbound)
  [11.9, 13.45],   // dunes after Le Pouliguen
  [18.6, 20.35],   // dunes before Le Croisic
  [25.75, 26.7],   // Le Croisic, wild coast side of the loop
  [29.7, 31.3],    // dunes, return
  [36.6, 37.7],    // dunes, return
  [42.4, 46.7],    // La Baule bay, return
  [48.0, 49.35],   // Bonne Source, return
];
function dirtMask(track, terrain, normals, pts, cum) {
  const n = pts.length, core = new Uint8Array(n), band = new Uint8Array(n), alpha = new Float32Array(n);
  const off = track.homeStart?.dJoin || 0;
  const [hx, hz] = terrain.toXZ(PORNICHET_HOUSE.lat, PORNICHET_HOUSE.lon);
  const coastal = (k) => k === 1 || k === 2 || k === 3 || k === 8 || k === 10 || k === 11;
  const cand = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = pts[i], km = (cum[i] - off) / 1000;
    if (!DIRT_KM.some(([a, b]) => km >= a && km <= b)) continue;
    const [lat, lon] = terrain.toLL(p.x, p.z);
    if (inPort(lat, lon, 0.001) || (p.x - hx) ** 2 + (p.z - hz) ** 2 < 170 * 170) continue;
    const [nx, nz] = normals[i]; let best = 0;
    for (const s of [1, -1]) { let c = 0; for (const t of [10, 16, 24, 34, 46]) if (coastal(terrain.classAt(p.x + nx * s * t, p.z + nz * s * t))) c++; best = Math.max(best, c); }
    if (best >= 2) cand[i] = 1;
  }
  // keep runs ≥ 220 m, close holes ≤ 40 m
  const runs = []; let st = -1;
  for (let i = 0; i <= n; i++) { const on = i < n && cand[i]; if (on && st < 0) st = i; if (!on && st >= 0) { runs.push([st, i - 1]); st = -1; } }
  const merged = [];
  for (const r of runs) { const last = merged[merged.length - 1]; if (last && cum[r[0]] - cum[last[1]] <= 40) last[1] = r[1]; else merged.push([...r]); }
  const stretches = [];
  const TR = 9;
  for (const [a, b] of merged) {
    if (cum[b] - cum[a] < 220) continue;
    stretches.push([+(cum[a] / 1000).toFixed(2), +(cum[b] / 1000).toFixed(2)]);
    for (let i = a; i <= b; i++) {
      const e = Math.min(cum[i] - cum[a], cum[b] - cum[i]);
      band[i] = 1;
      alpha[i] = Math.max(alpha[i], Math.min(1, e / TR));
      if (e >= TR) core[i] = 1;
    }
  }
  const info = stretches.map(([a, b]) => `${a}-${b}`);
  console.log('Coast road dirt stretches (track km):', info.join(', '));
  return { core, band, alpha, info };
}
