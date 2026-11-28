// Route côtière Pornichet–Le Croisic : une seule chaussée (aller-retour fusionné),
// enduit gravillonné (grain visible, pas un asphalte lisse) + trottoir beige en
// agglomération ; même grain, bords craquelés et bas-côtés graviers/herbe hors ville.
// La mer et la plage ne sont pas touchées.
import * as THREE from 'three';
import { ROAD_Y_LIFT, ROAD_VERGE_LIFT, ROAD_WIDTH } from './road-corridor.js';
import { makeShoulderTexture } from './road-surface.js';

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


// Enduit gravillonné stylisé (toon) : liant sombre + puces de granit lisibles,
// variation à moyenne échelle pour que le grain tienne de loin. Tuile périodique.
function makeCoastAsphalt({ country = false, widthM = 4, lenM = 6, edgeM = 0.32 } = {}) {
  const W = 512, H = country ? 1024 : 512;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), D = img.data;
  const PY = 32;
  const phash = (x, y) => { const k = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return k - Math.floor(k); };
  const pnoise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const y0 = ((yi % PY) + PY) % PY, y1 = (y0 + 1) % PY;
    const a = phash(xi, y0), b = phash(xi + 1, y0), c = phash(xi, y1), d = phash(xi + 1, y1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const pfbm = (x, y, oct = 3) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * pnoise(x * f, y * f); n += a; f *= 2; a *= 0.5; } return s / n; };
  const cell = 0.052, nV = Math.round(lenM / cell), cellV = lenM / nV;
  const cellF = 0.026, nVF = Math.round(lenM / cellF), cellVF = lenM / nVF;
  const stones = [
    [120, 116, 108],
    [104, 100, 94],
    [88, 86, 82],
    [112, 106, 92],
    [76, 74, 71],
  ];
  const nearest = (um, vm, cellX, cellY, nCellsV) => {
    const gx = um / cellX, gy = vm / cellY;
    const ix = Math.floor(gx), iy = Math.floor(gy);
    let best = 9, bestH = 0, bx = 0, by = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox, cy = iy + oy;
      const ncy = ((cy % nCellsV) + nCellsV) % nCellsV;
      const h = phash(cx * 1.17 + cellX * 13, ncy * 2.31 + cellY * 7);
      const jx = cx + 0.12 + 0.76 * h;
      const jy = cy + 0.12 + 0.76 * phash(cx * 3.07 + 19, ncy * 1.9 + 7);
      const dx = gx - jx, dy = gy - jy;
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; bestH = h; bx = dx; by = dy; }
    }
    const ang = Math.atan2(by, bx) + bestH * 6.2;
    const lump = 1 + 0.32 * Math.sin(3 * ang) + 0.12 * Math.sin(5 * ang + 1.1);
    const ecc = 1 + (bestH - 0.5) * 0.35;
    const dist = Math.sqrt(bx * bx * ecc + by * by / ecc) * lump;
    return { dist, h: bestH };
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, um = (x / W) * widthM, vm = (y / H) * lenM;
    const ny = (y / H) * PY;
    const wear = pfbm(um * 0.55, ny * 0.45, 3);
    const blot = pfbm(um * 1.6, ny * 1.3, 2);
    const c1 = nearest(um, vm, cell, cellV, nV);
    const c2 = nearest(um + 0.4, vm, cellF, cellVF, nVF);
    const grit = phash(x * 0.31 + 3, ((y % H) + 11) * 0.17);
    let br = 58 + (wear - 0.5) * 20 + (blot - 0.5) * 10 + (grit - 0.5) * 12;
    let bg = 57 + (wear - 0.5) * 18 + (blot - 0.5) * 9 + (grit - 0.5) * 11;
    let bb = 54 + (wear - 0.5) * 15 + (blot - 0.5) * 8 + (grit - 0.5) * 10;
    // ornières un peu plus usées, le grain reste
    const wt = Math.min(Math.abs(um / widthM - 0.32), Math.abs(um / widthM - 0.68));
    const track = Math.max(0, 1 - wt * 16);
    br += track * 6; bg += track * 5; bb += track * 4;
    let r = br, gg = bg, b = bb;
    const rad1 = 0.48 + c1.h * 0.22 + (blot - 0.5) * 0.05;
    const kTrack = 0.88 - track * 0.10;
    if (c1.dist < rad1) {
      const pal = stones[(c1.h * stones.length * 0.999) | 0];
      const rim = Math.min(1, Math.max(0, (c1.dist - (rad1 - 0.07)) / 0.07));
      const k = kTrack * (1 - rim * 0.55);
      r = pal[0] * k + br * (1 - k);
      gg = pal[1] * k + bg * (1 - k);
      b = pal[2] * k + bb * (1 - k);
    }
    const rad2 = 0.42 + c2.h * 0.18;
    if (c2.dist < rad2) {
      const pal2 = stones[(c2.h * 3.7 | 0) % stones.length];
      const k2 = (0.45 - track * 0.08) * Math.min(1, (rad2 - c2.dist) / rad2);
      r += (pal2[0] - r) * k2; gg += (pal2[1] - gg) * k2; b += (pal2[2] - b) * k2;
    }
    let a = 255;
    if (country) {
      const de = Math.min(um, widthM - um);
      const side = um < widthM / 2 ? 0 : 1;
      const ragged = edgeM * (0.25 + 0.9 * pfbm(side * 8 + 3, ny * 4, 3)) + (pnoise(side * 20 + 7, ny * 12) - 0.5) * 0.06;
      if (de < ragged) a = 0;
      else if (de < ragged + 0.35) {
        const kk = 1 - (de - ragged) / 0.35;
        r += 14 * kk; gg += 10 * kk; b += 2 * kk;
      }
    }
    D[o] = r; D[o + 1] = gg; D[o + 2] = b; D[o + 3] = a;
  }
  g.putImageData(img, 0, 0);
  if (country) {
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const crack = (x, y, ang, len, w) => {
      g.lineWidth = w; g.strokeStyle = `rgba(36,36,38,${0.28 + rnd() * 0.2})`; g.beginPath(); g.moveTo(x, y);
      for (let i = 0; i < len; i++) {
        ang += (rnd() - 0.5) * 0.85; x += Math.cos(ang) * 6; y += Math.sin(ang) * 6; g.lineTo(x, y);
      }
      g.stroke();
    };
    for (const dy of [0, -H, H]) {
      seed = 11;
      g.save(); g.translate(0, dy);
      for (let i = 0; i < 18; i++) crack(rnd() * W, rnd() * H, rnd() * Math.PI * 2, 8 + rnd() * 28, 0.7 + rnd() * 0.4);
      for (let i = 0; i < 6; i++) crack(rnd() < 0.5 ? 28 + rnd() * 46 : W - 28 - rnd() * 46, rnd() * H, Math.PI / 2 + (rnd() - 0.5) * 0.3, 24 + rnd() * 32, 0.85);
      g.restore();
    }
    const after = g.getImageData(0, 0, W, H);
    for (let i = 3; i < after.data.length; i += 4) after.data[i] = D[i];
    g.putImageData(after, 0, 0);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = country ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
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
    const asphalt = makeCoastAsphalt({ widthM: width, lenM: 6 });
    const g = ribbon(pts, cum, normals, h, -h, ROAD_Y_LIFT, 0, 1, 6, townIdx);
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.96, metalness: 0, side, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -12 }));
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
    const asphalt = makeCoastAsphalt({ country: true, widthM: width + OVER * 2, lenM: ROAD_TILE_M });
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
