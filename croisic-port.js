// Port du Croisic (Quai de la Petite Chambre / Ancienne Criée), d'après Google Street View (oct. 2026) :
// quai pavé granit plat (~1,95–2,2 m au-dessus de la mer) avec mur de quai vertical + bande de marée mouillée,
// bateaux amarrés dans le bassin au premier plan des deux côtés, Ancienne Criée, maisons de quai XVIIe,
// bornes granit + chaînes fer, lampadaires en fonte, pontons bois. Tout est fusionné : 1 maillage pavé + 1 maillage mobilier.
import * as THREE from 'three';

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const BOX = { x0: -6620, x1: -6120, z0: -2680, z1: -2080 };          // ~km 22.15 – 22.95
const CRIEE = { x: -6326, z: -2421 };                                // hall IGN remplacé par l'Ancienne Criée
const inBox = (x, z) => x > BOX.x0 && x < BOX.x1 && z > BOX.z0 && z < BOX.z1;

// à appeler avant le style des maisons : retire le hangar générique à la place de l'Ancienne Criée
export function takeCroisicCriee(list) {
  let bi = -1, bd = 1e9;
  list.forEach((b, i) => { const d = Math.hypot(b.x - CRIEE.x, b.z - CRIEE.z); if (d < bd) { bd = d; bi = i; } });
  if (bi < 0 || bd > 12) return null;
  return list.splice(bi, 1)[0];
}

// ---- échantillonnage partagé du quai et du bassin (utilisé par les bateaux et par le quai/mur)
function sampleCroisicQuay(track, T) {
  const SEA = T.SEA, pts = track.pts, S = [];
  let started = false;
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i], B = pts[i + 1];
    if (!inBox(A.x, A.z)) { if (started) break; continue; }
    started = true;
    const L = Math.hypot(B.x - A.x, B.z - A.z), k = Math.max(1, Math.ceil(L / 2));
    for (let s = 0; s < k; s++) { const t = s / k; S.push({ x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t }); }
  }
  for (let i = 0; i < S.length; i++) {
    const a = S[Math.max(0, i - 4)], b = S[Math.min(S.length - 1, i + 4)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    S[i].tx = (b.x - a.x) / L; S[i].tz = (b.z - a.z) / L;
    S[i].rx = -S[i].tz; S[i].rz = S[i].tx; // r = droite du cycliste (côté bassin)
    S[i].quayTop = Math.max(T.heightAt(S[i].x, S[i].z), SEA + 1.95);
  }
  const isWater = (x, z) => { const k = T.classAt(x, z); return k === 1 || k === 8 || T.heightAt(x, z) < SEA - 0.15; };
  for (const p of S) {
    let wStart = -1, wEnd = -1;
    for (let d = 7.0; d <= 36; d += 1.0) {
      if (isWater(p.x + p.rx * d, p.z + p.rz * d)) { wStart = d; break; }
    }
    if (wStart > 0) {
      // Vérifie qu'il y a au moins 6 m d'eau devant (évite les faux positifs ponctuels)
      let wetCount = 0;
      for (let d = wStart; d <= wStart + 8; d += 2) if (isWater(p.x + p.rx * d, p.z + p.rz * d)) wetCount++;
      if (wetCount >= 3) {
        wEnd = 120;
        for (let d = wStart + 4; d <= 120; d += 1.5) {
          if (!isWater(p.x + p.rx * d, p.z + p.rz * d)) { wEnd = d; break; }
        }
      } else {
        wStart = -1;
      }
    }
    p.wStart = wStart; p.wEnd = wEnd; p.hasWater = wStart > 0;
  }
  // Lissage fort du bord de quai côté eau pour un alignement architectural net
  const rawR = S.map((p) => (p.hasWater ? Math.min(15.5, Math.max(6.8, p.wStart + 0.8)) : 14));
  const med = (a, r) => a.map((_, i) => { const w = a.slice(Math.max(0, i - r), i + r + 1).sort((x, y) => x - y); return w[Math.floor(w.length / 2)]; });
  const avg = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; n++; } return s / n; });
  const eR = avg(med(rawR, 3), 3);
  return { S, eR, isWater };
}

