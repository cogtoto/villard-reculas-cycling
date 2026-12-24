// v2 mockup — Côte Sauvage: roadside granite boulders (Ocean Lava Cliffside feel) and low dark
// offshore islets / reefs with a foam collar (Tidepool Beach feel). Instanced, chunked by 600 m cells,
// chunks hidden beyond ~1 km. Strict clearance from every part of the route (distTo ≥ CLEAR + radius).
import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { graniteMaterial } from './coast-rocks.js';
import { inPort } from './coast-seaside.js';

const PN = new ImprovedNoise();
const KM = [[13.0, 25.0]];          // Côte Sauvage → pointe du Croisic (outbound ride km)
const CLEAR = 6.8;                  // m from the route centerline to the nearest rock surface (road 2 m + shoulder 2.2 m + margin)
const CHUNK = 1000, VIS = 1000;

function rng(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// low-poly boulder: welded icosphere, squashed, fbm-bumped, flat underside sunk into the ground
function rockGeo(sd, flat, jag, det = 1) {
  let g = new THREE.IcosahedronGeometry(1, det); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = new THREE.Vector3(), col = new Float32Array(p.count * 3), o = sd * 7.3;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = PN.noise(v.x * 1.3 + o, v.y * 1.3, v.z * 1.3) * 0.35 + PN.noise(v.x * 3.1, v.y * 3.1 + o, v.z * 3.1) * jag;
    v.multiplyScalar(1 + n); v.y *= flat; if (v.y < -0.15) v.y = -0.15 - (v.y + 0.15) * 0.15;
    p.setXYZ(i, v.x, v.y, v.z);
    const t = 0.62 + PN.noise(v.x * 2 + o, v.y * 2, v.z * 2) * 0.25 + Math.max(0, v.y) * 0.12;
    col[i * 3] = t * 1.02; col[i * 3 + 1] = t * 0.97; col[i * 3 + 2] = t * 0.9;
  }
  g = g.toNonIndexed(); // flat-shaded facets
  const c2 = new Float32Array(g.attributes.position.count * 3), idx = mergeVertices; void idx;
  // recompute colours on the non-indexed copy from height (cheap)
  const P2 = g.attributes.position;
  for (let i = 0; i < P2.count; i++) { const y = P2.getY(i), t = 0.6 + y * 0.12 + PN.noise(P2.getX(i) * 2 + o, y * 2, P2.getZ(i) * 2) * 0.22; c2[i * 3] = t * 1.03; c2[i * 3 + 1] = t * 0.97; c2[i * 3 + 2] = t * 0.88; }
  g.setAttribute('color', new THREE.BufferAttribute(c2, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

function collarMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: 'varying vec2 vUv; varying float vSeed;\n#include <fog_pars_vertex>\nvoid main(){ vUv = uv; vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.0); vSeed = fract(instanceMatrix[3].x*0.13+instanceMatrix[3].z*0.71); vec3 transformed = position; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: 'uniform float uTime; varying vec2 vUv; varying float vSeed;\n#include <fog_pars_fragment>\nfloat h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nvoid main(){ vec2 q = vUv*2.0-1.0; float r = length(q); float a = atan(q.y,q.x);\n float wob = 0.08*sin(a*5.0+vSeed*20.0+uTime*1.3)+0.05*sin(a*11.0-uTime*2.1);\n float ring = smoothstep(0.42+wob,0.55+wob,r)*(1.0-smoothstep(0.62+wob,0.98,r));\n float lace = 0.55+0.45*h(floor(vec2(a*9.0, r*14.0 - uTime*1.2)));\n float al = ring*lace*0.85; if(al<0.02) discard;\n gl_FragColor = vec4(0.96,0.98,1.0,al);\n#include <fog_fragment>\n}',
  });
}

