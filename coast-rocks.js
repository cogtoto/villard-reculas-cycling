// Granite de la Côte Sauvage / Grande Côte : blocs arrondis à diaclases, dalles (platiers) et chaos rocheux,
// placés sur l'estran rocheux IGN (BD TOPO zone_d_estran « Rocher »).
// Technique : icosphère soudée + bruit fbm/ridged + coupes planes quasi orthogonales (diaclases) + lissage
// (arrondi d'érosion) + cavité cuite en couleur de sommet — d'après les études publiques « procedural rock »
// (vault80.com/blog/procedural-rock, 3d.tosijs.net/procedural-rock, discourse.threejs.org « 100K procedural rocks »).
// Bruit : ImprovedNoise (three.js examples, MIT). Fusion : BufferGeometryUtils.mergeVertices (three.js, MIT).
import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bakeMerged, withNearCollapse, nearUniforms } from './lod-ring.js';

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
  const ox = rand() * 50, oy = rand() * 50, oz = rand() * 50, pw = (opt.pw ?? (3 + rand() * 1.5)) + 1.6;   // plus anguleux (cube moins arrondi)
  const cuts = [];
  for (let c = 0; c < (opt.cuts ?? 4) + 3; c++) {   // + 3 diaclases : faces planes, arêtes vives
    const a = rand() * Math.PI * 2, up = rand() < 0.3;
    const v = up ? new THREE.Vector3((rand() - 0.5) * 0.4, 1, (rand() - 0.5) * 0.4) : new THREE.Vector3(Math.cos(a), (rand() - 0.5) * 0.3, Math.sin(a));
    cuts.push({ n: v.normalize(), o: 0.5 + rand() * 0.28 });
  }
  const v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const L = Math.pow(Math.pow(Math.abs(d.x), pw) + Math.pow(Math.abs(d.y), pw) + Math.pow(Math.abs(d.z), pw), 1 / pw);
    const big = fbm(d.x * 1.1 + ox, d.y * 1.1 + oy, d.z * 1.1 + oz, 3);
    const mid = fbm(d.x * 3.3 + oz, d.y * 3.3 + ox, d.z * 3.3 + oy, 3);
    const ridge = Math.pow(1 - Math.abs(PN.noise(d.x * 2.2 + oy, d.y * 4.5 + oz, d.z * 2.2 + ox)), 7);
    const sheet = Math.pow(1 - Math.abs(Math.sin(d.y * (opt.sheets ?? 5) + big * 2)), 10);   // feuilletage horizontal
    const lay = (Math.round(d.y * (opt.sheets ?? 5) * 0.9 + big * 1.5) & 1) ? 1 : -1;   // strates : lits en léger retrait / saillie (dalles superposées)
    const r = (1 + big * 0.13 + mid * 0.05 - ridge * 0.07 - sheet * 0.05 + lay * 0.035) / L;
    v.set(d.x * r * S[0], d.y * r * S[1], d.z * r * S[2]);
    for (const c of cuts) { const t = v.dot(c.n) - c.o * (Math.abs(c.n.y) > 0.6 ? S[1] : (S[0] + S[2]) / 2); if (t > 0) v.addScaledVector(c.n, -t); }   // diaclases franches (faces planes, arêtes vives)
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
      const k = nb[i].size, w = 0.05;   // quasi pas d'adoucissement : on garde les facettes
      P[i * 3] = Q[i * 3] * (1 - w) + (sx / k) * w; P[i * 3 + 1] = Q[i * 3 + 1] * (1 - w) + (sy / k) * w; P[i * 3 + 2] = Q[i * 3 + 2] * (1 - w) + (sz / k) * w;
    } }
  g.computeVertexNormals();
  const N = g.attributes.normal.array, col = new Float32Array(n * 3);
  const tones = [[0xb4b2ac, 0x98958e], [0xbab5a8, 0x9c978b], [0xa9acac, 0x8e9292]][Math.floor(rand() * 3)];   // granite gris clair, ocre pâle, gris-bleu
  const A = new THREE.Color(tones[0]), B = new THREE.Color(tones[1]), DARK = new THREE.Color(0x3a3a3b), EDGE = new THREE.Color(0xdedad2), c = new THREE.Color();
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
  // v0.5.69 : chaque bloc est d'abord sculpté et orienté à l'origine (boîte englobante réelle),
  // puis posé : au sol (fond enfoncé) ou empilé (assis DANS le sommet réel du bloc porteur, jamais en surplomb).
  const make = (S, rotY, opt) => {
    const g = sculptBlock(Math.floor(rand() * 1e6) + 1, detail, S, opt);
    g.applyMatrix4(M.compose(new THREE.Vector3(), q.setFromEuler(e.set((rand() - 0.5) * 0.2, rotY, (rand() - 0.5) * 0.2)), new THREE.Vector3(1, 1, 1)));
    g.computeBoundingBox(); return g;
  };
  const put = (g, x, y, z) => { g.translate(x, y, z); g.computeBoundingBox(); parts.push(g); return g; };
  // bloc au sol : le fond descend au moins de sink × sa hauteur sous le plan du sol local (y = 0)
  const add = (S, pos, rotY, opt, sink = 0.12) => {
    const g = make(S, rotY, opt), bb = g.boundingBox, H = bb.max.y - bb.min.y;
    return put(g, pos[0], Math.min(pos[1], -sink * H - bb.min.y), pos[2]);
  };
  // bloc empilé sur un ou plusieurs porteurs : empreinte contenue dans le sommet réel des porteurs,
  // fond enfoncé de sink (≥ 35 %) de sa hauteur sous la surface la plus haute du porteur sous son empreinte.
  const stack = (S, sup, ox, oz, rotY, opt, sink = 0.38) => {
    const g = make(S, rotY, opt);
    let topY = -1e9; for (const s of sup) topY = Math.max(topY, s.boundingBox.max.y);
    let ax0 = 1e9, ax1 = -1e9, az0 = 1e9, az1 = -1e9;   // empreinte du sommet des porteurs (sommets dans le tiers supérieur)
    for (const s of sup) { const p = s.attributes.position, sh = s.boundingBox.max.y - s.boundingBox.min.y;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > s.boundingBox.max.y - sh * 0.3) { const x = p.getX(i), z = p.getZ(i); ax0 = Math.min(ax0, x); ax1 = Math.max(ax1, x); az0 = Math.min(az0, z); az1 = Math.max(az1, z); } }
    let bb = g.boundingBox; const hx = (bb.max.x - bb.min.x) / 2, hz = (bb.max.z - bb.min.z) / 2;
    const k = Math.min(1, 0.8 * (ax1 - ax0) / (2 * hx), 0.8 * (az1 - az0) / (2 * hz));   // jamais plus large que 80 % du sommet porteur
    if (k < 1) { g.scale(k, k, k); g.computeBoundingBox(); bb = g.boundingBox; }
    const bx = (bb.max.x + bb.min.x) / 2, bz = (bb.max.z + bb.min.z) / 2, ex = (bb.max.x - bb.min.x) / 2, ez = (bb.max.z - bb.min.z) / 2;
    const cl = (v, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));
    const cx = cl((ax0 + ax1) / 2 + ox, ax0 + ex * 1.1, ax1 - ex * 1.1), cz = cl((az0 + az1) / 2 + oz, az0 + ez * 1.1, az1 - ez * 1.1);
    let sy = -1e9;   // surface la plus haute du porteur sous l'empreinte du bloc
    for (const s of sup) { const p = s.attributes.position;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - cx) < ex && Math.abs(p.getZ(i) - cz) < ez) sy = Math.max(sy, p.getY(i)); }
    if (sy < -1e8) sy = topY;
    const H = bb.max.y - bb.min.y;
    return put(g, cx - bx, sy - sink * H - bb.min.y, cz - bz);
  };
  if (kind === 'boulder') add([0.55, 0.42, 0.5], [0, 0, 0], rand() * 6);
  else if (kind === 'slab') {
    add([0.7, 0.16, 0.55], [0, 0, 0], 0, { pw: 4, flatTop: 0.35, cuts: 2, sheets: 3 });
    if (rand() < 0.7) add([0.32, 0.13, 0.3], [0.35 + rand() * 0.2, 0.03, (rand() - 0.5) * 0.5], rand() * 6, { pw: 4, flatTop: 0.3, cuts: 2 });
  } else if (kind === 'tor') {
    const b0 = add([0.55, 0.36, 0.48], [0, 0, 0], rand() * 6);
    const b1 = stack([0.42, 0.3, 0.38], [b0], (rand() - 0.5) * 0.15, (rand() - 0.5) * 0.15, rand() * 6);
    if (rand() < 0.6) stack([0.28, 0.22, 0.26], [b1], (rand() - 0.5) * 0.15, (rand() - 0.5) * 0.12, rand() * 6);
    add([0.3, 0.25, 0.3], [0.55, -0.12, 0.2], rand() * 6);
  } else if (kind === 'massif') {   // amas de boules de granite entassées (Côte Sauvage) : socle large, blocs empilés, sommet arrondi
    const nb = 3 + Math.floor(rand() * 2), base = [], mids = [];
    for (let i = 0; i < nb; i++) { const a = (i / nb) * 6.28 + rand() * 0.8, r = 0.22 + rand() * 0.12, s = 0.3 + rand() * 0.1;
      base.push(add([s * 1.1, s * (0.7 + rand() * 0.25), s], [Math.cos(a) * r, 0.05, Math.sin(a) * r], rand() * 6, { pw: 3.2 + rand(), sheets: 4, cuts: 4 })); }
    const nm = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < nm; i++) { const a = rand() * 6.28, r = 0.08 + rand() * 0.12, s = 0.24 + rand() * 0.08;
      const S = [s * 1.05, s * (0.75 + rand() * 0.2), s]; rand();
      mids.push(stack(S, base, Math.cos(a) * r, Math.sin(a) * r, rand() * 6, { pw: 3 + rand(), cuts: 4 })); }
    if (rand() < 0.75) { const ox = (rand() - 0.5) * 0.15; stack([0.17, 0.15, 0.16], mids, ox, (rand() - 0.5) * 0.15, rand() * 6, { pw: 3, cuts: 3 }); }
    for (let i = 0; i < 3; i++) { const a = rand() * 6.28; add([0.14, 0.1, 0.13], [Math.cos(a) * 0.5, -0.02, Math.sin(a) * 0.45], rand() * 6); }
  } else if (kind === 'cliff') {     // falaise basse : x le long du rivage, +z vers la mer, sommet ≈ y 1
    let x = -0.5;
    while (x < 0.45) {
      const w = 0.09 + rand() * 0.08, h = 0.3 + rand() * 0.25, zb = -0.08 + (rand() - 0.5) * 0.22; x += w;
      add([w * 1.1, h, 0.3 + rand() * 0.08], [x, 1e9, zb - 0.14], (rand() - 0.5) * 0.5, { pw: 2.8 + rand() * 1.4, cuts: 4, sheets: 5 + rand() * 3, flatTop: 0.5 });
      if (rand() < 0.6) add([0.08 + rand() * 0.06, 0.1 + rand() * 0.1, 0.1 + rand() * 0.05], [x + (rand() - 0.5) * 0.1, 0.05, 0.22 + rand() * 0.18], rand() * 6, { pw: 3 });
      x += w * (0.55 + rand() * 0.4);
    }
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

export function graniteMaterial(SEA, cliff = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, flatShading: true });
  m.customProgramCacheKey = () => (cliff ? 'granite-cliff' : 'granite');   // (c3 : sans clé, falaise et rochers partageaient le même programme)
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
        vec3 c = diffuseColor.rgb * 0.40 * vec3(1.02, 0.99, 0.95);   // couleurs de sommet en sRGB clair -> albédo linéaire du granite (~0.09)
        c = mix(c, c * vec3(1.14, 0.98, 0.80), smoothstep(0.5, 0.78, n1) * 0.5);           // patines ocre / rouille
        c *= 0.93 + (n3 * 0.6 + n2 * 0.4) * 0.12 * (1.0 - smoothstep(60.0, 250.0, dist));                     // grain
        float up = clamp(vRN.y, 0.0, 1.0);
        float lp = rn(vRW * 0.9 + 3.0) * 0.7 + n3 * 0.3;
        float lichY = smoothstep(0.72, 0.84, lp) * smoothstep(0.3, 0.8, up);                  // lichen jaune-orangé (Xanthoria), en plaques
        c = mix(c, vec3(0.26, 0.19, 0.055), lichY * 0.42);
        float lichW = smoothstep(0.3, 0.16, lp) * (0.3 + up * 0.7);                         // lichen gris-blanc
        c = mix(c, vec3(0.30, 0.30, 0.27), lichW * 0.4);
        float rust = smoothstep(0.55, 0.8, rn(vec3(vRW.x * 0.6, vRW.y * 0.12, vRW.z * 0.6) + 11.0)) * (0.6 + 0.4 * n2);   // coulures d'oxyde de fer
        c = mix(c, c * vec3(1.14, 0.97, 0.80), rust * 0.4);
        ${cliff ? `float top = smoothstep(0.72, 0.9, up) * smoothstep(uSea + 2.5, uSea + 4.0, vRW.y) * smoothstep(0.25, 0.45, rn(vRW * 0.5 + 5.0) * 0.6 + up * 0.5);
        c = mix(c, mix(vec3(0.06, 0.07, 0.03), vec3(0.11, 0.09, 0.04), n2), top);   // lande rase sur le haut de falaise` : ''}
        float wet = 1.0 - smoothstep(uSea + 0.2, uSea + 1.1 + n1 * 0.5, vRW.y);              // roche mouillée
        c = mix(c, c * vec3(0.38, 0.44, 0.47), wet);   // base mouillée : plus sombre, froide
        float weed = 1.0 - smoothstep(uSea - 0.2, uSea + 0.45, vRW.y);                      // algues brunes
        c = mix(c, vec3(0.03, 0.045, 0.03), weed * 0.85);
        diffuseColor.rgb = c * vec3(1.04, 0.97, 1.14); // compense le fill hémisphérique bleu/vert (sky-system) qui verdit le gris`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.35, wet * 0.8);`)
      .replace('#include <opaque_fragment>', `
        { // toon : éclairage en paliers doux (≈4 bandes), 70 % de l'effet
          float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          float s = sqrt(max(lum, 0.0)) * 9.0; s = floor(s) + smoothstep(0.38, 0.62, fract(s)); s /= 9.0;
          outgoingLight = mix(outgoingLight, outgoingLight * (s * s / max(lum, 1e-4)), 0.7);
        }
        #include <opaque_fragment>`);
  };
  return m;
}