// ---- bateaux amarrés dans le bassin intérieur du Croisic (Petite Chambre + Quai Lénigo)
// Appelé avant le rendu instancié de coast-town.js : +0 draw call !
export function addCroisicHarborBoats(boats, track, T) {
  const { S, eR, isWater } = sampleCroisicQuay(track, T);
  let added = 0;
  const nearAny = (x, z, minD) => boats.some((b) => {
    const r = Math.max(minD, (b.L + minD) * 0.42 + 1.4);
    return (b.x - x) ** 2 + (b.z - z) ** 2 < r * r;
  });
  const tryPlace = (x, z, ang, L, kind, colHex) => {
    if (!isWater(x, z)) return false;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // Vérifie proue et poupe dans l'eau
    if (!isWater(x + ca * L * 0.45, z - sa * L * 0.45) || !isWater(x - ca * L * 0.45, z + sa * L * 0.45)) return false;
    if (T.distTo(x, z) < 10.5) return false;
    if (nearAny(x, z, L)) return false;
    const h = hash(x * 0.31, z * 0.19);
    boats.push({
      x, z, ang, L,
      roll: (h - 0.5) * 0.04, pitch: (hash(z * 0.23, x * 0.17) - 0.5) * 0.02,
      sail: kind === 'sail', kind, zone: 'croisic',
      col: new THREE.Color(colHex)
    });
    added++;
    return true;
  };

  let nextNear = 3, nextFar = 4, nextMid = 8;
  for (let i = 2; i < S.length - 3; i++) {
    const p = S[i];
    if (!p.hasWater) continue;
    const dWall = eR[i], chanW = p.wEnd - dWall;
    if (chanW < 15) continue;
    const qAng = Math.atan2(-p.tz, p.tx); // axe parallèle au quai (Three.js Y-rotation)
    const r1 = hash(p.x * 0.17, p.z * 0.29), r2 = hash(p.x * 0.41, p.z * 0.13);

    // 1. Rangée côté quai du cycliste (vedettes blanches et bateaux de pêche bretons amarrés le long du mur, comme sur la photo)
    if (i >= nextNear) {
      const off = dWall + 4.8 + r1 * 1.8;
      if (off < p.wEnd - 6.0) {
        const bx = p.x + p.rx * off, bz = p.z + p.rz * off;
        const kind = r2 < 0.58 ? 'vedette' : r2 < 0.82 ? 'fishA' : 'fishB';
        const L = kind === 'vedette' ? 5.2 + r1 * 2.0 : 5.8 + r1 * 1.9;
        const flip = r1 > 0.5 ? Math.PI : 0;
        const col = kind === 'fishB' && r1 > 0.4 ? 0xffe88c : 0xffffff;
        if (tryPlace(bx, bz, qAng + flip + (r2 - 0.5) * 0.20, L, kind, col)) {
          nextNear = i + 5 + Math.floor(r1 * 3); // tous les ~10–15 m
        }
      }
    }

    // 2. Rangée côté quai opposé (voiliers à mâts, chalutiers colorés jaune/bleu/rouge, vedettes)
    if (chanW >= 25 && i >= nextFar) {
      const off = p.wEnd - (5.0 + r2 * 2.6);
      if (off > dWall + 12) {
        const bx = p.x + p.rx * off, bz = p.z + p.rz * off;
        const kind = r1 < 0.38 ? 'sail' : r1 < 0.62 ? 'fishA' : r1 < 0.82 ? 'fishB' : 'vedette';
        const L = kind === 'sail' ? 8.0 + r2 * 2.8 : kind === 'vedette' ? 6.5 + r2 * 2.4 : 7.8 + r2 * 2.6;
        const flip = r2 > 0.4 ? 0 : Math.PI;
        const col = (kind === 'fishB' && r2 > 0.4) ? 0xffe985 : (kind === 'fishA' && r1 < 0.5) ? 0xdff2ff : 0xffffff;
        if (tryPlace(bx, bz, qAng + flip + (r1 - 0.5) * 0.35, L, kind, col)) {
          nextFar = i + 6 + Math.floor(r2 * 2); // tous les ~12–16 m
        }
      }
    }

    // 3. Mouillages au milieu du bassin quand le chenal s'élargit
    if (chanW >= 46 && i >= nextMid) {
      const off = dWall + chanW * (0.42 + r1 * 0.16);
      const bx = p.x + p.rx * off, bz = p.z + p.rz * off;
      const kind = r2 < 0.55 ? 'sail' : r2 < 0.8 ? 'fishA' : 'vedette';
      const L = kind === 'sail' ? 8.2 + r1 * 2.6 : 7.2 + r1 * 2.0;
      if (tryPlace(bx, bz, qAng + (r1 - 0.5) * 0.5, L, kind, 0xffffff)) {
        nextMid = i + 8 + Math.floor(r1 * 3);
      }
    }
  }
  console.log('Croisic inner harbor boats added:', added);
  return added;
}

function cobbleTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#6f6a63'; g.fillRect(0, 0, S, S);
  const rows = 8, h = S / rows; let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let j = 0; j < rows; j++) { let x = (j % 2) * -h * 0.5;
    while (x < S) { const w = h * (0.8 + r() * 0.6), v = 150 + r() * 40, t = r() * 14;
      g.fillStyle = 'rgb(' + Math.round(v + t) + ',' + Math.round(v + t * 0.6) + ',' + Math.round(v - 4) + ')';
      const rr = 5; g.beginPath(); g.roundRect ? g.roundRect(x + 1.5, j * h + 1.5, w - 3, h - 3, rr) : g.rect(x + 1.5, j * h + 1.5, w - 3, h - 3); g.fill();
      if (x + w > S) { g.beginPath(); g.rect(x - S + 1.5, j * h + 1.5, w - 3, h - 3); g.fill(); }
      x += w; } }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 2;
  return tx;
}

// ---- petit fusionneur (position / normal / color)
function Merger() {
  const P = [], N = [], C = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let tris = 0;
  const add = (geo, x, y, z, ang, sx, sy, sz, col, extra) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (extra) g.applyMatrix4(extra);
    q.setFromAxisAngle(up, ang); m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)); g.applyMatrix4(m);
    g.computeVertexNormals();
    const c = new THREE.Color(col); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) C.push(c.r, c.g, c.b);
    tris += g.attributes.position.count / 3;
  };
  const build = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); return g; };
  return { add, build, get tris() { return tris; } };
}