export function addReefsAndBoulders(scene, track, T) {
  const t0 = performance.now(), SEA = T.SEA, pts = track.pts, cum = track.cum, n = pts.length;
  const off = track.homeStart?.dJoin || 0, R = rng(777);
  const boulders = [[], [], []], islets = [[], []], collars = [];
  const coastal = (k) => k === 1 || k === 2 || k === 3 || k === 8 || k === 10 || k === 11;
  const sea = (k) => k === 1 || k === 8;
  const landOK = (k) => k === 0 || k === 3 || k === 10 || k === 11;
  const ground = (x, z, r) => { let m = T.heightAt(x, z); for (let a = 0; a < 8; a++) m = Math.min(m, T.heightAt(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)); return m; };   // v0.5.69 : 8 points sur tout le pourtour
  const clearOf = (x, z, rad) => T.distTo(x, z) >= CLEAR + rad && T.distNear(x, z, 80) >= CLEAR + rad;
  let lastB = -1e9, lastI = -1e9;
  for (let i = 1; i < n - 1; i++) {
    const p = pts[i], km = (cum[i] - off) / 1000; if (!KM.some(([a, b]) => km >= a && km <= b)) continue;
    const [lat, lon] = T.toLL(p.x, p.z); if (inPort(lat, lon, 0.0015)) continue;
    if (T.classAt(p.x, p.z) === 7) continue;
    const dx = pts[i + 1].x - pts[i - 1].x, dz = pts[i + 1].z - pts[i - 1].z, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
    // which side is the sea?
    let sg = 0, best = 0;
    for (const s of [1, -1]) { let c = 0; for (const t of [12, 20, 30, 45, 60]) if (coastal(T.classAt(p.x + nx * s * t, p.z + nz * s * t))) c++; if (c > best) { best = c; sg = s; } }
    if (best < 2) continue;
    // 1) roadside boulder clusters every ~9-16 m, both sides (more on the sea side)
    if (cum[i] - lastB > 9 + R() * 7) {
      lastB = cum[i];
      for (const s of [sg, sg, -sg]) {
        if (R() < (s === sg ? 0.25 : 0.65)) continue;
        const cnt = 1 + Math.floor(R() * 3), tb = 7.5 + R() * 9;
        for (let c = 0; c < cnt; c++) {
          const sc = 0.7 + R() * R() * 2.4, t = tb + c * (1.2 + R() * 1.4) + sc, a = (R() - 0.5) * 3;
          const x = p.x + nx * s * t + (dx / L) * a, z = p.z + nz * s * t + (dz / L) * a;
          const k = T.classAt(x, z); if (!landOK(k) || !clearOf(x, z, sc * 1.25)) continue;
          const y = ground(x, z, sc * 1.35); if (y < SEA + 0.3) continue;   // v0.5.69 : rayon réel du bloc (bruit inclus)
          boulders[Math.floor(R() * 3)].push({ x, y: y - sc * 0.36, z, s: sc, sy: sc * (0.75 + R() * 0.5), r: R() * 6.28, tone: 0.85 + R() * 0.3 });
        }
      }
    }
    // 2) offshore islets / reefs every ~20-45 m on the sea side, a few m to ~110 m out
    if (cum[i] - lastI > 12 + R() * 16) {
      lastI = cum[i];
      for (let t = 18; t < 220; t += 6) {
        const x = p.x + nx * sg * t, z = p.z + nz * sg * t;
        if (!sea(T.classAt(x, z))) continue;
        const sd = T.seaDistAt(x, z), want = 4 + R() * 110; if (sd < want) continue;
        const sc = 2.2 + R() * R() * 6.5, ox = x + nx * sg * sc, oz = z + nz * sg * sc;
        if (!sea(T.classAt(ox, oz)) || !clearOf(ox, oz, sc * 1.6)) break;
        const h = 0.7 + R() * 1.5;
        islets[R() < 0.5 ? 0 : 1].push({ x: ox, y: SEA - h * 0.3, z: oz, s: sc, sy: h * 2.2, r: R() * 6.28, tone: 0.55 + R() * 0.2 });
        collars.push({ x: ox, y: SEA + 0.06, z: oz, s: sc * 1.9, sy: 1, r: R() * 6.28 });
        if (R() < 0.55) { const s2 = sc * (0.3 + R() * 0.4), a = R() * 6.28, x2 = ox + Math.cos(a) * sc * 1.3, z2 = oz + Math.sin(a) * sc * 1.3; // satellite reef
          if (sea(T.classAt(x2, z2)) && clearOf(x2, z2, s2 * 1.6)) { islets[0].push({ x: x2, y: SEA - 0.2, z: z2, s: s2, sy: 1.3, r: a, tone: 0.5 }); collars.push({ x: x2, y: SEA + 0.05, z: z2, s: s2 * 2.1, sy: 1, r: a }); } }
        break;
      }
    }
  }
  const mat = graniteMaterial(SEA), cMat = collarMaterial();
  const geos = [rockGeo(1, 0.78, 0.12), rockGeo(2, 0.62, 0.2), rockGeo(3, 0.9, 0.08)];
  const igeos = [rockGeo(4, 0.42, 0.28, 2), rockGeo(5, 0.3, 0.16, 2)];
  const cGeo = new THREE.PlaneGeometry(2, 2); cGeo.rotateX(-Math.PI / 2);
  const chunks = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  let tris = 0;
  const build = (geo, material, list, cast, order) => {
    const cells = new Map();
    for (const it of list) { const k = Math.floor(it.x / CHUNK) + ',' + Math.floor(it.z / CHUNK); (cells.get(k) || cells.set(k, []).get(k)).push(it); }
    for (const items of cells.values()) {
      const im = new THREE.InstancedMesh(geo, material, items.length);
      let cx = 0, cz = 0;
      items.forEach((it, j) => { q.setFromEuler(e.set(0, it.r, 0)); m4.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.s, it.sy, it.s)); im.setMatrixAt(j, m4);
        if (it.tone != null) im.setColorAt(j, col.setRGB(it.tone, it.tone * 0.98, it.tone * 0.95)); cx += it.x; cz += it.z; });
      im.castShadow = false; im.receiveShadow = cast; im.renderOrder = order; im.computeBoundingSphere();
      im.userData.c = [cx / items.length, cz / items.length]; im.userData.cat = 'reefs';
      scene.add(im); chunks.push(im); tris += items.length * (geo.attributes.position.count / 3);
    }
  };
  boulders.forEach((l, k) => build(geos[k], mat, l, true, 0));
  islets.forEach((l, k) => build(igeos[k], mat, l, true, 0));
  build(cGeo, cMat, collars, false, 2);
  const update = (cam) => { for (const c of chunks) c.visible = Math.hypot(c.userData.c[0] - cam.position.x, c.userData.c[1] - cam.position.z) < VIS; cMat.uniforms.uTime.value = performance.now() / 1000; };
  const info = { boulders: boulders.reduce((a, l) => a + l.length, 0), islets: islets.reduce((a, l) => a + l.length, 0), collars: collars.length, chunks: chunks.length, trisAll: tris, ms: Math.round(performance.now() - t0) };
  console.log('Reefs:', JSON.stringify(info));
  return { update, ...info, items: [...boulders.flat(), ...islets.flat()] };
}
