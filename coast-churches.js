// Églises emblématiques de la presqu'île (Saint-Guénolé de Batz-sur-Mer, Notre-Dame-de-Pitié du Croisic,
// Saint-Nicolas du Pouliguen) : silhouettes granit / ardoise sculptées en low-poly, fusionnées en 1 appel de rendu.
// Coordonnées : clocher = point clocher IGN BD TOPO, axe de nef = centre de l'emprise OSM de l'église.
import * as THREE from 'three';

const GRANITE = 0xa29b8d, GRANITE_D = 0x8d8678, GRANITE_L = 0xb8b1a2, SLATE = 0x3d444c, DARK = 0x1f2326, DOME = 0x4b525a, VERD = 0x5f9180, GOLD = 0xb89a52;

export const CHURCHES = [
  { id: 'batz', name: 'Saint-Guénolé (Batz-sur-Mer)', tower: [47.277298, -2.480329], nave: [47.2772638, -2.4800273], top: 69.6, type: 'dome57', naveLen: 44, naveW: 11, aisle: 5, wallH: 14, roofH: 7.5, tw: 9.0 },
  { id: 'croisic', name: 'Notre-Dame-de-Pitié (Le Croisic)', tower: [47.294585, -2.51361], nave: [47.294493, -2.513455], top: 47.5, type: 'domeCroisic', naveLen: 36, naveW: 10, aisle: 8, wallH: 11, roofH: 7, tw: 8.0, transept: 15 },
  { id: 'pouliguen', name: 'Saint-Nicolas (Le Pouliguen)', tower: [47.276553, -2.429671], nave: [47.276429, -2.429866], top: 47, type: 'spire', naveLen: 40, naveW: 12, aisle: 0, wallH: 12, roofH: 7.5, tw: 7.4, transept: 11, apse: true },
];

// claims: rectangles (monde) réservés aux églises — coast-town y retire clochers/bâtiments génériques
export function churchFrames(T) {
  return CHURCHES.map((c) => {
    const [tx, tz] = T.toXZ(c.tower[0], c.tower[1]), [nx, nz] = T.toXZ(c.nave[0], c.nave[1]);
    let ux = nx - tx, uz = nz - tz; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L;
    const halfW = c.naveW / 2 + c.aisle + (c.transept ? Math.max(0, c.transept - c.naveW / 2 - c.aisle) : 0) + 1.5;
    const len = c.tw / 2 + c.naveLen + (c.apse ? c.naveW / 2 : 0) + 1;
    return { c, tx, tz, ux, uz, halfW, z0: -c.tw / 2 - 2, z1: len };
  });
}
export function churchClaim(frames, x, z, pad = 0) {
  for (const f of frames) {
    const dx = x - f.tx, dz = z - f.tz, lz = dx * f.ux + dz * f.uz, lx = dx * f.uz - dz * f.ux;
    if (Math.abs(lx) < f.halfW + pad && lz > f.z0 - pad && lz < f.z1 + pad) return true;
  }
  return false;
}

function gable(w, h, L) { // prisme de toit, faîtage selon +z, de z=0 à z=L, base à y=0
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
  return new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
}
function lean(w, h, L, side) { // appentis (bas-côté) : haut contre la nef
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(side * w, 0); s.lineTo(0, h); s.lineTo(0, 0);
  return new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
}

