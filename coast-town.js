import { inSeafrontStrip } from './coast-seaview.js';
// Villes de la Côte d'Amour, d'après photos (refs/ : port du Croisic, maisons de quai, criée, villas de La Baule / Pornichet)
// et données IGN BD TOPO (emprise + hauteur des bâtiments, nature Église/Industriel, quais / murs de soutènement,
// clochers) + phare du Tréhic (coordonnées Wikipédia).
// Murs : un seul matériau instancié ; style par instance (attribut aStyle) -> enduit blanc/crème à volets, granit appareillé,
// colombages anglo-normands (La Baule), immeubles, entrepôt (criée), église. Fenêtres / volets / portes procéduraux en shader.
import * as THREE from 'three';
import { addCoastChurches, churchFrames, churchClaim } from './coast-churches.js';
import { addLaBauleHermitage, hermitageClaim } from './coast-hermitage.js';
import { addChapelleSainteAnne, sainteAnneClaim } from './coast-sainte-anne.js';
import { inPort } from './coast-seaside.js';
import { makeRoofGeometry } from './decor.js';
import { bakeMerged, withNearCollapse, nearUniforms } from './lod-ring.js';
import { nearTrackCells } from './coast.js';
import { takeCroisicCriee, addCroisicPort, addCroisicHarborBoats } from './croisic-port.js';

let seed = 99;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const pick = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
const ST = { WHITE: 0, CREAM: 1, GRANITE: 2, TIMBER: 3, BLOCK: 4, HALL: 5, CHURCH: 6, MASONRY: 7, HUT: 8 };

// zones (longitude) : Le Croisic | Batz | Le Pouliguen | La Baule – Pornichet
const zoneOf = (lon) => (lon < -2.497 ? 'croisic' : lon < -2.455 ? 'batz' : lon < -2.415 ? 'pouliguen' : 'baule');

function wallMaterial() {
  const shut = [0x4f6f8f, 0x7fa3c0, 0xd5dadb, 0x3f6650, 0x2c4567, 0x8a3b32, 0x6b4a32].map((h) => new THREE.Color(h));
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShut = { value: shut };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aStyle; varying vec4 vStyle; varying vec3 vWall; varying vec3 vSc; varying vec3 vWP2;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        bool sideX = abs(normal.x) > 0.5;
        vWall = vec3(sideX ? position.z * sc.z : position.x * sc.x, position.y * sc.y, abs(normal.y));
        vSc = vec3(sideX ? sc.z : sc.x, sc.y, 0.0); vStyle = aStyle;
        vWP2 = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uShut[7]; varying vec4 vStyle; varying vec3 vWall; varying vec3 vSc; varying vec3 vWP2;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int st = int(vStyle.x + 0.5);
        vec3 base = diffuseColor.rgb;
        float camD = length(vWP2 - cameraPosition), det = 1.0 - smoothstep(250.0, 700.0, camD);
        if (vWall.z < 0.5) {
          float W = vSc.x, H = vSc.y, u = vWall.x + W * 0.5, y = vWall.y - 0.2;
          vec3 c = base;
          if (st == 2 || st == 6 || st == 7) {                       // granit appareillé
            float row = floor(y / 0.42), bu = (u + mod(row, 2.0) * 0.45) / (0.8 + h21(vec2(row, 3.0)) * 0.4);
            float id = h21(vec2(row, floor(bu)));
            c *= 0.8 + id * 0.35; c = mix(c, c * vec3(1.12, 0.95, 0.82), step(0.82, id) * 0.6);
            float joint = max(1.0 - smoothstep(0.0, 0.035, fract(y / 0.42)), 1.0 - smoothstep(0.0, 0.04, fract(bu)));
            c = mix(c, vec3(0.55, 0.53, 0.5), joint * 0.6 * det);
            if (st == 7 && vStyle.z > 0.5) c = mix(c * vec3(0.4, 0.42, 0.3), c, smoothstep(2.4, 3.6, y));   // pied de quai mouillé / algues
          }
          if (st == 3 && y > 3.0) {                                  // colombages (pans de bois) au-dessus du rez-de-chaussée
            float fy = fract((y - 3.0) / 2.9), fp = fract(u / 1.15), dg = fract((u + (y - 3.0)) / 2.3);
            float tim = max(max(1.0 - smoothstep(0.0, 0.07, fy), step(0.93, fp)), step(0.96, dg) * step(0.25, fy) * step(fy, 0.95));
            c = mix(c, vec3(0.06, 0.035, 0.02), tim * det);
          }
          if (st == 4) {                                             // immeubles du front de mer
            float fy = fract(y / 3.0), fx = fract(u / 3.4);
            float win = step(0.22, fy) * step(fy, 0.86) * step(0.12, fx) * step(fx, 0.88);
            vec3 glass = mix(vec3(0.05, 0.07, 0.1), vec3(0.22, 0.3, 0.38), smoothstep(0.55, 0.86, fy) * 0.6);
            if (y < 3.4) { win = step(0.06, fx) * step(fx, 0.94) * step(0.1, fy) * step(fy, 0.9); glass = vec3(0.07, 0.08, 0.09); }
            c = mix(c, glass, win * det);
            float slab = step(fy, 0.09) * step(3.4, y), shade = step(0.09, fy) * step(fy, 0.15) * step(3.4, y);
            c = mix(c, vec3(0.98, 0.98, 0.96), slab * det);                              // balcons filants
            c = mix(c, c * 0.55, shade * det);
            c = mix(c, c * 0.6, step(fy, 0.09) * step(0.3, fy) * 0.0);
          } else if (st == 5) {                                      // entrepôt / criée : grandes portes, petites baies hautes
            float bw = W / max(1.0, floor(W / 6.0)), fx = fract(u / bw);
            float door = step(abs(fx - 0.5), 0.22) * step(y, 3.4) * step(0.0, y);
            float hi = step(abs(fx - 0.5), 0.12) * step(4.6, y) * step(y, 5.6);
            c = mix(c, vec3(0.05, 0.06, 0.07), max(door * 0.9, hi * 0.8) * det);
            c = mix(c, vec3(0.6, 0.58, 0.54), step(abs(fx - 0.5), 0.27) * step(abs(fx - 0.5), 0.27) * (1.0 - step(abs(fx - 0.5), 0.22)) * step(y, 3.6) * det);
          } else if (st == 6) {                                      // église : baies en lancette
            float bw = W / max(1.0, floor(W / 4.0)), fx = fract(u / bw);
            float lan = step(abs(fx - 0.5), 0.1) * step(2.0, y) * step(y, 7.0 - abs(fx - 0.5) * 8.0);
            c = mix(c, vec3(0.03, 0.04, 0.06), lan * det);
          } else if (st <= 3) {                                      // maisons : fenêtres à volets, porte
            float nb = max(1.0, floor(W / 3.1)), bw = W / nb, bay = floor(u / bw), fx = fract(u / bw);
            float fl = floor(y / 2.9), fy = fract(y / 2.9), dx = abs(fx - 0.5) * bw;
            float topOK = step(y, H - 1.3);
            bool doorBay = (bay == floor(nb * 0.5)) && fl < 0.5 && vStyle.w > 0.5;
            float win = step(dx, 0.55) * step(0.3, fy) * step(fy, 0.8) * topOK;
            float door = doorBay ? step(dx, 0.55) * step(fy, 0.78) : 0.0;
            float sh = step(0.52, dx) * step(dx, 1.16) * step(0.28, fy) * step(fy, 0.82) * topOK * (doorBay ? 0.0 : 1.0) * step(st == 3 ? 3.0 : -1.0, y) ;
            float frame = (step(dx, 0.66) - step(dx, 0.55)) * step(0.26, fy) * step(fy, 0.84) * topOK;
            vec3 sc = uShut[int(vStyle.y + 0.5)];
            if (st == 2) c = mix(c, vec3(0.82, 0.8, 0.76), frame * det);   // encadrements clairs sur le granit
            c = mix(c, sc * (0.85 + 0.15 * step(0.5, fract(fy * 18.0))), sh * det);
            c = mix(c, vec3(0.025, 0.035, 0.05) + vec3(0.06) * step(0.72, fy), win * (doorBay ? 0.0 : 1.0) * det);
            c = mix(c, sc * 0.6, door * det);
          }
          if (st == 8) {                                             // cabine de plage : rayures verticales
            c = mix(c, vec3(0.92, 0.92, 0.9), step(0.5, fract(u / 0.5)));
          }
          diffuseColor.rgb = c;
        }`);
  };
  return m;
}

function roofMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRP;\nfloat rh1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dd = length(vRP - cameraPosition), det = 1.0 - smoothstep(150.0, 500.0, dd);
        float rw = floor(vRP.y / 0.2), sl = rh1(vec2(rw, floor((vRP.x + vRP.z + rw * 0.13) / 0.32)));
        diffuseColor.rgb *= mix(1.0, (0.86 + sl * 0.22) * (0.8 + 0.2 * smoothstep(0.0, 0.25, fract(vRP.y / 0.2))), det);
        diffuseColor.rgb *= 0.92 + 0.16 * rh1(floor(vRP.xz / 9.0));   // ardoises plus ou moins patinées`);
  };
  return m;
}

