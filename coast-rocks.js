// Granite de la Côte Sauvage / Grande Côte : blocs arrondis à diaclases, dalles (platiers) et chaos rocheux,
// placés sur l'estran rocheux IGN (BD TOPO zone_d_estran « Rocher »).
// Technique : icosphère soudée + bruit fbm/ridged + coupes planes quasi orthogonales (diaclases) + lissage
// (arrondi d'érosion) + cavité cuite en couleur de sommet — d'après les études publiques « procedural rock »
// (vault80.com/blog/procedural-rock, 3d.tosijs.net/procedural-rock, discourse.threejs.org « 100K procedural rocks »).
// Bruit : ImprovedNoise (three.js examples, MIT). Fusion : BufferGeometryUtils.mergeVertices (three.js, MIT).
import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PN = new ImprovedNoise();
let seed = 11;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * PN.noise(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s; };

function weldedSphere(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv');
  return mergeVertices(g, 1e-4);
}

// Bloc de granite : superellipsoïde (cube très arrondi, typique des boules de granite érodées)
// + bruit fbm / fissures ridged + rainures de feuilletage + coupes planes (diaclases) + lissage.
function sculptBlock(sd, detail, S, opt = {}) {
  seed = sd;
  const g = weldedSphere(detail), p = g.attributes.position, n = p.count, idx = g.index.array;
  const ox = rand() * 50, oy = rand() * 50, oz = rand() * 50, pw = opt.pw ?? (3 + rand() * 1.5);
  const cuts = [];
  for (let c = 0; c < (opt.cuts ?? 3); c++) {
    const a = rand() * Math.PI * 2, up = rand() < 0.3;
    const v = up ? new THREE.Vector3((rand() - 0.5) * 0.4, 1, (rand() - 0.5) * 0.4) : new THREE.Vector3(Math.cos(a), (rand() - 0.5) * 0.3, Math.sin(a));
    cuts.push({ n: v.normalize(), o: 0.7 + rand() * 0.25 });
  }
  const v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const L = Math.pow(Math.pow(Math.abs(d.x), pw) + Math.pow(Math.abs(d.y), pw) + Math.pow(Math.abs(d.z), pw), 1 / pw);
    const big = fbm(d.x * 1.1 + ox, d.y * 1.1 + oy, d.z * 1.1 + oz, 3);
    const mid = fbm(d.x * 3.3 + oz, d.y * 3.3 + ox, d.z * 3.3 + oy, 3);
    const ridge = Math.pow(1 - Math.abs(PN.noise(d.x * 2.2 + oy, d.y * 4.5 + oz, d.z * 2.2 + ox)), 7);
    const sheet = Math.pow(1 - Math.abs(Math.sin(d.y * (opt.sheets ?? 5) + big * 2)), 10);   // feuilletage horizontal
    const r = (1 + big * 0.2 + mid * 0.06 - ridge * 0.06 - sheet * 0.05) / L;
    v.set(d.x * r * S[0], d.y * r * S[1], d.z * r * S[2]);
    for (const c of cuts) { const t = v.dot(c.n) - c.o * (Math.abs(c.n.y) > 0.6 ? S[1] : (S[0] + S[2]) / 2); if (t > 0) v.addScaledVector(c.n, -t * 0.85); }
    if (opt.flatTop && v.y > opt.flatTop * S[1]) v.y = opt.flatTop * S[1] + (v.y - opt.flatTop * S[1]) * 0.3;
    const base = -0.6 * S[1]; if (v.y < base) v.y = base + (v.y - base) * 0.25;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  const P = p.array;
  { const Q = Float32Array.from(P);
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sz = 0; for (const j of nb[i]) { sx += Q[j * 3]; sy += Q[j * 3 + 1]; sz += Q[j * 3 + 2]; }
      const k = nb[i].size, w = 0.35;
      P[i * 3] = Q[i * 3] * (1 - w) + (sx / k) * w; P[i * 3 + 1] = Q[i * 3 + 1] * (1 - w) + (sy / k) * w; P[i * 3 + 2] = Q[i * 3 + 2] * (1 - w) + (sz / k) * w;
    } }
  g.computeVertexNormals();
  const N = g.attributes.normal.array, col = new Float32Array(n * 3);
  const tones = [[0xa69c8a, 0x92806a], [0x9e9180, 0x8a735c], [0xaaa190, 0x988a76]][Math.floor(rand() * 3)];
  const A = new THREE.Color(tones[0]), B = new THREE.Color(tones[1]), DARK = new THREE.Color(0x3a332b), EDGE = new THREE.Color(0xcac3b5), c = new THREE.Color();
  let me = 0; for (let i = 0; i < n; i++) for (const j of nb[i]) me += Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
  me /= n * 6;
  for (let i = 0; i < n; i++) {
    let sx = 0, sy = 0, sz = 0; for (const j of nb[i]) { sx += P[j * 3]; sy += P[j * 3 + 1]; sz += P[j * 3 + 2]; }
    const k = nb[i].size, cav = Math.max(-1, Math.min(1, ((sx / k - P[i * 3]) * N[i * 3] + (sy / k - P[i * 3 + 1]) * N[i * 3 + 1] + (sz / k - P[i * 3 + 2]) * N[i * 3 + 2]) / me * 3));
    c.copy(A).lerp(B, 0.5 + 0.6 * PN.noise(P[i * 3] * 0.9 + ox, P[i * 3 + 1] * 0.9, P[i * 3 + 2] * 0.9));
    if (cav > 0) c.lerp(DARK, Math.min(0.85, cav * 1.1)); else c.lerp(EDGE, Math.min(0.5, -cav * 0.7));
    const h = (P[i * 3 + 1] / S[1] + 0.6) / 1.6; c.multiplyScalar(0.72 + 0.32 * Math.min(1, Math.max(0, h)));   // pied ombré
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Assemblages : chaos (blocs serrés séparés par des diaclases), tor (blocs empilés), dalle de platier, bloc seul
function buildShape(kind, sd, detail) {
  seed = sd * 31 + 7;
  const parts = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const add = (S, pos, rotY, opt) => {
    const g = sculptBlock(Math.floor(rand() * 1e6) + 1, detail, S, opt);
    g.applyMatrix4(M.compose(new THREE.Vector3(...pos), q.setFromEuler(e.set((rand() - 0.5) * 0.2, rotY, (rand() - 0.5) * 0.2)), new THREE.Vector3(1, 1, 1)));
    parts.push(g);
  };
  if (kind === 'boulder') add([0.55, 0.42, 0.5], [0, 0, 0], rand() * 6);
  else if (kind === 'slab') {
    add([0.7, 0.16, 0.55], [0, 0, 0], 0, { pw: 4, flatTop: 0.35, cuts: 2, sheets: 3 });
    if (rand() < 0.7) add([0.32, 0.13, 0.3], [0.35 + rand() * 0.2, 0.03, (rand() - 0.5) * 0.5], rand() * 6, { pw: 4, flatTop: 0.3, cuts: 2 });
  } else if (kind === 'tor') {
    add([0.55, 0.36, 0.48], [0, 0, 0], rand() * 6);
    add([0.42, 0.3, 0.38], [(rand() - 0.5) * 0.15, 0.55, (rand() - 0.5) * 0.15], rand() * 6);
    if (rand() < 0.6) add([0.28, 0.22, 0.26], [(rand() - 0.5) * 0.15, 0.98, (rand() - 0.5) * 0.12], rand() * 6);
    add([0.3, 0.25, 0.3], [0.55, -0.12, 0.2], rand() * 6);
  } else { // chaos
    add([0.5, 0.38, 0.45], [0, 0, 0], rand() * 6);
    const k = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2 + rand() * 0.6, r = 0.55 + rand() * 0.3, s = 0.25 + rand() * 0.25;
      add([s * 1.1, s * (0.6 + rand() * 0.4), s], [Math.cos(a) * r, -0.12 + rand() * 0.1, Math.sin(a) * r * 0.8], rand() * 6);
    }
  }
  const g = mergeGeometries(parts, false); parts.forEach((x) => x.dispose());
  g.computeBoundingSphere();
  return g;
}