export function addCroisicPort(scene, track, T, { list, boats, criee, quays = [] }) {
  const SEA = T.SEA, res = { calls: 0 };
  const { S, eR, isWater } = sampleCroisicQuay(track, T);
  const inHouse = (x, z, pad = 0) => list.some((b) => { const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > 900) return false;
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), u = dx * ca - dz * sa, v = dx * sa + dz * ca; return Math.abs(u) < b.w / 2 + pad && Math.abs(v) < b.l / 2 + pad; });
  const scanLeft = (p) => {
    for (let d = 2.5; d <= 18; d += 0.5) {
      const x = p.x - p.rx * d, z = p.z - p.rz * d;
      if (inHouse(x, z, 0.3)) return d;
    }
    return 9;
  };
  const edgeL = S.map((p) => Math.max(3.2, scanLeft(p) - 0.15));
  const smooth = (a) => a.map((_, i) => { const w = a.slice(Math.max(0, i - 2), i + 3).sort((x, y) => x - y); return w[Math.floor(w.length / 2)]; });
  const eL = smooth(edgeL);

  // ---- pavage granit PLAT sur le quai côté mer (~1,95–2,2 m au-dessus de l'eau, sans pente vers la mer !)
  const P = [], UV = [], I = []; const D0 = 2.25, COLS = 5;
  const pushV = (x, y, z) => { P.push(x, y, z); UV.push(x / 3.2, z / 3.2); return P.length / 3 - 1; };
  for (const side of [1, -1]) {
    const E = side > 0 ? eR : eL, idx = [];
    S.forEach((p, i) => {
      const row = [], d1 = Math.max(D0 + 0.5, Math.min(side > 0 ? 16.5 : 14, E[i]));
      for (let c = 0; c <= COLS; c++) {
        const d = D0 + (d1 - D0) * c / COLS;
        const x = p.x + p.rx * d * side, z = p.z + p.rz * d * side;
        const y = side > 0
          ? p.quayTop + 0.05                                                      // quai parfaitement plat jusqu'au mur !
          : Math.max(T.heightAt(x, z), p.quayTop - 0.08) + 0.06;                  // trottoir côté façades
        row.push(pushV(x, y, z));
      }
      idx.push(row);
    });
    for (let i = 0; i < idx.length - 1; i++) for (let c = 0; c < COLS; c++) {
      const a = idx[i][c], b = idx[i][c + 1], cc = idx[i + 1][c], d = idx[i + 1][c + 1];
      if (side > 0) I.push(a, cc, b, b, cc, d); else I.push(a, b, cc, b, d, cc);
    }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); pg.setIndex(I); pg.computeVertexNormals();
  const pave = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: cobbleTexture(), color: 0xd8d2c6, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  pave.receiveShadow = true; pave.userData.cat = 'town'; scene.add(pave); res.calls++; res.paveTris = I.length / 3;

  // ---- mobilier & bâti fusionnés (1 appel)
  const M = Merger();
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const cyl6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).translate(0, 0.5, 0);
  const cyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0);
  const dome = new THREE.SphereGeometry(0.5, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  const cone8 = new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0);
  const pyr4 = new THREE.ConeGeometry(0.7, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
  const gY = (x, z) => Math.max(T.heightAt(x, z), SEA + 1.95) + 0.06;
  const clear = (x, z, r = 0) => T.distTo(x, z) >= 4.2 + r;
  const GRAN = 0xa49e93, IRON = 0x1c2025, WOOD = 0x8a6a48;
  let nB = 0, nL = 0, nR = 0, nP = 0, nS = 0, nPar = 0, nQ = 0, nWall = 0;

  // mur de quai vertical en granit (~1,95–2,2 m au-dessus de l'eau) + bande mouillée + ombre sur l'eau + bornes/chaînes + lampadaires
  let lastB = null;
  S.forEach((p, i) => {
    if (!p.hasWater || eR[i] < 4.8) { lastB = null; return; }
    const ang = Math.atan2(p.tx, p.tz) + Math.PI / 2;   // axe local x le long du quai
    const dE = eR[i] + 0.12, ex = p.x + p.rx * dE, ez = p.z + p.rz * dE;
    const top = p.quayTop + 0.06;
    const tideY = SEA + 0.55;
    if (i % 2 === 0) {
      // 1. Chaperon granit clair (bord franc du quai, segments de 4 m)
      M.add(box, ex, top - 0.24, ez, ang, 4.35, 0.28, 0.88, 0xc4bdb2);
      // 2. Parement granit vertical sec (entre la bande de marée et le chaperon)
      if (top - 0.24 > tideY) {
        M.add(box, ex + p.rx * 0.22, tideY, ez + p.rz * 0.22, ang, 4.35, (top - 0.24) - tideY, 0.58, 0x90897d);
      }
      // 3. Bande de marée mouillée / algues sombres juste au-dessus et sous le niveau de l'eau
      M.add(box, ex + p.rx * 0.24, SEA - 1.3, ez + p.rz * 0.24, ang, 4.35, tideY - (SEA - 1.3), 0.62, 0x484d42);
      // 4. Ombre ambiante sombre sur la surface de l'eau au pied du mur (accentue nettement le dénivelé)
      M.add(box, ex + p.rx * 1.05, SEA + 0.025, ez + p.rz * 1.05, ang, 4.35, 0.025, 1.3, 0x153143);
      nWall++;
    }

    // Bornes granit octogonales + chaînes/barres en fer sombre (tous les 6 m)
    if (i % 3 === 0) {
      const bx = p.x + p.rx * (dE - 0.88), bz = p.z + p.rz * (dE - 0.88);
      if (clear(bx, bz)) {
        const y = top;
        M.add(cyl6, bx, y, bz, 0, 0.44, 0.68, 0.44, GRAN);
        M.add(dome, bx, y + 0.68, bz, 0, 0.44, 0.26, 0.44, 0xb2aba0);
        M.add(cyl6, bx, y + 0.60, bz, 0, 0.48, 0.06, 0.48, IRON); // collier fer
        nB++; if (nB % 8 === 1) (res.bol = res.bol || []).push([Math.round(bx), Math.round(bz)]);
        if (lastB && Math.hypot(lastB.x - bx, lastB.z - bz) < 8.5) {
          const mx = (lastB.x + bx) / 2, mz = (lastB.z + bz) / 2, L = Math.hypot(lastB.x - bx, lastB.z - bz);
          const rang = Math.atan2(-(bz - lastB.z), bx - lastB.x);
          M.add(box, mx, (lastB.y + y) / 2 + 0.56, mz, rang, L, 0.06, 0.06, IRON);
          nR++;
        }
        lastB = { x: bx, z: bz, y };
      } else lastB = null;
    }

    // Grands lampadaires en fonte sombre au bord du quai (tous les ~18 m, comme sur la photo)
    if (i % 9 === 4) {
      const lx = p.x + p.rx * Math.max(4.8, dE - 1.55), lz = p.z + p.rz * Math.max(4.8, dE - 1.55);
      if (clear(lx, lz, 0.4)) {
        const y = top;
        M.add(cyl8, lx, y, lz, 0, 0.36, 0.65, 0.36, IRON);
        M.add(cyl6, lx, y, lz, 0, 0.13, 4.1, 0.13, IRON);
        M.add(box, lx, y + 3.85, lz, ang + Math.PI / 2, 0.9, 0.06, 0.06, IRON); // petite traverse vintage
        M.add(box, lx, y + 4.05, lz, ang, 0.42, 0.54, 0.42, 0xf6ebd0);
        M.add(pyr4, lx, y + 4.56, lz, ang, 0.48, 0.36, 0.48, IRON);
        M.add(cyl6, lx, y + 4.0, lz, 0, 0.50, 0.08, 0.50, IRON);
        nL++;
      }
    }
  });

  // pontons bois flottants le long du quai (uniquement là où aucun bateau ne gêne)
  const boatNear = (x, z, r) => boats.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < r * r);
  let run = 0;
  S.forEach((p, i) => {
    if (!p.hasWater || eR[i] < 5 || (p.wEnd - eR[i]) < 24) { run = 0; return; }
    const d = eR[i] + 2.4, x = p.x + p.rx * d, z = p.z + p.rz * d;
    const ok = isWater(x, z) && !boatNear(x, z, 6.2);
    if (!ok) { run = 0; return; }
    const ang = Math.atan2(p.tx, p.tz) + Math.PI / 2;
    M.add(box, x, SEA + 0.12, z, ang, 2.1, 0.20, 1.8, WOOD); nP++;
    for (const s of [-1, 1]) M.add(box, x + p.rx * s * 0.85, SEA - 0.04, z + p.rz * s * 0.85, ang, 1.9, 0.20, 0.26, 0xdedbd2);
    if (run % 12 === 0) {
      const gx = p.x + p.rx * (eR[i] + 1.1), gz = p.z + p.rz * (eR[i] + 1.1), ty = p.quayTop + 0.06;
      const e = new THREE.Matrix4().makeRotationX(-Math.atan2(ty - (SEA + 0.30), 2.3));
      M.add(box, gx, SEA + 0.30, gz, ang, 0.85, 0.12, 2.4, 0x7b5d3f, e);
    }
    run++;
  });

  // ---- maisons de quai : chaînages d'angle granit + devantures / stores / parasols côté rue
  const SHOP = [0xc0592f, 0xa3232d, 0x1f3557, 0xc0592f, 0x2f5d50];
  for (const b of list) {
    if (!inBox(b.x, b.z) || b.st > 3 || T.distTo(b.x, b.z) > 32 || !b.wall) continue;
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), loc = (lx, lz) => [b.x + lx * ca + lz * sa, b.z - lx * sa + lz * ca];
    for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [qx, qz] = loc(u * (b.w / 2 - 0.2), v * (b.l / 2 - 0.2));
      M.add(box, qx, b.y, qz, b.ang, 0.62, b.wall + 0.15, 0.62, 0x9d968b); nQ++; }
    // façade face à la route
    const sides = [[0, 1, b.w], [0, -1, b.w], [1, 0, b.l], [-1, 0, b.l]].map(([u, v, len]) => { const [mx, mz] = loc(u * b.w / 2, v * b.l / 2); return { u, v, len, mx, mz, d: T.distTo(mx, mz) }; }).sort((a, c) => a.d - c.d);
    const f = sides[0]; if (f.d > 16 || f.len < 5) continue;
    const h = hash(b.x * 0.13, b.z * 0.29); if (h > 0.6) continue;
    const col = SHOP[Math.floor(h * 8.3) % SHOP.length];
    const fang = b.ang + (f.u !== 0 ? Math.PI / 2 : 0), sw = Math.min(f.len * 0.8, 9);
    const [ox, oz] = loc(f.u * (b.w / 2 + 0.12), f.v * (b.l / 2 + 0.12));
    M.add(box, ox, b.y + 0.2, oz, fang, sw, 2.7, 0.24, col);                                  // devanture peinte
    const [gx, gz] = loc(f.u * (b.w / 2 + 0.2), f.v * (b.l / 2 + 0.2));
    M.add(box, gx, b.y + 0.55, gz, fang, sw - 1.0, 1.9, 0.14, 0x26313a);                      // vitrine
    const out = [f.u * ca + f.v * sa, -f.u * sa + f.v * ca];                                  // normale sortante (monde)
    const awD = Math.min(1.6, f.d - 4.6); if (awD > 0.6) {
      const ax = ox + out[0] * awD / 2, az = oz + out[1] * awD / 2;
      const tilt = new THREE.Matrix4().makeRotationX(0.32);
      M.add(box, ax, b.y + 2.95, az, fang, sw, 0.08, awD, col, tilt); nS++; }
    // terrasse : parasols + guéridons sur le trottoir pavé (jamais sur la route)
    const room = f.d - 4.6; if (room >= 3) for (const k of [-0.28, 0.28]) {
      const along = [ca * (f.u !== 0 ? 0 : 1) + sa * (f.u !== 0 ? 1 : 0), -sa * (f.u !== 0 ? 0 : 1) + ca * (f.u !== 0 ? 1 : 0)];
      const px = ox + out[0] * Math.min(room - 1.2, 2.4) + along[0] * k * sw, pz = oz + out[1] * Math.min(room - 1.2, 2.4) + along[1] * k * sw;
      if (!clear(px, pz, 1.4) || inHouse(px, pz, 0.2)) continue; const y = gY(px, pz);
      M.add(cyl6, px, y, pz, 0, 0.07, 2.4, 0.07, 0x5a5a5a); M.add(cone8, px, y + 2.0, pz, 0, 2.9, 0.6, 2.9, k < 0 ? col : 0xf1ede4);
      M.add(cyl8, px, y + 0.72, pz, 0, 0.8, 0.05, 0.8, 0x3b3b3b); M.add(cyl6, px, y, pz, 0, 0.08, 0.72, 0.08, 0x3b3b3b); nPar++;
    }
  }

  // ---- Ancienne Criée : enduit blanc, toit d'ardoise en croupe, 2 rangs de baies, portes cintrées
  if (criee) {
    let { x, z, w, l, ang } = criee; if (l > w) { [w, l] = [l, w]; ang += Math.PI / 2; }
    const W = Math.min(w, 46), Dp = Math.min(l, 16), H = 7.4, ca = Math.cos(ang), sa = Math.sin(ang), loc = (lx, lz) => [x + lx * ca + lz * sa, z - lx * sa + lz * ca];
    let y0 = Infinity; for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]]) { const [px, pz] = loc(u * W / 2, v * Dp / 2); y0 = Math.min(y0, Math.max(T.heightAt(px, pz), SEA + 0.6)); }
    M.add(box, x, y0 - 1.5, z, ang, W, H + 1.5, Dp, 0xf3f1ea);                               // murs blanchis
    M.add(box, x, y0 - 1.5, z, ang, W + 0.12, 1.9, Dp + 0.12, 0xa29b90);                       // soubassement granit
    M.add(box, x, y0 + H - 0.3, z, ang, W + 0.25, 0.32, Dp + 0.25, 0xe6e2d8);                  // corniche
    // toit en croupe
    const e = 0.45, rh = Dp * 0.42, hx = W / 2 + e, hz = Dp / 2 + e, rx = W / 2 - Dp / 2;
    const v = [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz], [-rx, rh, 0], [rx, rh, 0]];
    const rp = []; for (const t of [[0, 4, 5], [0, 5, 1], [1, 5, 2], [2, 5, 4], [2, 4, 3], [3, 4, 0]]) for (const k of t) rp.push(...v[k]);
    const roof = new THREE.BufferGeometry(); roof.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    M.add(roof, x, y0 + H, z, ang, 1, 1, 1, 0x3c424b); M.add(roof, x, y0 + H, z, ang + Math.PI, 1, 1, 1, 0x3c424b);
    // baies : façades longues (±z) et pignons (±x)
    const arch = new THREE.CylinderGeometry(0.8, 0.8, 0.16, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2);
    const bays = Math.floor(W / 3.8), DARK = 0x1c232b, DOOR = 0x2b3a4a;
    for (const s of [-1, 1]) {
      for (let k = 0; k < bays; k++) { const lx = -W / 2 + (k + 0.5) * W / bays, [wx, wz] = loc(lx, s * (Dp / 2 + 0.04)), [fx, fz] = loc(lx, s * (Dp / 2 + 0.1));
        M.add(box, wx, y0 + 4.3, wz, ang, 0.95, 1.75, 0.12, DARK); M.add(box, fx, y0 + 4.15, fz, ang, 1.25, 0.15, 0.12, 0xe9e5dc);
        if (k % 2 === 0) { M.add(box, wx, y0, wz, ang, 1.6, 2.3, 0.12, DOOR); M.add(arch, wx, y0 + 2.3, wz, ang, 1, 1, 1, DOOR); }
        else M.add(box, wx, y0 + 1.0, wz, ang, 0.95, 1.5, 0.12, DARK); }
      for (const k of [-1, 0, 1]) { const lz = k * Dp / 3.4, [wx, wz] = loc(s * (W / 2 + 0.04), lz);
        M.add(box, wx, y0 + 4.3, wz, ang + Math.PI / 2, 0.95, 1.75, 0.12, DARK);
        if (k === 0) { M.add(box, wx, y0, wz, ang + Math.PI / 2, 2.0, 2.6, 0.12, DOOR); M.add(arch, wx, y0 + 2.6, wz, ang + Math.PI / 2, 1.25, 1.25, 1, DOOR); }
        else M.add(box, wx, y0 + 1.0, wz, ang + Math.PI / 2, 0.95, 1.5, 0.12, DARK); }
    }
    res.criee = { x: Math.round(x), z: Math.round(z), W, D: Dp, y0: +y0.toFixed(1) };
  }
  const fm = new THREE.Mesh(M.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
  fm.castShadow = true; fm.receiveShadow = true; fm.userData.cat = 'town'; scene.add(fm); res.calls++;
  Object.assign(res, { samples: S.length, wallSegs: nWall, bollards: nB, rails: nR, lamps: nL, pontoonSegs: nP, quoins: nQ, awnings: nS, parasols: nPar, furnTris: Math.round(M.tris) });
  console.log('Croisic port:', JSON.stringify(res));
  return res;
}