// Enregistrement des familles d'objets (matrice + couleur par objet) ; construit ensuite en « anneau » (voir lod-ring.js)
let REG = [];
function chunked(scene, baseGeo, mat, items, fill, opts = {}) {
  const mats = new Array(items.length), cols = new Array(items.length);
  const fake = { setMatrixAt: (i, m) => { mats[i] = m.clone(); }, setColorAt: (i, c) => { cols[i] = c.clone(); } };
  items.forEach((it, i) => fill(fake, i, it));
  REG.push({ geo: baseGeo, farGeo: opts.farGeo, mat, items, mats, cols, styles: opts.styleOf ? items.map(opts.styleOf) : null, cast: opts.cast !== false, far: opts.far !== false });
  return 0;
}

function buildRing(scene, NEAR_R = 350) {
  const U = nearUniforms(), C = 800, HG = 50;
  const farMat = withNearCollapse(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), U, 'town');
  // lointain : un maillage fusionné par carré de 800 m (toutes familles)
  const chunks = new Map(); let calls = 0;
  REG.forEach((R, ri) => { if (!R.far) return; R.mats.forEach((m, i) => { const k = `${Math.floor(m.elements[12] / C)},${Math.floor(m.elements[14] / C)}`; (chunks.get(k) || chunks.set(k, []).get(k)).push([ri, i]); }); });
  const far = [];
  for (const [k, list] of chunks) {
    const geo = bakeMerged(list, ([ri]) => REG[ri].farGeo || REG[ri].geo, ([ri, i]) => REG[ri].mats[i], ([ri, i]) => REG[ri].cols[i] || new THREE.Color(1, 1, 1));
    const mesh = new THREE.Mesh(geo, farMat); mesh.receiveShadow = true; mesh.userData.cat = 'town'; scene.add(mesh); calls++;
    const [a, b] = k.split(',').map(Number); far.push({ mesh, cx: (a + 0.5) * C, cz: (b + 0.5) * C });
  }
  // proche : une InstancedMesh par famille, capacité = densité max dans un rayon NEAR_R
  const grid = new Map();
  REG.forEach((R, ri) => R.mats.forEach((m, i) => { const k = `${Math.floor(m.elements[12] / HG)},${Math.floor(m.elements[14] / HG)}`; (grid.get(k) || grid.set(k, []).get(k)).push([ri, i]); }));
  const RG = Math.ceil(NEAR_R / HG) + 1, cap = REG.map(() => 1);
  for (const k of grid.keys()) { const [gx, gz] = k.split(',').map(Number), n = REG.map(() => 0);
    for (let a = -RG; a <= RG; a++) for (let b = -RG; b <= RG; b++) { const l = grid.get(`${gx + a},${gz + b}`); if (l) for (const [ri] of l) n[ri]++; }
    n.forEach((v, ri) => { cap[ri] = Math.max(cap[ri], v); }); }
  const near = REG.map((R, ri) => {
    const geo = R.styles ? R.geo.clone() : R.geo;
    const im = new THREE.InstancedMesh(geo, R.mat, cap[ri]); im.count = 0; im.visible = false; im.frustumCulled = false;
    im.castShadow = R.cast; im.receiveShadow = true; im.userData.cat = 'town';
    if (R.styles) { im.aStyle = new THREE.InstancedBufferAttribute(new Float32Array(cap[ri] * 4), 4); geo.setAttribute('aStyle', im.aStyle); }
    scene.add(im); calls++; return im;
  });
  let lx = 1e9, lz = 1e9;
  const update = (cam) => {
    const px = cam.position.x, pz = cam.position.z;
    for (const f of far) f.mesh.visible = Math.hypot(px - f.cx, pz - f.cz) - C * 0.71 < 4500;
    if (Math.hypot(px - lx, pz - lz) < 25) return;
    lx = px; lz = pz;
    near.forEach((im) => { im.count = 0; });
    const cx = Math.floor(px / HG), cz = Math.floor(pz / HG), R0 = Math.ceil(NEAR_R / HG);
    for (let a = -R0; a <= R0; a++) for (let b = -R0; b <= R0; b++) {
      const l = grid.get(`${cx + a},${cz + b}`); if (!l) continue;
      for (const [ri, i] of l) {
        const R = REG[ri], m = R.mats[i]; if (Math.hypot(m.elements[12] - px, m.elements[14] - pz) >= NEAR_R) continue;
        const im = near[ri]; if (im.count >= cap[ri]) continue;
        im.setMatrixAt(im.count, m); if (R.cols[i]) im.setColorAt(im.count, R.cols[i]);
        if (R.styles) im.aStyle.array.set(R.styles[i], im.count * 4);
        im.count++;
      }
    }
    near.forEach((im) => { im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; if (im.aStyle) im.aStyle.needsUpdate = true; });
    U.c.value.set(px, pz); U.r.value = NEAR_R;
  };
  return { update, calls, farChunks: far.length };
}

// ---- Bateaux « Wild Isles » : archétypes low-poly à couleurs par sommet (1 InstancedMesh par archétype, lointain fusionné)
function hullParts(secs, levels, deckCol, deckY) {
  // secs : [x, demi-largeur] de la poupe (x<0) à l'étrave ; levels : [y, facteur largeur, couleur de la bande sous ce niveau]
  const pos = [], col = [];
  const P = (s, l, side) => [secs[s][0] + (l === levels.length - 1 ? 0 : 0) , levels[l][0], side * secs[s][1] * levels[l][1]];
  const quad = (a, b, c, d, cc) => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); col.push(...cc); } };
  for (let s = 0; s < secs.length - 1; s++) for (let l = 0; l < levels.length - 1; l++) {
    const cc = levels[l + 1][2];
    for (const side of [-1, 1]) quad(P(s, l, side), P(s + 1, l, side), P(s + 1, l + 1, side), P(s, l + 1, side), cc);
  }
  for (let l = 0; l < levels.length - 1; l++) quad(P(0, l, -1), P(0, l, 1), P(0, l + 1, 1), P(0, l + 1, -1), levels[l + 1][2]); // tableau arrière
  for (let s = 0; s < secs.length - 1; s++) quad([secs[s][0], deckY, -secs[s][1]], [secs[s][0], deckY, secs[s][1]], [secs[s + 1][0], deckY, secs[s + 1][1]], [secs[s + 1][0], deckY, -secs[s + 1][1]], deckCol);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function colored(geo, c) { geo = geo.index ? geo.toNonIndexed() : geo; const n = geo.attributes.position.count; geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => c), 3)); return geo; }
function rod(a, b, r, c, seg = 3) {   // fil / tube fin entre deux points
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1); g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(A.x, A.y, A.z);
  return colored(g, c);
}
const box = (w, h, d, c, x, y, z) => colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const BW = [0.86, 0.85, 0.82], NAVY = [0.10, 0.16, 0.32], SLATE = [0.20, 0.30, 0.46], DARK = [0.09, 0.10, 0.12], GLASS = [0.06, 0.08, 0.11],
  TEAK = [0.55, 0.40, 0.25], DECK = [0.78, 0.76, 0.71], METAL = [0.80, 0.80, 0.78], RIG = [0.22, 0.22, 0.24], ANTIF = [0.42, 0.14, 0.12];