function graniteMaterial(SEA) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSea = { value: SEA };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW; varying vec3 vRN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          vRW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vRN = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
        #else
          vRW = (modelMatrix * vec4(transformed, 1.0)).xyz; vRN = normalize(mat3(modelMatrix) * objectNormal);
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRW; varying vec3 vRN; uniform float uSea;
      float rh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float rn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x), mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x), mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dist = length(vRW - cameraPosition);
        float n1 = rn(vRW * 0.33), n2 = rn(vRW * 1.9 + 7.0), n3 = rn(vRW * 6.0);
        vec3 c = diffuseColor.rgb;
        c = mix(c, c * vec3(1.1, 0.97, 0.84), smoothstep(0.55, 0.8, n1) * 0.7);           // patines ocre / rouille
        c *= 0.88 + n3 * 0.22 * (1.0 - smoothstep(60.0, 250.0, dist));                     // grain
        float up = clamp(vRN.y, 0.0, 1.0);
        float lp = rn(vRW * 0.9 + 3.0) * 0.7 + n3 * 0.3;
        float lichY = smoothstep(0.66, 0.8, lp) * smoothstep(0.2, 0.7, up);                  // lichen jaune-orangé (Xanthoria), en plaques
        c = mix(c, vec3(0.78, 0.6, 0.28), lichY * 0.45);
        float lichW = smoothstep(0.3, 0.16, lp) * (0.3 + up * 0.7);                         // lichen gris-blanc
        c = mix(c, vec3(0.8, 0.8, 0.75), lichW * 0.3);
        float wet = 1.0 - smoothstep(uSea + 0.2, uSea + 1.1 + n1 * 0.5, vRW.y);              // roche mouillée
        c = mix(c, c * 0.5, wet);
        float weed = 1.0 - smoothstep(uSea - 0.2, uSea + 0.45, vRW.y);                      // algues brunes
        c = mix(c, vec3(0.22, 0.20, 0.10), weed * 0.8);
        diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.35, wet * 0.8);`);
  };
  return m;
}

export function addGraniteCoast(scene, track, terrain, opts = {}) {
  const T = terrain, CM = T.meta.cls, CD = T.assets.cls.data, SEA = T.SEA;
  const shapes = {};
  for (const [kind, nv] of [['chaos', 3], ['tor', 2], ['slab', 2], ['boulder', 3]])
    shapes[kind] = Array.from({ length: nv }, (_, k) => ({
      hero: buildShape(kind, 100 + k * 17 + kind.length, 2), near: buildShape(kind, 100 + k * 17 + kind.length, 1),
      far: buildShape(kind, 100 + k * 17 + kind.length, 0) }));
  // masque « proche du tracé » (≤ 700 m) sur grille 50 m
  const G = 50, near = new Set();
  for (let i = 0; i < track.pts.length; i++) {
    const p = track.pts[i], cx = Math.floor(p.x / G), cz = Math.floor(p.z / G), R = 14;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (a * a + b * b <= R * R) near.add(`${cx + a},${cz + b}`);
  }
  const items = [];
  seed = 4242;
  const nearRoad = (x, z) => T.distTo(x, z) < 7;
  for (let j = 1; j < CM.ny - 1; j++) for (let i = 1; i < CM.nx - 1; i++) {
    if (CD[j * CM.nx + i] !== 3) continue;
    const lat = CM.latN - j * CM.step, lon = CM.lonW + i * CM.step, [x, z] = T.toXZ(lat, lon);
    if (!near.has(`${Math.floor(x / G)},${Math.floor(z / G)}`)) continue;
    let land = 0, sea = 0;
    for (const [di, dj] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 3], [-3, -3], [3, -3], [-3, 3]]) {
      const k = CD[(j + dj) * CM.nx + (i + di)]; if (k === 1 || k === 2) sea++; else if (k !== 3) land++;
    }
    const r = rand(), jx = x + (rand() - 0.5) * 6, jz = z + (rand() - 0.5) * 8;
    if (nearRoad(jx, jz)) continue;
    const g = Math.max(T.heightAt(jx, jz), SEA - 1.6);
    if (land > 0 && r < 0.22) {                      // front de côte : chaos et tors (blocs empilés)
      const s = 4 + rand() * 6, tor = rand() < 0.35;
      items.push({ kind: tor ? 'tor' : 'chaos', v: Math.floor(rand() * (tor ? 2 : 3)), x: jx, z: jz, y: g - s * 0.12, sx: s * (0.9 + rand() * 0.3), sy: s * (0.75 + rand() * 0.4), sz: s * (0.9 + rand() * 0.3), r: rand() * 6.28 });
    } else if (r < 0.065) {                         // platier : dalles larges et basses
      const s = 7 + rand() * 9;
      items.push({ kind: 'slab', v: Math.floor(rand() * 2), x: jx, z: jz, y: g - 0.2, sx: s, sy: 5 + rand() * 4, sz: s * (0.7 + rand() * 0.4), r: rand() * 6.28 });
    } else if (r < 0.13 + sea * 0.012) {             // chaos isolés dans l'estran
      const s = 2.5 + rand() * 4;
      items.push({ kind: 'chaos', v: Math.floor(rand() * 3), x: jx, z: jz, y: g - s * 0.15, sx: s, sy: s * (0.6 + rand() * 0.4), sz: s * (0.8 + rand() * 0.3), r: rand() * 6.28 });
    } else if (r < 0.18) {                          // blocs et galets
      const s = 0.6 + rand() * 1.6;
      items.push({ kind: 'boulder', v: Math.floor(rand() * 3), small: s < 1.1, x: jx, z: jz, y: g - s * 0.12, sx: s * 2, sy: s * 2, sz: s * 2, r: rand() * 6.28 });
    }
  }
  // instanciation par carrés de 300 m × forme × LOD (moyen / loin) + « héros » détaillés dynamiques (< 60 m)
  const mat = graniteMaterial(SEA), C = 300, chunks = new Map();
  for (const it of items) {
    const k = `${Math.floor(it.x / C)},${Math.floor(it.z / C)}`;
    if (!chunks.has(k)) chunks.set(k, { cx: (Math.floor(it.x / C) + 0.5) * C, cz: (Math.floor(it.z / C) + 0.5) * C, groups: new Map() });
    const gk = `${it.kind}:${it.v}:${it.small ? 1 : 0}`, grp = chunks.get(k).groups;
    (grp.get(gk) || grp.set(gk, []).get(gk)).push(it);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const tint = [new THREE.Color(1, 1, 1), new THREE.Color(1.06, 0.97, 0.86), new THREE.Color(0.92, 0.92, 0.94), new THREE.Color(1.1, 0.92, 0.8)];
  for (const it of items) {
    seed = Math.floor(Math.abs(it.x * 13 + it.z * 7)) % 2147483646 + 1;
    q.setFromEuler(e.set((rand() - 0.5) * 0.25, it.r, (rand() - 0.5) * 0.25));
    it.m = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q.clone(), new THREE.Vector3(it.sx, it.sy, it.sz));
    it.c = col.copy(tint[Math.floor(rand() * 4)]).multiplyScalar(0.92 + rand() * 0.14).clone();
    it.slots = [];
  }
  const lods = []; let calls = 0;
  const mk = (geo, list, n = list.length) => {
    const im = new THREE.InstancedMesh(geo, mat, n);
    list.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, it.c); });
    im.computeBoundingSphere(); im.receiveShadow = true; im.castShadow = false; im.visible = false;
    scene.add(im); calls++; return im;
  };
  for (const ch of chunks.values()) {
    const entry = { cx: ch.cx, cz: ch.cz, near: [], far: [], farMax: [], small: [] };
    for (const [gk, list] of ch.groups) {
      const [kind, v, small] = gk.split(':'); const sh = shapes[kind][+v];
      if (small === '1') { entry.small.push(mk(sh.far, list)); continue; }
      const nm = mk(sh.near, list), fm = mk(sh.far, list);
      list.forEach((it, i) => it.slots.push([nm, i], [fm, i]));
      entry.near.push(nm); entry.far.push(fm); entry.farMax.push(kind === 'boulder' ? 600 : 2200);
    }
    lods.push(entry);
  }
  // héros : maillages détaillés partagés, remplis avec les blocs proches de la caméra
  const HERO_R = 60, CAP = 96, heroes = new Map();
  for (const kind of Object.keys(shapes)) shapes[kind].forEach((sh, v) => {
    const im = new THREE.InstancedMesh(sh.hero, mat, CAP); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
    scene.add(im); calls++; heroes.set(`${kind}:${v}`, im);
  });
  const grid = new Map(), HG = 50;
  for (const it of items) if (!it.small) { const k = `${Math.floor(it.x / HG)},${Math.floor(it.z / HG)}`; (grid.get(k) || grid.set(k, []).get(k)).push(it); }
  let heroSet = [];
  const update = (cam) => {
    const px = cam.position.x, pz = cam.position.z;
    for (const L of lods) {
      const d = Math.hypot(px - L.cx, pz - L.cz) - C * 0.71;
      L.near.forEach((im) => { im.visible = d < 220; });
      L.far.forEach((im, i) => { im.visible = d >= 220 && d < L.farMax[i]; });
      for (const im of L.small) im.visible = d < 150;
    }
    // restaurer les anciens héros dans leurs lots
    const touched = new Set();
    for (const it of heroSet) for (const [im, i] of it.slots) { im.setMatrixAt(i, it.m); touched.add(im); }
    heroSet = [];
    for (const im of heroes.values()) im.count = 0;
    const cx = Math.floor(px / HG), cz = Math.floor(pz / HG), R = Math.ceil(HERO_R / HG);
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const l = grid.get(`${cx + a},${cz + b}`); if (!l) continue;
      for (const it of l) {
        if (Math.hypot(it.x - px, it.z - pz) > HERO_R + it.sx) continue;
        const h = heroes.get(`${it.kind}:${it.v}`); if (h.count >= CAP) continue;
        h.setMatrixAt(h.count, it.m); h.setColorAt(h.count, it.c); h.count++;
        for (const [im, i] of it.slots) { im.setMatrixAt(i, ZERO); touched.add(im); }
        heroSet.push(it);
      }
    }
    for (const im of touched) im.instanceMatrix.needsUpdate = true;
    for (const h of heroes.values()) { h.instanceMatrix.needsUpdate = true; if (h.instanceColor) h.instanceColor.needsUpdate = true; }
  };
  const counts = items.reduce((a, it) => { const k = it.small ? 'pebble' : it.kind; a[k] = (a[k] || 0) + 1; return a; }, {});
  return { items: items.length, counts, chunks: lods.length, meshes: calls, update, trisHero: shapes.chaos[0].hero.index.count / 3, trisNear: shapes.chaos[0].near.index.count / 3, trisFar: shapes.chaos[0].far.index.count / 3 };
}