export function addCoastChurches(scene, terrain) {
  const T = terrain, parts = [], info = [];
  const frames = churchFrames(T);
  for (const f of frames) {
    const c = f.c, grp = new THREE.Group(); grp.position.set(f.tx, 0, f.tz); grp.rotation.y = Math.atan2(f.ux, f.uz);
    grp.updateMatrixWorld(true);
    const W = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(grp.matrixWorld);
    // sol : point le plus bas de l'emprise (église enfoncée, jamais en lévitation), + distance route
    let g = Infinity, gmax = -Infinity, road = Infinity;
    for (let lx = -f.halfW; lx <= f.halfW + 0.01; lx += f.halfW / 4) for (let lz = f.z0; lz <= f.z1 + 0.01; lz += (f.z1 - f.z0) / 8) {
      const p = W(lx, lz), h = T.heightAt(p.x, p.z); g = Math.min(g, h); gmax = Math.max(gmax, h); road = Math.min(road, T.distTo(p.x, p.z));
    }
    g -= 0.35;
    const add = (geo, col, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, null); m.position.set(x, g + y, z); m.rotation.y = ry; m.userData.col = col; grp.add(m); return m; };
    const box = (w, h, d, col, x, y, z, ry) => add(new THREE.BoxGeometry(w, h, d), col, x, y + h / 2, z, ry);
    const cyl = (r0, r1, h, n, col, x, y, z, ry = Math.PI / n) => add(new THREE.CylinderGeometry(r0, r1, h, n), col, x, y + h / 2, z, ry);
    const tw = c.tw, th = tw / 2, nz0 = th - 0.5, NL = c.naveLen, NW = c.naveW;
    // fondation granit (pied enfoncé dans la pente)
    const fx = NW / 2 + c.aisle;
    box(fx * 2 + 1, (gmax - g) + 1.2, NL + 1, GRANITE_D, 0, -3 - 0, nz0 + NL / 2);
    box(tw + 1.2, (gmax - g) + 4.2, tw + 1.2, GRANITE_D, 0, -3, 0);
    // ---- nef + toit ardoise
    box(NW, c.wallH, NL, GRANITE, 0, 0, nz0 + NL / 2);
    add(gable(NW + 1.2, c.roofH, NL + 0.6), SLATE, 0, c.wallH, nz0 - 0.3);
    if (c.aisle) for (const s of [-1, 1]) {
      const ah = c.wallH * 0.62;
      box(c.aisle, ah, NL - 2, GRANITE_D, s * (NW / 2 + c.aisle / 2), 0, nz0 + 1 + (NL - 2) / 2);
      if (c.id === 'croisic') { // bas-côtés à pignons transversaux (style breton)
        const n = 4, seg = (NL - 2) / n;
        for (let k = 0; k < n; k++) { const m = add(gable(seg - 0.2, c.roofH * 0.7, c.aisle + 0.6), SLATE, s * (NW / 2 - 0.3) , ah, nz0 + 1 + seg * (k + 0.5), s * Math.PI / 2); m.position.x = s * (NW / 2 - 0.3); }
        for (let k = 0; k < n; k++) { const gz = nz0 + 1 + seg * (k + 0.5); const m = add(new THREE.BoxGeometry(0.4, 0.01, 0.01), GRANITE_D, 0, 0, gz); m.visible = false; }
      } else add(lean(c.aisle + 0.5, ah * 0.45, NL - 2, s), SLATE, s * NW / 2, ah, nz0 + 1);
      // contreforts
      for (let k = 0; k <= 5; k++) box(0.9, ah + 0.8, 1.2, GRANITE_D, s * (NW / 2 + c.aisle + 0.3), 0, nz0 + 1.5 + k * (NL - 3) / 5);
    } else for (const s of [-1, 1]) for (let k = 0; k <= 5; k++) box(0.9, c.wallH * 0.8, 1.2, GRANITE_D, s * (NW / 2 + 0.3), 0, nz0 + 2 + k * (NL - 5) / 5);
    // baies en lancette (côtés) + grande baie du chevet
    const winY = c.aisle ? c.wallH * 0.62 + 0.8 : c.wallH * 0.3, winH = c.aisle ? c.wallH * 0.3 : c.wallH * 0.5, winX = NW / 2 + 0.06;
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const z = nz0 + 4 + k * (NL - 8) / 4; box(0.2, winH, 1.3, DARK, s * winX, winY, z); add(new THREE.ConeGeometry(0.66, 1.0, 4), DARK, s * winX, winY + winH + 0.5, z, Math.PI / 4).scale.set(0.3, 1, 1); }
    if (c.aisle) for (const s of [-1, 1]) for (let k = 0; k < 5; k++) box(0.2, c.wallH * 0.32, 1.2, DARK, s * (NW / 2 + c.aisle + 0.06), c.wallH * 0.16, nz0 + 4 + k * (NL - 8) / 4);
    box(3, c.wallH * 0.55, 0.2, DARK, 0, c.wallH * 0.25, nz0 + NL + 0.06);
    // transept
    if (c.transept) {
      const tz = nz0 + NL * 0.66, tW = 8;
      box(c.transept * 2, c.wallH, tW, GRANITE, 0, 0, tz);
      add(gable(tW + 1, c.roofH * 0.95, c.transept * 2 + 0.6), SLATE, -c.transept - 0.3, c.wallH, tz, Math.PI / 2);
      for (const s of [-1, 1]) { box(0.2, c.wallH * 0.5, 2.4, DARK, s * (c.transept + 0.06), c.wallH * 0.3, tz); add(new THREE.CircleGeometry(1.2, 12), DARK, s * (c.transept + 0.08), c.wallH * 0.86, tz, s * Math.PI / 2); }
    }
    if (c.apse) { // chevet polygonal
      cyl(NW / 2, NW / 2, c.wallH, 8, GRANITE, 0, 0, nz0 + NL);
      add(new THREE.ConeGeometry(NW / 2 + 0.6, c.roofH, 8), SLATE, 0, c.wallH + c.roofH / 2, nz0 + NL, Math.PI / 8);
    }
    // ---- tour carrée : hauteur calée sur le sommet IGN
    const total = Math.max(30, c.top - g);
    const crown = c.type === 'spire' ? total * 0.5 : c.type === 'dome57' ? 14.5 : 12;
    const shaft = total - crown;
    box(tw, shaft, tw, GRANITE, 0, 0, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // contreforts d'angle à ressauts
      box(1.4, shaft * 0.45, 1.4, GRANITE_D, sx * (th + 0.3), 0, sz * (th + 0.3) - sz * 0.9);
      box(1.1, shaft * 0.75, 1.1, GRANITE_D, sx * (th + 0.2) - sx * 0.9, 0, sz * (th + 0.2));
      box(0.9, shaft * 0.92, 0.9, GRANITE_D, sx * (th + 0.1), 0, sz * (th + 0.1));
    }
    box(tw + 0.7, 0.5, tw + 0.7, GRANITE_L, 0, shaft * 0.45, 0); box(tw + 0.7, 0.5, tw + 0.7, GRANITE_L, 0, shaft * 0.72, 0);
    // porche ouest + (Pouliguen) rosace
    box(2.6, 4.2, 0.3, DARK, 0, 0, -th - 0.05);
    add(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 10, 1, false, 0, Math.PI), DARK, 0, 4.2, -th - 0.05, 0).rotation.set(Math.PI / 2, 0, Math.PI / 2);
    if (c.type === 'spire') add(new THREE.CircleGeometry(1.7, 16), DARK, 0, shaft * 0.5, -th - 0.08, Math.PI);
    // abat-sons gothiques sur les 4 faces
    const lh = Math.min(9, shaft * 0.22), ly = shaft - lh - 1.2;
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, sx = Math.sin(a), sz = Math.cos(a);
      for (const o of [-1.2, 1.2]) { box(1.3, lh, 0.2, DARK, sx * (th + 0.06) + sz * o, ly, sz * (th + 0.06) - sx * o, a); add(new THREE.ConeGeometry(0.66, 1.2, 4), DARK, sx * (th + 0.06) + sz * o, ly + lh + 0.55, sz * (th + 0.06) - sx * o, a + Math.PI / 4).scale.set(1, 1, 0.3); }
      if (c.type !== 'spire') for (const o of [-1.2, 1.2]) box(1.0, lh * 0.55, 0.2, DARK, sx * (th + 0.06) + sz * o, ly - lh * 0.9, sz * (th + 0.06) - sx * o, a);
    }
    // corniche + balustrade + pinacles d'angle
    box(tw + 1.0, 0.7, tw + 1.0, GRANITE_L, 0, shaft, 0);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, sx = Math.sin(a), sz = Math.cos(a);
      for (let i = -3; i <= 3; i++) box(0.3, 1.0, 0.3, GRANITE_L, sx * (th + 0.3) + sz * i * (tw / 7.5), shaft + 0.7, sz * (th + 0.3) - sx * i * (tw / 7.5));
      box(tw + 0.9, 0.25, 0.4, GRANITE_L, sx * (th + 0.3), shaft + 1.7, sz * (th + 0.3), a);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const px = sx * (th + 0.1), pz = sz * (th + 0.1);
      box(0.9, 1.6, 0.9, GRANITE_L, px, shaft + 0.7, pz); add(new THREE.ConeGeometry(0.55, c.type === 'spire' ? 5.5 : 2.4, 4), GRANITE_L, px, shaft + 2.3 + (c.type === 'spire' ? 2.75 : 1.2), pz, Math.PI / 4); }
    const y0 = shaft + 0.7;
    if (c.type === 'spire') { // flèche octogonale de pierre + lucarnes
      const sh = crown - 0.7 - 1.6;
      add(new THREE.CylinderGeometry(0.12, th * 0.92, sh, 8), GRANITE_L, 0, y0 + sh / 2, 0, Math.PI / 8);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; const m = add(gable(1.6, 2.2, 1.4), GRANITE_L, Math.sin(a) * th * 0.62, y0 + 1.2, Math.cos(a) * th * 0.62, a); m.position.x -= Math.cos(a) * 0; box(0.6, 1.3, 0.2, DARK, Math.sin(a) * (th * 0.62 + 1.42), y0 + 1.3, Math.cos(a) * (th * 0.62 + 1.42), a); }
      for (const a of [0.25, 0.5]) box(th * 0.92 * 2 * (1 - a) * 0.95, 0.35, th * 0.92 * 2 * (1 - a) * 0.95, GRANITE_D, 0, y0 + sh * a, 0, Math.PI / 8);
      box(0.18, 2.2, 0.18, GOLD, 0, y0 + sh - 0.2, 0); box(1.2, 0.18, 0.18, GOLD, 0, y0 + sh + 1.1, 0);
    } else { // dôme impérial + lanternon octogonal
      const big = c.type === 'dome57', dr = big ? th * 0.88 : th * 0.8;
      cyl(dr, dr, big ? 3.0 : 2.2, 8, GRANITE, 0, y0, 0);
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + Math.PI / 8; box(0.5, big ? 1.8 : 1.3, 0.15, DARK, Math.sin(a) * (dr * 0.93), y0 + 0.5, Math.cos(a) * (dr * 0.93), a); }
      const yd = y0 + (big ? 3.0 : 2.2);
      add(new THREE.SphereGeometry(dr * 1.02, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), DOME, 0, yd, 0).scale.y = big ? 1.25 : 1.1;
      const dh = dr * (big ? 1.25 : 1.1) * 0.82, lr = dr * 0.36, lanH = big ? 3.6 : 2.6;
      cyl(lr, lr, lanH, 8, GRANITE_L, 0, yd + dh, 0);
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + Math.PI / 8; box(0.35, lanH * 0.6, 0.1, DARK, Math.sin(a) * lr * 0.93, yd + dh + lanH * 0.2, Math.cos(a) * lr * 0.93, a); }
      add(new THREE.SphereGeometry(lr * 1.1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), VERD, 0, yd + dh + lanH, 0);
      const yt = yd + dh + lanH + lr;
      if (!big) { add(new THREE.ConeGeometry(0.5, 3.2, 8), VERD, 0, yt + 1.5, 0); box(0.15, 1.6, 0.15, GOLD, 0, yt + 3.0, 0); }
      else { box(0.18, 2.2, 0.18, GOLD, 0, yt, 0); box(1.2, 0.18, 0.18, GOLD, 0, yt + 1.3, 0); }
    }
    grp.updateMatrixWorld(true);
    for (const m of grp.children) if (m.visible) parts.push({ geo: m.geometry, mat: m.matrixWorld.clone(), col: new THREE.Color(m.userData.col) });
    info.push({ id: c.id, lat: c.tower[0], lon: c.tower[1], naveLat: c.nave[0], naveLon: c.nave[1], ground: +g.toFixed(1), height: +total.toFixed(1), roadMin: +road.toFixed(1), x: +f.tx.toFixed(1), z: +f.tz.toFixed(1), ux: f.ux, uz: f.uz });
  }
  // fusion : 1 seul maillage couleurs par sommet
  let n = 0; const flat = parts.map((p) => { const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()); g.applyMatrix4(p.mat); n += g.attributes.position.count; return { g, col: p.col }; });
  const P = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const { g, col } of flat) { const a = g.attributes.position.array; P.set(a, o * 3); for (let i = 0; i < g.attributes.position.count; i++) { const sh = 0.94 + 0.12 * (((i * 7919) % 13) / 13); C[(o + i) * 3] = col.r * sh; C[(o + i) * 3 + 1] = col.g * sh; C[(o + i) * 3 + 2] = col.b * sh; } o += g.attributes.position.count; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.computeVertexNormals(); geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true }));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.cat = 'town'; scene.add(mesh);
  console.log('[churches]', JSON.stringify(info), 'tris', n / 3);
  if (localStorage.getItem('vv.debug') === '1') window._churches = info;
  return { calls: 1, tris: n / 3, info, frames };
}