export function addGraniteCoast(scene, track, terrain, opts = {}) {
  const tRock = performance.now();
  const T = terrain, CM = T.meta.cls, CD = T.assets.cls.data, SEA = T.SEA;
  const shapes = {};
  for (const [kind, nv] of [['chaos', 3], ['tor', 2], ['slab', 2], ['boulder', 3], ['massif', 3], ['cliff', 2]]) {
    const big = kind === 'massif' || kind === 'cliff';
    shapes[kind] = Array.from({ length: nv }, (_, k) => ({
      hero: buildShape(kind, 100 + k * 17 + kind.length, big ? 3 : 2), near: buildShape(kind, 100 + k * 17 + kind.length, 1),
      far: buildShape(kind, 100 + k * 17 + kind.length, 0) }));
  }
  const cliffTop = shapes.cliff.reduce((m, sh) => { sh.near.computeBoundingBox(); return m + sh.near.boundingBox.max.y * 0.92 / shapes.cliff.length; }, 0);
  // masque « proche du tracé » (≤ 700 m) sur grille 50 m
  const G = 50, near = new Set();
  for (let i = 0; i < track.pts.length; i++) {
    const p = track.pts[i], cx = Math.floor(p.x / G), cz = Math.floor(p.z / G), R = 14;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (a * a + b * b <= R * R) near.add(`${cx + a},${cz + b}`);
  }
  const items = [];
  seed = 4242;
  const nearRoad = (x, z) => T.distTo(x, z) < 7;
  // 1) falaises basses + amas massifs le long du rivage (une seule pièce par case de 26 m / 34 m)
  const cliffCell = new Set(), massCell = new Set(), seaish = (k) => k === 1 || k === 2;
  const tScan1 = performance.now();
  for (let j = 3; j < CM.ny - 3; j++) for (let i = 3; i < CM.nx - 3; i++) {
    if (CD[j * CM.nx + i] !== 3) continue;
    const lat = CM.latN - j * CM.step, lon = CM.lonW + i * CM.step, [x, z] = T.toXZ(lat, lon);
    if (!near.has(`${Math.floor(x / G)},${Math.floor(z / G)}`)) continue;
    let vx = 0, vz = 0, nl = 0, ns = 0;
    for (let a = 0; a < 12; a++) { const ca = Math.cos(a * 0.5236), sa = Math.sin(a * 0.5236), k = T.classAt(x + ca * 16, z + sa * 16);
      if (seaish(k)) { vx += ca; vz += sa; ns++; } else if (k !== 3) { vx -= ca; vz -= sa; nl++; } }
    const L = Math.hypot(vx, vz); if (L < 1) continue; vx /= L; vz /= L;           // (vx, vz) : vers la mer
    if (nl >= 2) {                                                                 // pied de côte : falaise si la terre est haute
      const ck = `${Math.floor(x / 26)},${Math.floor(z / 26)}`; if (cliffCell.has(ck)) continue;
      let top = -9; for (const r of [8, 12]) top = Math.max(top, T.heightAt(x - vx * r, z - vz * r));
      const h = top - SEA; if (h < 3) continue;
      const sx = 15 + rand() * 8, sz = 14 + rand() * 6;
      if (T.distTo(x, z) < Math.max(sx * 0.55, sz * 0.75) + 6) continue;
      cliffCell.add(ck);
      items.push({ kind: 'cliff', v: Math.floor(rand() * 2), x: x + vx * 2, z: z + vz * 2, y: SEA - 1.2, sx, sy: Math.min((h + 0.2) / cliffTop, 24), sz, r: Math.atan2(vx, vz) });
    } else if (ns >= 2 && rand() < 0.45) {                                          // au bord de l'eau : amas massifs
      const mk = `${Math.floor(x / 34)},${Math.floor(z / 46)}`; if (massCell.has(mk)) continue;
      const s = 9 + rand() * 13; if (T.distTo(x, z) < s * 0.6 + 6) continue;
      massCell.add(mk);
      const cx = x + (rand() - 0.5) * 8, cz = z + (rand() - 0.5) * 8;
      items.push({ kind: 'massif', v: Math.floor(rand() * 3), x: cx, z: cz, y: Math.max(T.heightAt(cx, cz), SEA - 1.2) - s * 0.06, sx: s * (0.9 + rand() * 0.3), sy: s * (0.7 + rand() * 0.45), sz: s * (0.85 + rand() * 0.3), r: rand() * 6.28 });
      for (let k = 0, nk = 1 + Math.floor(rand() * 3); k < nk; k++) {              // satellites
        const a = rand() * 6.28, rr = s * (0.55 + rand() * 0.35), q = 2.5 + rand() * 4, px = cx + Math.cos(a) * rr, pz = cz + Math.sin(a) * rr;
        if (T.distTo(px, pz) < q * 0.6 + 5) continue;
        items.push({ kind: rand() < 0.4 ? 'tor' : 'chaos', v: Math.floor(rand() * 2), x: px, z: pz, y: Math.max(T.heightAt(px, pz), SEA - 1.4) - q * 0.12, sx: q, sy: q * (0.7 + rand() * 0.4), sz: q * (0.9 + rand() * 0.2), r: rand() * 6.28 });
      }
    }
  }
  console.log('PHASE granite-scan1', (performance.now() - tScan1).toFixed(0) + 'ms');
  const tScan2 = performance.now();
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
    if (land > 0 && r < 0.12) {                      // front de côte : chaos et tors (blocs empilés)
      const s = 4 + rand() * 6, tor = rand() < 0.35;
      items.push({ kind: tor ? 'tor' : 'chaos', v: Math.floor(rand() * (tor ? 2 : 3)), x: jx, z: jz, y: g - s * 0.12, sx: s * (0.9 + rand() * 0.3), sy: s * (0.75 + rand() * 0.4), sz: s * (0.9 + rand() * 0.3), r: rand() * 6.28 });
    } else if (r < 0.045) {                         // platier : dalles larges et basses
      const s = 7 + rand() * 9;
      items.push({ kind: 'slab', v: Math.floor(rand() * 2), x: jx, z: jz, y: g - 0.2, sx: s, sy: 5 + rand() * 4, sz: s * (0.7 + rand() * 0.4), r: rand() * 6.28 });
    } else if (r < 0.09 + sea * 0.01) {             // chaos isolés dans l'estran
      const s = 2.5 + rand() * 4;
      items.push({ kind: 'chaos', v: Math.floor(rand() * 3), x: jx, z: jz, y: g - s * 0.15, sx: s, sy: s * (0.6 + rand() * 0.4), sz: s * (0.8 + rand() * 0.3), r: rand() * 6.28 });
    } else if (r < 0.13) {                          // blocs et galets
      const s = 0.6 + rand() * 1.6;
      items.push({ kind: 'boulder', v: Math.floor(rand() * 3), small: s < 1.1, x: jx, z: jz, y: g - s * 0.12, sx: s * 2, sy: s * 2, sz: s * 2, r: rand() * 6.28 });
    }
  }
  console.log('PHASE granite-scan2', (performance.now() - tScan2).toFixed(0) + 'ms', 'items', items.length);
  // LOD « anneau » (perf Pavilion) : < 60 m héros détaillés (ombres), < 180 m instanciés moyens,
  // au-delà un maillage fusionné par carré de 600 m (gros blocs jusqu'à 3,5 km, petits jusqu'à 1,3 km).
  const U = nearUniforms();
  const mat = graniteMaterial(SEA), cliffMat = graniteMaterial(SEA, true);
  const farMat = withNearCollapse(graniteMaterial(SEA), U, 'rock'), farCliffMat = withNearCollapse(graniteMaterial(SEA, true), U, 'rockc');
  const isCliff = (it) => it.kind === 'cliff';
  const q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  const tint = [new THREE.Color(1, 1, 1), new THREE.Color(1.04, 0.99, 0.92), new THREE.Color(0.95, 0.96, 0.98), new THREE.Color(1.05, 0.98, 0.9), new THREE.Color(1.06, 0.97, 0.86)];   // + granit ocre pâle
  for (const it of items) {
    seed = Math.floor(Math.abs(it.x * 13 + it.z * 7)) % 2147483646 + 1;
    q.setFromEuler(e.set((rand() - 0.5) * 0.25, it.r, (rand() - 0.5) * 0.25));
    it.m = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q.clone(), new THREE.Vector3(it.sx, it.sy, it.sz));
    it.c = col.copy(tint[Math.floor(rand() * 5)]).multiplyScalar(0.92 + rand() * 0.14).clone();
  }
  // v0.5.69 : assise des blocs de base sur le terrain réel — tous les sommets du dessous (plaque d'appui,
  // inclinaison et rotation comprises) doivent passer sous le terrain le plus bas sous l'empreinte : aucun
  // bloc ne flotte sur une pente. (Sous l'eau profonde on s'arrête à SEA − 2 m, invisible.)
  const footCache = new Map(), wv = new THREE.Vector3();
  const footOf = (kind, v) => { const k = kind + v; if (footCache.has(k)) return footCache.get(k);
    const g = shapes[kind][v].near; g.computeBoundingBox(); const bb = g.boundingBox, p = g.attributes.position, H = bb.max.y - bb.min.y, out = [];
    const ext = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    for (let i = 0; i < p.count; i++) if (p.getY(i) < bb.min.y + H * 0.14) out.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
    // + 4 coins de l'empreinte au niveau du fond
    for (const [sx, sz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) out.push(new THREE.Vector3(bb.min.x + (bb.max.x - bb.min.x) * (0.15 + 0.7 * sx), bb.min.y + H * 0.05, bb.min.z + (bb.max.z - bb.min.z) * (0.15 + 0.7 * sz)));
    const step = Math.max(1, Math.floor(out.length / 48)), f = { pts: out.filter((_, i) => i % step === 0 || i >= out.length - 4), H, ext };
    footCache.set(k, f); return f; };
  let reseated = 0;
  for (const it of items) {
    const f = footOf(it.kind, it.v); let drop = -1e9;
    for (const v of f.pts) { wv.copy(v).applyMatrix4(it.m); drop = Math.max(drop, wv.y - Math.max(T.heightAt(wv.x, wv.z), SEA - 2.0)); }
    drop += f.H * it.sy * 0.06;                     // fond franchement enfoncé (≥ 6 % de la hauteur sous le point le plus bas)
    if (drop > 0) { it.y -= drop; it.m.elements[13] -= drop; reseated++; }
  }
  console.log('PHASE granite-reseat', reseated, '/', items.length);
  let calls = 0;
  const C = 600, chunks = new Map();
  for (const it of items) { if (it.small) continue; const k = `${Math.floor(it.x / C)},${Math.floor(it.z / C)}`; if (!chunks.has(k)) chunks.set(k, { cx: (Math.floor(it.x / C) + 0.5) * C, cz: (Math.floor(it.z / C) + 0.5) * C, big: [], small: [] }); chunks.get(k)[['massif', 'cliff', 'slab', 'tor'].includes(it.kind) ? 'big' : 'small'].push(it); }
  const far = [];
  for (const ch of chunks.values()) for (const [key, maxD] of [['big', 3500], ['small', 1300]]) {
    for (const cl of [false, true]) {
      const list = ch[key].filter((it) => isCliff(it) === cl); if (!list.length) continue;
      const geo = bakeMerged(list, (it) => shapes[it.kind][it.v].far, (it) => it.m, (it) => it.c);
      const mesh = new THREE.Mesh(geo, cl ? farCliffMat : farMat); mesh.receiveShadow = true; mesh.userData.cat = 'rock';
      scene.add(mesh); calls++; far.push({ mesh, cx: ch.cx, cz: ch.cz, maxD });
    }
  }
  // anneaux dynamiques : une InstancedMesh par forme (capacité = densité max observée)
  const grid = new Map(), HG = 50;
  for (const it of items) { const k = `${Math.floor(it.x / HG)},${Math.floor(it.z / HG)}`; (grid.get(k) || grid.set(k, []).get(k)).push(it); }
  const NEAR_R = 180, HERO_R = 60, RG = Math.ceil(NEAR_R / HG) + 1;
  const capN = new Map(), capH = new Map();
  for (const [k] of grid) {
    const [gx, gz] = k.split(',').map(Number), cn = new Map(), ch2 = new Map();
    for (let a = -RG; a <= RG; a++) for (let b = -RG; b <= RG; b++) { const l = grid.get(`${gx + a},${gz + b}`); if (!l) continue;
      for (const it of l) { const sk = `${it.kind}:${it.v}:${it.small ? 1 : 0}`; cn.set(sk, (cn.get(sk) || 0) + 1); if (Math.abs(a) <= 2 && Math.abs(b) <= 2) ch2.set(sk, (ch2.get(sk) || 0) + 1); } }
    for (const [sk, n] of cn) capN.set(sk, Math.max(capN.get(sk) || 0, n));
    for (const [sk, n] of ch2) capH.set(sk, Math.max(capH.get(sk) || 0, n));
  }
  const nearM = new Map(), heroM = new Map();
  for (const [sk, n] of capN) {
    const [kind, v, small] = sk.split(':'), sh = shapes[kind][+v], cl = kind === 'cliff';
    const nm = new THREE.InstancedMesh(small === '1' ? sh.far : sh.near, cl ? cliffMat : mat, n); nm.count = 0; nm.visible = false; nm.frustumCulled = false; nm.receiveShadow = true; nm.userData.cat = 'rock';
    scene.add(nm); calls++; nearM.set(sk, nm);
    if (small !== '1') { const hm = new THREE.InstancedMesh(sh.hero, cl ? cliffMat : mat, capH.get(sk) || 1); hm.count = 0; hm.visible = false; hm.frustumCulled = false; hm.castShadow = true; hm.receiveShadow = true; hm.userData.cat = 'rock'; scene.add(hm); calls++; heroM.set(sk, hm); }
  }
  let lastX = 1e9, lastZ = 1e9;
  const update = (cam) => {
    const px = cam.position.x, pz = cam.position.z;
    for (const f of far) f.mesh.visible = Math.hypot(px - f.cx, pz - f.cz) - C * 0.71 < f.maxD;
    if (Math.hypot(px - lastX, pz - lastZ) < 12) return;
    lastX = px; lastZ = pz;
    for (const im of nearM.values()) im.count = 0;
    for (const im of heroM.values()) im.count = 0;
    const cx = Math.floor(px / HG), cz = Math.floor(pz / HG), R = Math.ceil(NEAR_R / HG);
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const l = grid.get(`${cx + a},${cz + b}`); if (!l) continue;
      for (const it of l) {
        const d = Math.hypot(it.x - px, it.z - pz); if (d >= NEAR_R) continue;
        const sk = `${it.kind}:${it.v}:${it.small ? 1 : 0}`;
        const im = d < HERO_R + it.sx && heroM.has(sk) && heroM.get(sk).count < heroM.get(sk).instanceMatrix.count ? heroM.get(sk) : nearM.get(sk);
        if (im.count >= im.instanceMatrix.count) continue;
        im.setMatrixAt(im.count, it.m); im.setColorAt(im.count, it.c); im.count++;
      }
    }
    for (const im of [...nearM.values(), ...heroM.values()]) { im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    U.c.value.set(px, pz); U.r.value = NEAR_R;     // le fusionné escamote exactement ce que l'anneau affiche
  };
  const counts = items.reduce((a, it) => { const k = it.small ? 'pebble' : it.kind; a[k] = (a[k] || 0) + 1; return a; }, {});
  console.log('PHASE granite-total', (performance.now() - tRock).toFixed(0) + 'ms', 'items', items.length);
  return { all: items, items: items.length, counts, chunks: chunks.size, meshes: calls, update, trisHero: shapes.chaos[0].hero.index.count / 3, trisNear: shapes.chaos[0].near.index.count / 3, trisFar: shapes.chaos[0].far.index.count / 3 };
}