function finish(parts) { const out = mergeSimple(parts.map((p) => (p.index ? p.toNonIndexed() : p))); out.computeVertexNormals(); return out; }
export function boatArchetype(kind, far = false) {
  const parts = [];
  if (kind === 'sail') {   // voilier au mouillage : coque blanche effilée, liseré marine, cabine à hublots sombres, mât + bôme + taud, gréement fin
    const secs = [[-0.5, 0.135], [-0.36, 0.165], [-0.15, 0.172], [0.08, 0.162], [0.26, 0.125], [0.4, 0.07], [0.5, 0.004]];
    const lv = [[0.095, 1, BW], [0.078, 0.99, BW], [0.062, 0.97, NAVY], [0.012, 0.88, BW], [-0.008, 0.84, DARK], [-0.06, 0.42, DARK]];
    parts.push(hullParts(secs, far ? [lv[0], lv[2], lv[3], lv[5]] : lv, DECK, 0.095));
    parts.push(box(0.34, 0.055, 0.2, BW, -0.02, 0.122, 0));                          // rouf
    parts.push(box(0.3, 0.012, 0.16, BW, -0.02, 0.154, 0));
    if (!far) {
      parts.push(box(0.22, 0.02, 0.204, GLASS, -0.01, 0.128, 0));                     // vitrages latéraux teintés
      parts.push(box(0.16, 0.012, 0.19, DARK, -0.3, 0.092, 0));                       // cockpit en creux
      parts.push(box(0.012, 0.03, 0.2, BW, -0.22, 0.11, 0));                          // hiloire
    }
    parts.push(rod([0.05, 0.095, 0], [0.05, 1.44, 0], 0.0065, METAL, far ? 3 : 4));  // mât
    parts.push(rod([0.05, 0.235, 0], [-0.4, 0.235, 0], 0.005, METAL, 3));            // bôme
    parts.push(colored(new THREE.CylinderGeometry(0.019, 0.016, 0.4, far ? 4 : 6, 1).rotateZ(Math.PI / 2).translate(-0.17, 0.262, 0), [0.93, 0.92, 0.88])); // taud de grand-voile
    if (!far) {
      parts.push(rod([0.05, 1.42, 0], [0.49, 0.1, 0], 0.0022, RIG));                   // étai
      parts.push(rod([0.05, 1.3, 0], [0.02, 0.095, 0.16], 0.0018, RIG));               // haubans
      parts.push(rod([0.05, 1.3, 0], [0.02, 0.095, -0.16], 0.0018, RIG));
      parts.push(rod([0.05, 1.44, 0], [-0.49, 0.1, 0], 0.0018, RIG));                  // pataras
      parts.push(rod([0.08, 0.3, -0.12], [0.08, 0.3, 0.12], 0.003, METAL).rotateY(0)); // barres de flèche (petites)
    }
  } else if (kind === 'fishA' || kind === 'fishB') {   // chalutier / ligneur breton : franc-bord haut, timonerie, mât court
    const hullC = kind === 'fishA' ? [0.10, 0.20, 0.42] : [0.66, 0.30, 0.18], rail = kind === 'fishA' ? [0.86, 0.85, 0.80] : [0.56, 0.40, 0.24];
    const cabC = kind === 'fishA' ? [0.88, 0.87, 0.83] : [0.84, 0.80, 0.70], roofC = kind === 'fishA' ? [0.62, 0.18, 0.14] : [0.16, 0.22, 0.38];
    const secs = [[-0.5, 0.17], [-0.3, 0.2], [0, 0.205], [0.22, 0.18], [0.38, 0.12], [0.5, 0.02]];
    const lv = [[0.15, 1.02, rail], [0.125, 1, rail], [0.02, 0.9, hullC], [-0.005, 0.86, [0.9, 0.88, 0.82]], [-0.03, 0.8, ANTIF], [-0.08, 0.45, ANTIF]];
    parts.push(hullParts(secs, far ? [lv[0], lv[2], lv[4], lv[5]] : lv, [0.5, 0.45, 0.38], 0.12));
    parts.push(box(0.17, 0.13, 0.22, cabC, -0.2, 0.185, 0));                          // timonerie
    parts.push(box(0.2, 0.02, 0.25, roofC, -0.2, 0.26, 0));
    if (!far) {
      parts.push(box(0.12, 0.04, 0.224, GLASS, -0.19, 0.215, 0));                     // vitres
      parts.push(box(0.02, 0.04, 0.16, GLASS, -0.115, 0.215, 0));
      parts.push(box(0.1, 0.035, 0.16, [0.3, 0.28, 0.26], 0.15, 0.14, 0));            // panneau de cale
      parts.push(rod([-0.28, 0.12, -0.15], [-0.28, 0.38, -0.12], 0.007, [0.3, 0.3, 0.3]));   // portique arrière
      parts.push(rod([-0.28, 0.12, 0.15], [-0.28, 0.38, 0.12], 0.007, [0.3, 0.3, 0.3]));
      parts.push(rod([-0.28, 0.38, -0.12], [-0.28, 0.38, 0.12], 0.007, [0.3, 0.3, 0.3]));
      parts.push(rod([0.22, 0.6, 0], [0.49, 0.15, 0], 0.002, RIG));
      parts.push(rod([-0.2, 0.27, 0], [-0.2, 0.36, 0], 0.004, METAL));                 // antenne
    }
    parts.push(rod([0.22, 0.12, 0], [0.22, 0.62, 0], 0.008, TEAK, far ? 3 : 4));      // mât court
    parts.push(rod([0.22, 0.3, 0], [0.02, 0.22, 0], 0.005, TEAK, 3));                 // bôme / mât de charge
  } else {   // vedette / cabin-cruiser blanche à boiseries
    const secs = [[-0.5, 0.15], [-0.3, 0.175], [0, 0.18], [0.2, 0.16], [0.36, 0.11], [0.5, 0.01]];
    const lv = [[0.1, 1, BW], [0.085, 0.99, TEAK], [0.07, 0.98, BW], [0.012, 0.88, BW], [-0.006, 0.84, SLATE], [-0.05, 0.45, DARK]];
    parts.push(hullParts(secs, far ? [lv[0], lv[3], lv[4], lv[5]] : lv, TEAK, 0.1));
    parts.push(box(0.3, 0.08, 0.26, BW, 0.04, 0.14, 0));                              // cabine
    parts.push(box(0.2, 0.05, 0.22, BW, -0.04, 0.205, 0));                            // fly / pare-brise
    if (!far) {
      parts.push(box(0.2, 0.03, 0.264, GLASS, 0.06, 0.145, 0));                       // hublots allongés
      parts.push(colored(new THREE.BoxGeometry(0.02, 0.05, 0.2).rotateZ(-0.6).translate(0.065, 0.2, 0), GLASS));   // pare-brise incliné
      parts.push(box(0.16, 0.012, 0.22, [0.3, 0.28, 0.27], -0.36, 0.105, 0));         // plage arrière
      parts.push(rod([0.38, 0.11, -0.09], [0.38, 0.11, 0.09], 0.004, METAL));          // balcon avant
      parts.push(rod([-0.04, 0.23, 0], [-0.04, 0.32, 0], 0.004, METAL));               // antenne radar
    }
  }
  return finish(parts);
}
function boatGeometry(sail) { return boatArchetype(sail ? 'sail' : 'vedette'); }
function hipRoofGeometry(r = 0.22) {   // toit en croupe : faîtage court le long de x
  const v = [-.5,0,-.5, .5,0,-.5, .5,0,.5, -.5,0,.5, -r,1,0, r,1,0];
  const tri = [0,4,5, 0,5,1, 3,2,5, 3,5,4, 0,3,4, 1,2,5, 0,1,2, 0,2,3];
  const pos = []; for (const i of tri) pos.push(v[i*3], v[i*3+1], v[i*3+2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
function pineGeometry() {   // pin maritime : tronc incliné + houppier en parasol (couleurs par sommet), hauteur 1
  const col = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => c), 3)); return g; };
  const tr = col(new THREE.CylinderGeometry(0.022, 0.04, 0.7, 6, 1).translate(0, 0.35, 0).rotateZ(0.06), [0.3, 0.22, 0.16]);
  const parts = [tr];
  for (const [x, y, z, r, c] of [[0, 0.76, 0, 0.26, [0.13, 0.21, 0.1]], [0.15, 0.72, 0.08, 0.17, [0.15, 0.24, 0.11]], [-0.13, 0.74, -0.1, 0.18, [0.12, 0.2, 0.09]], [0.03, 0.86, -0.05, 0.16, [0.16, 0.26, 0.12]]])
    parts.push(col(new THREE.IcosahedronGeometry(r, 1).scale(1.25, 0.5, 1.25).translate(x, y, z), c));
  const g = mergeSimple(parts); g.computeVertexNormals(); return g;
}
function mergeSimple(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), Cc = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); Cc.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  return g;
}

export function addCoastTown(scene, track, terrain, maxDist = 220) {
  const tTown = performance.now();
  const T = terrain, SEA = T.SEA, F = T.assets.features || { lines: [], spires: [], lighthouses: [] };
  const CM = T.meta.cls, CD = T.assets.cls.data;
  const res = { calls: 0 };
  // ---- index des quais IGN (points tous les 4 m)
  const QG = 40, qidx = new Map(), segs = [];
  for (const ln of F.lines) {
    const P = ln.pts.map(([lat, lon, z]) => { const [x, zz] = T.toXZ(lat, lon); return { x, z: zz, h: z }; });
    let lineLen = 0; for (let i = 0; i < P.length - 1; i++) lineLen += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z);
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.5) continue;
      segs.push({ a, b, L, n: ln.n, lineLen });
      if (ln.n !== 'Q') continue;
      for (let t = 0; t <= L; t += 4) { const x = a.x + (b.x - a.x) * t / L, z = a.z + (b.z - a.z) * t / L, k = `${Math.floor(x / QG)},${Math.floor(z / QG)}`; (qidx.get(k) || qidx.set(k, []).get(k)).push([x, z]); }
    }
  }
  const quayDist = (x, z, R = 3) => { let best = 1e9; const cx = Math.floor(x / QG), cz = Math.floor(z / QG);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const l = qidx.get(`${cx + i},${cz + j}`); if (l) for (const [px, pz] of l) best = Math.min(best, (px - x) ** 2 + (pz - z) ** 2); }
    return Math.sqrt(best); };

  // ---- bâtiments
  REG = [];
  const list = [];
  for (const [lat, lon, w, l, ang, h, d, u1, nat] of T.assets.buildings) {
    if (d > maxDist) continue;
    const [x, z] = T.toXZ(lat, lon);
    if (T.noBuild?.(x, z)) continue; // Pornichet house plot, Bonne Source seafront
    const port = inPort(lat, lon), kc = T.classAt(x, z);
    if (!port && (kc === 1 || kc === 2 || kc === 3 || kc === 10 || kc === 11)) continue; // seaside pass: high tide, dunes, heath
    const ca = Math.cos(ang), sa = Math.sin(ang); let clash = T.distTo(x, z) < 4;
    for (const [u, v] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      if (clash) break; clash = T.distTo(x + (u * w * ca - v * l * sa), z - (u * w * sa + v * l * ca)) < 3.6;
    }
    if (clash) continue;
    let y = Infinity;
    for (const [u, v] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) y = Math.min(y, T.heightAt(x + (u * w * ca - v * l * sa), z - (u * w * sa + v * l * ca)));
    if (!port && nat !== 'E' && (h > 12 || w * l > 450 || nat === 'I')) {
      // seaside pass: outside the two ports, blocks and halls become a row of seaside villas
      const long = w >= l, Lg = long ? w : l, n = Math.max(1, Math.min(3, Math.floor(Lg / 17))), ux = long ? ca : -sa, uz = long ? -sa : -ca;
      for (let k = 0; k < n; k++) { const off = (k - (n - 1) / 2) * (Lg / n), hh = 7 + hash(x + k, z) * 3;
        const vw = Math.min(long ? Lg / n - 3 : w, 15), vl = Math.min(long ? l : Lg / n - 3, 12);
        if (T.distTo(x + ux * off, z + uz * off) < 9 || T.noBuild?.(x + ux * off, z + uz * off)) continue;
        list.push({ x: x + ux * off, z: z + uz * off, y: y - 0.2, w: Math.max(8, vw), l: Math.max(7, vl), ang, h: hh, nat: '', zone: zoneOf(lon), lat, lon, seaside: true }); }
      continue;
    }
    list.push({ x, z, y: y - 0.2, w, l, ang, h, nat: nat || '', zone: zoneOf(lon), lat, lon, port });
  }
  // églises emblématiques : on retire les bâtiments génériques sous leur emprise (zéro doublon)
  const CHF = churchFrames(T); res.churchSuppressed = 0;
  for (let i = list.length - 1; i >= 0; i--) { const b = list[i]; if (churchClaim(CHF, b.x, b.z, Math.min(b.w, b.l) * 0.35) || hermitageClaim(T, b.x, b.z, 6) || sainteAnneClaim(T, b.x, b.z, 4)) { list.splice(i, 1); res.churchSuppressed++; } }
  // Thin generic/distant non-landmark houses outside the two ports (~45% fewer than baseline for Intel HD 5500 fluidity)
  // Keeps Le Pouliguen & Le Croisic ports intact, churches intact, Pornichet house + neighbor untouched, Bonne Source clear.
  let nThin = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i]; if (b.port || b.nat === 'E') continue;
    const hVal = hash(b.x * 0.071 + 3.3, b.z * 0.093 - 1.7);
    const roadD = T.distTo(b.x, b.z);
    // Baseline already removed hVal < 0.50; now remove up to 0.80 for distant background (>75m) and 0.68 for closer generic houses
    const cutoff = roadD > 70 ? 0.84 : 0.72;
    if (hVal < cutoff) { list.splice(i, 1); nThin++; }
  }
  const croisicCriee = takeCroisicCriee(list);   // remplacée par l'Ancienne Criée (croisic-port.js)
  console.log('Seaside houses thinned:', nThin, 'removed outside the ports (remaining:', list.length + ')');
  const walls = { white: [0xf6f4ee, 0xf2efe6, 0xfaf9f4, 0xe7eef2, 0xf3eee4, 0xe4edf2, 0xf7f1e4], cream: [0xece2cc, 0xe6d9bd, 0xefe4cf, 0xe9dccb, 0xe4c9a4, 0xe7d2c4, 0xf0d8b0, 0xd7c2a4, 0xe8cfc0], granite: [0xa59d90, 0x9b958b, 0xaaa294, 0x8f8a82, 0xb3aa9c], block: [0xf2eee4, 0xe9e4d8, 0xf5f2ea] };
  const slate = [0x3b414b, 0x444b55, 0x4e555f, 0x383d44, 0x6a4034, 0x7a4a38, 0x8a5340, 0x4a4038, 0x5c463c, 0x6e4638];
  for (const b of list) {
    seed = Math.floor(hash(b.x * 0.37, b.z * 0.21) * 2147483000) + 1;
    if (b.l > b.w) { [b.w, b.l] = [b.l, b.w]; b.ang += Math.PI / 2; }
    const r = rand(), nearQuay = b.zone === 'croisic' && quayDist(b.x, b.z) < 110;
    if (b.nat === 'E') b.st = ST.CHURCH;
    else if (b.nat === 'I' || (b.w * b.l > 450 && b.h < 11)) b.st = ST.HALL;
    else if (b.h > 12) b.st = ST.BLOCK;
    else if (b.zone === 'croisic') b.st = nearQuay ? pick([ST.WHITE, ST.CREAM, ST.GRANITE, ST.WHITE, ST.CREAM], r) : pick([ST.WHITE, ST.CREAM, ST.GRANITE, ST.WHITE, ST.CREAM, ST.GRANITE], r);
    else if (b.zone === 'baule') b.st = pick([ST.TIMBER, ST.TIMBER, ST.CREAM, ST.WHITE, ST.WHITE, ST.GRANITE, ST.CREAM], r);
    else b.st = pick([ST.WHITE, ST.CREAM, ST.GRANITE, ST.WHITE, ST.CREAM], r);
    const pal = b.st === ST.GRANITE || b.st === ST.CHURCH ? walls.granite : b.st === ST.CREAM || b.st === ST.TIMBER || b.st === ST.HALL ? walls.cream : b.st === ST.BLOCK ? walls.block : walls.white;
    b.col = new THREE.Color(pick(pal, rand()));
    b.shut = b.zone === 'baule' ? pick([2, 6, 3, 5, 2, 0, 4], rand()) : pick([0, 1, 2, 3, 4, 5, 6], rand());
    b.door = rand() < 0.7 ? 1 : 0;
    if (b.st === ST.BLOCK) { b.wall = b.h; b.roofH = 0; }
    else if (b.st === ST.HALL) { b.wall = Math.max(4.5, b.h * 0.75); b.roofH = Math.min(b.l * 0.28, 4); }
    else if (b.st === ST.CHURCH) { b.wall = Math.max(7, b.h * 0.6); b.roofH = Math.min(b.l * 0.55, 9); }
    else { b.wall = Math.max(2.8, Math.min(b.h - 1.6, b.h * 0.72)); b.roofH = Math.min(b.l * 0.55, Math.max(2.2, Math.min(6, b.h - b.wall + 1)), 6.5); if (nearQuay) b.wall = Math.max(b.wall, 6.5); }
    b.villa = (b.zone === 'baule' || b.seaside || (b.zone === 'pouliguen' && !b.port)) && b.st <= ST.TIMBER && b.w * b.l < 260 && b.h <= 13;
    if (b.villa && b.st !== ST.GRANITE) b.col = new THREE.Color(pick([0xf7f3ea, 0xf3e3c3, 0xf0dcd2, 0xe2ebef, 0xfaf8f2, 0xece7cf, 0xf5e9d6], rand())); // pastel seaside villas
    if (b.villa) { b.roofH = Math.min(Math.max(b.l, b.w) * 0.42, 5.5); b.wall = Math.max(b.wall, 5.6); }
    if (b.zone === 'croisic' && b.st !== ST.GRANITE && b.st !== ST.CHURCH && b.st !== ST.HALL && b.st !== ST.BLOCK && rand() < 0.42) {
      b.col = new THREE.Color(pick([0xf4ebe0, 0xe7eef3, 0xf3e2cf, 0xe9d2c4, 0xf6f0e6, 0xdde5ea, 0xf0e4d2, 0xe8d8c8], rand()));
    }
    b.roofCol = new THREE.Color(b.st === ST.HALL ? 0x5a5f66 : b.villa ? pick([0xa65a3e, 0x9a4f36, 0xb0654a, 0x444b55, 0x3b414b], rand()) : b.zone === 'baule' && rand() < 0.15 ? 0xa65a3e : pick(slate, rand()));
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const body = new THREE.BoxGeometry(1, 1, 1); body.translate(0, 0.5, 0);
  const wallMat = wallMaterial(), roofMat = roofMaterial();
  const styleOf = (b) => [b.st, b.shut ?? 0, 0, b.door ?? 0];
  res.calls += chunked(scene, body, wallMat, list, (im, i, b) => {
    q.setFromAxisAngle(up, b.ang); im.setMatrixAt(i, m.compose(V(b.x, b.y, b.z), q, V(b.w, b.wall + 0.2, b.l))); im.setColorAt(i, b.col);
  }, { styleOf });
  const roofs = list.filter((b) => b.roofH > 0 && !b.villa), roofGeo = makeRoofGeometry();
  res.calls += chunked(scene, roofGeo, roofMat, roofs, (im, i, b) => {
    q.setFromAxisAngle(up, b.ang); im.setMatrixAt(i, m.compose(V(b.x, b.y + b.wall + 0.2, b.z), q, V(b.w * 1.03, b.roofH, b.l * 1.1))); im.setColorAt(i, b.roofCol);
  });
  // villas balnéaires (La Baule / Pornichet) : toit en croupe débordant, bow-window, porche
  const villas = list.filter((b) => b.villa), hipGeo = hipRoofGeometry(0.22), pyrGeo = hipRoofGeometry(0.02);
  const vSq = villas.filter((b) => b.w < b.l * 1.3), vLong = villas.filter((b) => b.w >= b.l * 1.3);
  for (const [vl, g] of [[vLong, hipGeo], [vSq, pyrGeo]]) res.calls += chunked(scene, g, roofMat, vl, (im, i, b) => {
    q.setFromAxisAngle(up, b.ang); im.setMatrixAt(i, m.compose(V(b.x, b.y + b.wall + 0.2, b.z), q, V(b.w * 1.14, b.roofH, b.l * 1.18))); im.setColorAt(i, b.roofCol);
  });
  const bays = [], porch = [], posts = [];
  for (const b of villas) {
    seed = Math.floor(hash(b.x * 0.11, b.z * 0.19) * 2147483000) + 1;
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), loc = (lx, lz) => [b.x + lx * ca + lz * sa, b.z - lx * sa + lz * ca];
    const fs = hash(b.x * 0.05, b.z * 0.05) < 0.5 ? 1 : -1;            // façade
    const bw = Math.min(3.6, b.w * 0.34), bx = (rand() < 0.5 ? -1 : 1) * (b.w / 2 - bw / 2 - 0.6), bd = 1.1;
    const [x1, z1] = loc(bx, fs * (b.l / 2 + bd / 2 - 0.05));
    bays.push({ x: x1, z: z1, y: b.y, ang: b.ang, w: bw, d: bd, h: b.wall * 0.86, col: b.col, st: b.st, shut: b.shut, roof: b.roofCol });
    const pw = Math.min(3.2, b.w * 0.3), px = -Math.sign(bx || 1) * (b.w / 2 - pw / 2 - 0.5), pd = 1.8;
    const [x2, z2] = loc(px, fs * (b.l / 2 + pd / 2));
    porch.push({ x: x2, z: z2, y: b.y + 2.7, ang: b.ang, w: pw + 0.4, d: pd + 0.3, col: b.roofCol });
    for (const sx of [-1, 1]) { const [x3, z3] = loc(px + sx * pw / 2, fs * (b.l / 2 + pd - 0.1)); posts.push({ x: x3, z: z3, y: b.y, ang: b.ang }); }
  }
  res.calls += chunked(scene, body, wallMat, bays, (im, i, w) => { q.setFromAxisAngle(up, w.ang); im.setMatrixAt(i, m.compose(V(w.x, w.y, w.z), q, V(w.w, w.h, w.d))); im.setColorAt(i, w.col); }, { styleOf: (w) => [w.st, w.shut, 0, 0] });
  res.calls += chunked(scene, pyrGeo, roofMat, bays, (im, i, w) => { q.setFromAxisAngle(up, w.ang); im.setMatrixAt(i, m.compose(V(w.x, w.y + w.h, w.z), q, V(w.w * 1.1, 1.0, w.d * 1.25))); im.setColorAt(i, w.roof); }, { cast: false });
  res.villas = villas.length;
  // cheminées (pignons) et lucarnes (maisons à étage)
  const chim = [], dorm = [];
  for (const b of list) {
    if (!(b.st <= ST.TIMBER)) continue;
    seed = Math.floor(hash(b.z * 0.3, b.x * 0.7) * 2147483000) + 1;
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), top = b.y + b.wall + 0.2;
    const sides = b.w > 7 ? [-1, 1] : [rand() < 0.5 ? -1 : 1];
    for (const s of sides) { const lx = s * (b.w / 2 - 0.45); chim.push({ x: b.x + lx * ca, z: b.z - lx * sa, y: top, h: b.roofH + 0.9, ang: b.ang, col: b.st === ST.GRANITE ? b.col : new THREE.Color(rand() < 0.5 ? 0xece6da : 0xa59d90) }); }
    if (b.wall >= 5.5 && b.w >= 7 && rand() < 0.75) {
      const nd = b.w > 11 ? 2 : 1;
      for (let k = 0; k < nd; k++) { const lx = (nd === 1 ? 0 : (k - 0.5) * b.w * 0.45), lz = b.l * 0.26;
        dorm.push({ x: b.x + lx * ca + lz * sa, z: b.z - lx * sa + lz * ca, y: top + b.roofH * 0.12, ang: b.ang, s: Math.min(1.6, b.l * 0.16), col: b.st === ST.GRANITE ? new THREE.Color(0xf0ece4) : b.col, roof: b.roofCol }); }
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const plain = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  res.calls += chunked(scene, box, plain, porch, (im, i, p) => { q.setFromAxisAngle(up, p.ang); im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q, V(p.w, 0.22, p.d))); im.setColorAt(i, p.col); }, { cast: false });
  res.calls += chunked(scene, box, plain, posts, (im, i, p) => { q.setFromAxisAngle(up, p.ang); im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q, V(0.22, 2.75, 0.22))); im.setColorAt(i, new THREE.Color(0xf4f2ec)); }, { cast: false, far: false });
  res.calls += chunked(scene, box, plain, chim, (im, i, c) => { q.setFromAxisAngle(up, c.ang); im.setMatrixAt(i, m.compose(V(c.x, c.y, c.z), q, V(0.7, c.h, 1.1))); im.setColorAt(i, c.col); }, { cast: false, far: false });
  res.calls += chunked(scene, box, plain, dorm, (im, i, d) => { q.setFromAxisAngle(up, d.ang); im.setMatrixAt(i, m.compose(V(d.x, d.y, d.z), q, V(d.s, d.s * 1.05, d.s * 1.3))); im.setColorAt(i, d.col); }, { cast: false, far: false });
  res.calls += chunked(scene, roofGeo, roofMat, dorm, (im, i, d) => { q.setFromAxisAngle(up, d.ang + Math.PI / 2); im.setMatrixAt(i, m.compose(V(d.x, d.y + d.s * 1.05, d.z), q, V(d.s * 1.35, d.s * 0.7, d.s * 1.15))); im.setColorAt(i, d.roof); }, { cast: false, far: false });
  res.houses = list.length; res.chimneys = chim.length; res.dormers = dorm.length;
  res.styles = list.reduce((a, b) => { a[b.st] = (a[b.st] || 0) + 1; return a; }, {});

  // ---- clochers IGN (tour granit + flèche) et phare du Tréhic
  const tall = new THREE.Group(); tall.userData.cat = 'town'; scene.add(tall);
  const granite = new THREE.MeshStandardMaterial({ color: 0x9d968a, roughness: 0.9 });
  const spireMat = new THREE.MeshStandardMaterial({ color: 0x8c877e, roughness: 0.85 });
  res.spires = 0;
  for (const s of F.spires) {
    const [x, z] = T.toXZ(s.lat, s.lon); if (T.distNear(x, z, 1600) > 1500) continue;
    if (churchClaim(CHF, x, z, 25)) continue; // remplacé par coast-churches.js
    const g = T.heightAt(x, z), top = s.top && s.top > g + 12 ? s.top : g + 30, H = top - g;
    const tw = new THREE.Mesh(new THREE.BoxGeometry(5.5, H * 0.55, 5.5), granite); tw.position.set(x, g + H * 0.275 - 0.5, z);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 3.6, H * 0.47, 8), spireMat); sp.position.set(x, g + H * 0.55 + H * 0.235 - 0.6, z); sp.rotation.y = Math.PI / 8;
    const bel = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.2, 6.2), granite); bel.position.set(x, g + H * 0.55 - 0.4, z);
    for (const o of [tw, sp, bel]) { o.castShadow = true; o.receiveShadow = true; tall.add(o); }
    res.spires++;
  }
  for (const L of F.lighthouses || []) {
    const [x, z] = T.toXZ(L.lat, L.lon), g = Math.max(T.heightAt(x, z), SEA + 4.5);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, L.h, 16), granite); shaft.position.set(x, g + L.h / 2, z);
    const gal = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.4, 16), new THREE.MeshStandardMaterial({ color: 0x2f3a33 })); gal.position.set(x, g + L.h + 0.2, z);
    const lan = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.0, 12), new THREE.MeshStandardMaterial({ color: 0x2e7d46, roughness: 0.5 })); lan.position.set(x, g + L.h + 1.4, z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.1, 12), new THREE.MeshStandardMaterial({ color: 0x2e7d46 })); cap.position.set(x, g + L.h + 2.95, z);
    const dark = new THREE.MeshStandardMaterial({ color: 0x23282a }), white = new THREE.MeshStandardMaterial({ color: 0xe8e4da });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.4, 1.6, 16), granite); plinth.position.set(x, g + 0.8, z);
    const ring1 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.35, 16), white); ring1.position.set(x, g + L.h * 0.62, z);
    const corb = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.55, 0.7, 16), granite); corb.position.set(x, g + L.h - 0.35, z);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 0.9, 16, 1, true), dark); rail.position.set(x, g + L.h + 0.85, z);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 0.3), dark); door.position.set(x, g + 2.6, z + 2.0);
    const extra = [plinth, ring1, corb, rail, door];
    for (const fy of [0.35, 0.55, 0.78]) { const wdw = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.3), dark); const r0 = 2.1 - (2.1 - 1.5) * fy + 0.02; wdw.position.set(x + r0 * Math.sin(fy * 9), g + L.h * fy, z + r0 * Math.cos(fy * 9)); wdw.rotation.y = fy * 9; extra.push(wdw); }
    for (const o of [shaft, gal, lan, cap, ...extra]) { o.castShadow = true; tall.add(o); }
  }

  { // fusion clochers + phare : 1 appel de rendu
    const kids = [...tall.children]; kids.forEach((o) => o.updateMatrix());
    const geo = bakeMerged(kids, (o) => o.geometry, (o) => o.matrix, (o) => o.material.color);
    tall.clear(); const mm = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); mm.castShadow = true; mm.receiveShadow = true; tall.add(mm);
  }
  { const ch = addCoastChurches(scene, T); res.churches = ch.info; res.churchTris = ch.tris; }
  res.hermitage = addLaBauleHermitage(scene, T);
  res.sainteAnne = addChapelleSainteAnne(scene, T);
  // ---- quais / murs IGN (granit appareillé, pied mouillé) + jetée du Tréhic
  const quays = [], [trehX, trehZ] = T.toXZ(47.308203, -2.523574);
  for (const s of segs) {
    const mx = (s.a.x + s.b.x) / 2, mz = (s.a.z + s.b.z) / 2;
    const nearTrehic = Math.hypot(mx - trehX, mz - trehZ) < 900;
    if (T.distNear(mx, mz, 1400) > (nearTrehic ? 1300 : 1000)) continue;
    const tx = (s.b.x - s.a.x) / s.L, tz = (s.b.z - s.a.z) / s.L, nx = -tz, nz = tx;
    const hA = T.heightAt(mx + nx * 4, mz + nz * 4), hB = T.heightAt(mx - nx * 4, mz - nz * 4);
    const sea = (k) => k === 1 || k === 2 || k === 8 || k === 4;
    const kA = T.classAt(mx + nx * 6, mz + nz * 6), kB = T.classAt(mx - nx * 6, mz - nz * 6);
    const dRoad = T.distTo(mx, mz);
    const inCroisicBox = mx > -6620 && mx < -6120 && mz > -2680 && mz < -2080;
    const jetty = dRoad > 38 && s.lineLen > 60 && (sea(kA) || (nearTrehic && kA === 3)) && (sea(kB) || (nearTrehic && kB === 3));   // jetée : uniquement au large (>38 m de la route)
    if (!jetty && !sea(kA) && !sea(kB) && s.n !== 'Q') continue;   // mur à l'intérieur des terres : ignoré
    if (inCroisicBox && dRoad < 22) continue;   // quai côté cycliste géré proprement par croisic-port.js (sans blocs parasites)
    if (s.n !== 'Q') { const [la, lo] = T.toLL(mx, mz); if (!inPort(la, lo)) continue; }  // seaside pass: no seafront walls outside the ports (sand runs up to the dunes)
    const ign = s.a.h > 0 ? (s.a.h + s.b.h) / 2 : -1;
    let top = jetty ? Math.max(ign, SEA + 4) : Math.max(hA, hB) + 0.05;
    if (ign > 0 && !jetty) top = Math.min(Math.max(top, ign), Math.max(hA, hB) + 0.9);
    if (inCroisicBox && !jetty) top = Math.min(Math.max(top, SEA + 1.8), SEA + 2.25);
    // jamais sur la chaussée
    if (dRoad < (jetty ? 5 : 2.2) || T.distTo(s.a.x, s.a.z) < 2 || T.distTo(s.b.x, s.b.z) < 2) continue;
    const off = jetty ? 0 : (sea(kA) ? 0.6 : -0.6);
    quays.push({ x: mx + nx * off, z: mz + nz * off, ang: Math.atan2(-tz, tx), L: s.L + 0.4, y0: SEA - 2.5, top, th: jetty ? 7 : 1.4, jetty });
  }
  { // Le Pouliguen & co : lignes IGN parallèles (quai + mur + parapet) -> une seule maçonnerie
    quays.sort((A, B) => B.top - A.top || B.L - A.L);
    const kept = [], qg = new Map(), G2 = 30;
    for (const w of quays) {
      const tx = Math.cos(w.ang), tz = -Math.sin(w.ang); let dup = false;
      const cx = Math.floor(w.x / G2), cz = Math.floor(w.z / G2);
      for (let i = -1; i <= 1 && !dup; i++) for (let j = -1; j <= 1 && !dup; j++) for (const o of qg.get(`${cx + i},${cz + j}`) || []) {
        const ox = Math.cos(o.ang), oz = -Math.sin(o.ang); if (Math.abs(tx * ox + tz * oz) < 0.94) continue;   // pas parallèles (> ~20°)
        const dx = w.x - o.x, dz = w.z - o.z, along = Math.abs(dx * ox + dz * oz), perp = Math.abs(-dx * oz + dz * ox);
        if (perp < (o.jetty || w.jetty ? 7 : 6.5) && along < (o.L + w.L) / 2 - 0.5) { dup = true; break; }
      }
      if (dup) continue;
      kept.push(w); const k = `${cx},${cz}`; (qg.get(k) || qg.set(k, []).get(k)).push(w);
    }
    res.quaysDeduped = quays.length - kept.length; quays.length = 0; quays.push(...kept);
  }
  const masonry = () => [ST.MASONRY, 0, 1, 0];
  const qcol = new THREE.Color(0xa49b8c);
  res.calls += chunked(scene, body, wallMat, quays, (im, i, w) => { q.setFromAxisAngle(up, w.ang); im.setMatrixAt(i, m.compose(V(w.x, w.y0, w.z), q, V(w.L, w.top - w.y0, w.th))); im.setColorAt(i, qcol); }, { styleOf: masonry, cast: false });
  res.quays = quays.length;
  const parapet = [], bollard = [];
  for (const w of quays) { if (!w.jetty) continue;
    const tx = Math.cos(w.ang), tz = -Math.sin(w.ang), nx = -tz, nz = tx;
    parapet.push({ x: w.x + nx * (w.th / 2 - 0.45), z: w.z + nz * (w.th / 2 - 0.45), y0: w.top, top: w.top + 1.3, L: w.L, ang: w.ang, th: 0.9 });
    for (let t = -w.L / 2 + 2; t < w.L / 2; t += 9) bollard.push({ x: w.x + tx * t - nx * (w.th / 2 - 0.6), z: w.z + tz * t - nz * (w.th / 2 - 0.6), y: w.top });
  }
  res.calls += chunked(scene, body, wallMat, parapet, (im, i, w) => { q.setFromAxisAngle(up, w.ang); im.setMatrixAt(i, m.compose(V(w.x, w.y0, w.z), q, V(w.L, w.top - w.y0, w.th))); im.setColorAt(i, qcol); }, { styleOf: () => [ST.MASONRY, 0, 0, 0], cast: true });
  const bolGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.6, 8); bolGeo.translate(0, 0.3, 0);
  res.calls += chunked(scene, bolGeo, new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6 }), bollard, (im, i, b) => { im.setMatrixAt(i, m.compose(V(b.x, b.y, b.z), q.identity(), V(1, 1, 1))); }, { cast: false, far: false });
  res.jettyParapets = parapet.length;

  // ---- digue-promenade La Baule / Pornichet : bord terre / sable en ville
  const sw = [], swCell = new Set(), huts = [], hutCell = new Set();
  const tSeawall = performance.now();
  for (let j = 2; j < CM.ny - 2; j++) for (let i = 2; i < CM.nx - 2; i++) {
    const k = CD[j * CM.nx + i]; if (k !== 0 && k !== 7 && k !== 10) continue;
    const lon = CM.lonW + i * CM.step; if (lon < -2.455) continue;
    if (CD[(j + 1) * CM.nx + i] !== 2 && CD[(j - 1) * CM.nx + i] !== 2 && CD[j * CM.nx + i + 1] !== 2 && CD[j * CM.nx + i - 1] !== 2) continue;
    const lat = CM.latN - j * CM.step, [x, z] = T.toXZ(lat, lon);
    const ck = `${Math.floor(x / 7)},${Math.floor(z / 7)}`; if (swCell.has(ck)) continue;
    if (T.distNear(x, z, 320) > 300) continue;
    let vx = 0, vz = 0;
    for (let a = 0; a < 12; a++) { const c = Math.cos(a * 0.5236), s2 = Math.sin(a * 0.5236), kk = T.classAt(x + c * 10, z + s2 * 10); if (kk === 2 || kk === 1) { vx += c; vz += s2; } else { vx -= c; vz -= s2; } }
    const L = Math.hypot(vx, vz); if (L < 1) continue; vx /= L; vz /= L;   // vers la plage
    const top = T.heightAt(x - vx * 4, z - vz * 4), bot = T.heightAt(x + vx * 5, z + vz * 5);
    const portWall = inPort(lat, lon);   // seaside pass: the seawall only stays in the ports, elsewhere sand runs up to the dunes
    if ((portWall && top - bot < 0.5) || T.distTo(x, z) < 3) continue;
    swCell.add(ck);
    const tidy = inSeafrontStrip(T, x, z); // Bonne Source: seawall replaced by the tidy promenade + low wall (coast-seaview)
    if (!tidy && portWall) sw.push({ x: x + vx * 1.5, z: z + vz * 1.5, ang: Math.atan2(vx, vz), L: 8, y0: bot - 0.6, top: top + 0.35, th: 1.0 });
    // cabines de plage : rangées au pied de la digue, tous les ~180 m
    const hk = `${Math.floor(x / 180)},${Math.floor(z / 180)}`;
    if (!hutCell.has(hk) && hash(x * 0.01, z * 0.01) < 0.55) {
      hutCell.add(hk);
      const n = 5 + Math.floor(hash(x, z) * 6), ex = -vz, ez = vx, sc = pick([0x2f6fb0, 0x2f6fb0, 0xc23b32, 0x3f8f5a, 0xe0b52a], hash(z, x));
      for (let h = 0; h < n; h++) {
        const px = x + vx * 9 + ex * (h - n / 2) * 2.6, pz = z + vz * 9 + ez * (h - n / 2) * 2.6;
        if (T.classAt(px, pz) !== 2 || T.distTo(px, pz) < 6) continue;
        huts.push({ x: px, z: pz, y: T.heightAt(px, pz) - 0.1, ang: Math.atan2(vx, vz), col: new THREE.Color(sc) });
      }
    }
  }
  const swcol = new THREE.Color(0xc9c3b6);
  res.calls += chunked(scene, body, wallMat, sw, (im, i, w) => { q.setFromAxisAngle(up, w.ang); im.setMatrixAt(i, m.compose(V(w.x, w.y0, w.z), q, V(w.L, w.top - w.y0, w.th))); im.setColorAt(i, swcol); }, { styleOf: () => [ST.MASONRY, 0, 0, 0], cast: false });
  res.calls += chunked(scene, body, wallMat, huts, (im, i, h) => { q.setFromAxisAngle(up, h.ang); im.setMatrixAt(i, m.compose(V(h.x, h.y, h.z), q, V(2.0, 2.1, 1.8))); im.setColorAt(i, h.col); }, { styleOf: () => [ST.HUT, 0, 0, 0] });
  const hutRoof = new THREE.ConeGeometry(0.75, 1, 4); hutRoof.rotateY(Math.PI / 4); hutRoof.translate(0, 0.5, 0);
  res.calls += chunked(scene, hutRoof, plain, huts, (im, i, h) => { q.setFromAxisAngle(up, h.ang); im.setMatrixAt(i, m.compose(V(h.x, h.y + 2.1, h.z), q, V(2.0, 0.8, 1.8))); im.setColorAt(i, new THREE.Color(0xf4f2ec)); }, { cast: false });
  console.log('PHASE town-seawall', (performance.now() - tSeawall).toFixed(0) + 'ms', 'walls', sw.length, 'huts', huts.length);
  res.seawall = sw.length; res.huts = huts.length;

  // ---- bateaux : bassins abrités près des quais IGN (port du Croisic, port de Pornichet)
  const boats = [], bCell = new Set();
  const qNear = new Set(); for (const k of qidx.keys()) { const [a, b] = k.split(',').map(Number); for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) qNear.add(`${a + u},${b + v}`); }
  for (let j = 2; j < CM.ny - 2; j += 2) for (let i = 2; i < CM.nx - 2; i += 2) {
    if (CD[j * CM.nx + i] !== 1) continue;
    const lat = CM.latN - j * CM.step, lon = CM.lonW + i * CM.step, [x, z] = T.toXZ(lat, lon);
    if (!qNear.has(`${Math.floor(x / QG)},${Math.floor(z / QG)}`)) continue;
    const qd = quayDist(x, z, 4); if (qd > 150 || qd < 5) continue;
    const ck = `${Math.floor(x / 9)},${Math.floor(z / 7)}`; if (bCell.has(ck)) continue; bCell.add(ck);
    seed = Math.floor(hash(x * 0.13, z * 0.17) * 2147483000) + 1;
    if (rand() > (qd < 60 ? 0.6 : 0.22)) continue;
    let near = 0; for (let a = 0; a < 8; a++) { const kk = T.classAt(x + Math.cos(a * 0.785) * 60, z + Math.sin(a * 0.785) * 60); if (kk !== 1) near++; }
    if (near < 2) continue;                                 // pas en pleine mer
    const zone = x > 3000 ? 'pornichet' : x > -2500 ? 'pouliguen' : 'croisic', rk = rand();
    const kind = zone === 'croisic' ? (rk < 0.5 ? 'sail' : rk < 0.7 ? 'fishA' : rk < 0.88 ? 'fishB' : 'vedette') : (rk < 0.58 ? 'sail' : 'vedette');
    const sail = kind === 'sail', Lb = sail ? 7.5 + rand() * 4.5 : kind === 'vedette' ? 6 + rand() * 4 : 9 + rand() * 4;
    const bx = Math.cos(0), okW = [[0, 0], [Lb / 2, 0], [-Lb / 2, 0], [0, Lb / 2], [0, -Lb / 2]].every(([u, v]) => T.heightAt(x + u, z + v) < SEA - 0.6);
    if (!okW) continue;                                     // coque jamais posée sur l'estran / la berge
    // mouillage : les bateaux évitent tous à peu près dans le même lit de vent / courant (+/- 35°), léger roulis
    boats.push({ x: x + (rand() - 0.5) * 3, z: z + (rand() - 0.5) * 3, ang: 2.3 + (rand() - 0.5) * 1.2, roll: (rand() - 0.5) * 0.05, pitch: (rand() - 0.5) * 0.02, L: Lb, sail, kind, zone, col: new THREE.Color(0xffffff) });
  }
  // ---- marais salants de Batz / Guérande : œillets (bassins d'eau salée), talus d'argile, mulons de sel
  const pans = [], mulons = [], panSet = new Set(), PW = 9, PL = 15, PA = 0.42;   // trame orientée comme les salines
  const ca0 = Math.cos(PA), sa0 = Math.sin(PA);
  const tSalt = performance.now();
  const nearSalt = nearTrackCells(track, 700);
  for (let j = 1; j < CM.ny - 1; j++) for (let i = 1; i < CM.nx - 1; i++) {
    if (CD[j * CM.nx + i] !== 4) continue;
    const [x, z] = T.toXZ(CM.latN - j * CM.step, CM.lonW + i * CM.step);
    if (!nearSalt.has(x, z)) continue;
    const u = Math.floor((x * ca0 + z * sa0) / (PW + 1.4)), v = Math.floor((-x * sa0 + z * ca0) / (PL + 1.6)), k = `${u},${v}`;
    if (panSet.has(k)) continue;
    if (T.distNear(x, z, 700) > 650) continue;
    panSet.add(k);
    const cu = (u + 0.5) * (PW + 1.4), cv = (v + 0.5) * (PL + 1.6), px = cu * ca0 - cv * sa0, pz = cu * sa0 + cv * ca0;
    const ok = [[0, 0], [PW / 2, PL / 2], [-PW / 2, PL / 2], [PW / 2, -PL / 2], [-PW / 2, -PL / 2]].every(([a, b]) => { const qx = px + a * ca0 - b * sa0, qz = pz + a * sa0 + b * ca0; return T.classAt(qx, qz) === 4 && T.distTo(qx, qz) > 7; });
    if (!ok) continue;
    let h = Infinity; for (const [a, b] of [[0, 0], [PW / 2, PL / 2], [-PW / 2, -PL / 2], [PW / 2, -PL / 2], [-PW / 2, PL / 2]]) h = Math.min(h, T.heightAt(px + a * ca0 - b * sa0, pz + a * sa0 + b * ca0));
    const r = hash(u * 0.7, v * 1.3);
    pans.push({ x: px, z: pz, y: h + 0.05, col: new THREE.Color(r < 0.5 ? 0x8fa9b0 : r < 0.75 ? 0xa3b6b3 : r < 0.9 ? 0xb9b7ad : 0xb4a9a6) });
    if (hash(u * 1.9, v * 0.3) < 0.07) mulons.push({ x: px + (PW / 2 + 0.7) * ca0, z: pz + (PW / 2 + 0.7) * sa0, y: h, s: 0.9 + hash(v, u) * 0.6 });
  }
  const panGeo = new THREE.PlaneGeometry(1, 1); panGeo.rotateX(-Math.PI / 2);
  const panMat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.1 });
  res.calls += chunked(scene, panGeo, panMat, pans, (im, i, p) => { q.setFromAxisAngle(up, -PA); im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q, V(PW, 1, PL))); im.setColorAt(i, p.col); }, { cast: false });
  const mulGeo = new THREE.ConeGeometry(1.1, 1.0, 9); mulGeo.translate(0, 0.5, 0);
  res.calls += chunked(scene, mulGeo, plain, mulons, (im, i, p) => { im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q.identity(), V(p.s, p.s * 0.9, p.s))); im.setColorAt(i, new THREE.Color(0xf3f1ea)); }, { cast: true });
  console.log('PHASE town-salt', (performance.now() - tSalt).toFixed(0) + 'ms', 'pans', pans.length, 'mulons', mulons.length);
  res.saltPans = pans.length; res.mulons = mulons.length;

  // ---- Mont-Esprit (Le Croisic) : butte boisée de pins + table d'orientation
  const pines = [];
  { const [mx, mz] = T.toXZ(47.2909, -2.5073), top = T.heightAt(mx, mz);
    for (let k = 0; k < 140; k++) { const a = hash(k, 3.1) * 6.283, rr = 4 + Math.sqrt(hash(k, 7.7)) * 48, x = mx + Math.cos(a) * rr, z = mz + Math.sin(a) * rr;
      if (T.distTo(x, z) < 6 || T._onBuilding?.(x, z) || T.noBuild?.(x, z) || T.classAt(x, z) === 1 || list.some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.l) * 0.6 + 2)) continue;
      pines.push({ x, z, y: T.heightAt(x, z) - 0.2, h: 7 + hash(k, 1.3) * 5, ang: hash(k, 9) * 6.28 }); }
    res.monteEsprit = { pines: pines.length, top: +top.toFixed(1) };
    res.calls += chunked(scene, body, plain, [{ x: mx, z: mz, y: top }], (im, i, p) => { im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q.identity(), V(1.2, 1.1, 0.8))); im.setColorAt(i, new THREE.Color(0x9d968a)); }, { far: false });
  }
  const pineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  res.calls += chunked(scene, pineGeometry(), pineMat, pines, (im, i, p) => { q.setFromAxisAngle(up, p.ang); im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q, V(p.h, p.h, p.h))); }, { cast: true });

  addCroisicHarborBoats(boats, track, T);
  const boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  const eul = new THREE.Euler();
  for (const kind of ['sail', 'fishA', 'fishB', 'vedette']) {
    const geo = boatArchetype(kind), farGeo = boatArchetype(kind, true);
    res.calls += chunked(scene, geo, boatMat, boats.filter((b) => b.kind === kind), (im, i, b) => { q.setFromEuler(eul.set(b.pitch, b.ang, b.roll, 'YXZ')); im.setMatrixAt(i, m.compose(V(b.x, SEA + 0.02, b.z), q, V(b.L, b.L, b.L))); im.setColorAt(i, b.col); }, { cast: false, farGeo });
  }
  res.boatKinds = Object.fromEntries(['sail', 'fishA', 'fishB', 'vedette'].map((k) => [k, boats.filter((b) => b.kind === k).length]));
  res.boats = boats.length;
  const croisicPort = addCroisicPort(scene, track, T, { list, boats, criee: croisicCriee, quays });
  res.debug = { huts, boats, list, pans, quays, villas, bays };
  res.debug.croisicPort = croisicPort;

  const ring = buildRing(scene); res.calls = ring.calls; res.farChunks = ring.farChunks; res.update = ring.update;
  if (croisicCriee) list.push(croisicCriee);   // garde son emprise pour la végétation (déjà rendue par croisic-port.js)
  T.houses = list;
  const occ = new Set(), G = 6;
  for (const b of list) { const r = Math.ceil(Math.max(b.w, b.l) / 2 / G) + 1; const cx = Math.floor(b.x / G), cz = Math.floor(b.z / G); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) occ.add(`${cx + i},${cz + j}`); }
  const prevOn = T._onBuilding; // e.g. the Pornichet garden plot
  T._onBuilding = (x, z) => occ.has(`${Math.floor(x / G)},${Math.floor(z / G)}`) || !!prevOn?.(x, z);
  console.log('PHASE town-total', (performance.now() - tTown).toFixed(0) + 'ms');
  return res;
}
