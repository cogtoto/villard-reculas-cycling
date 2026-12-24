// Offshore landmarks off Pornichet / Bonne Source, at their true OpenStreetMap positions:
//  • Baguenaud (OSM way 4541548) — low golden sandbank, clean sand on the shore side, low dark rocks only on its two flanks, foam collar
//  • Île de la Pierre-Percée (OSM way 4541549, wikidata Q3593445) — smooth weathered granite monolith pierced by a clean arched hole
// Centres and bearings are the real OSM ones; each islet is enlarged ×VIS_SCALE around its centroid so it reads from the route (2.5–3 km).
// Cost: 2 draw calls (one smooth vertex-coloured mesh for both islets + one transparent foam mesh).
import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PN = new ImprovedNoise();
// v0.5.70: Baguenaud moved 550 m along bearing 298° (WNW, i.e. to the RIGHT as seen from the Bonne Source road, perpendicular to the
// line of sight) so a wide stretch of open sea separates it from La Pierre Percée on the horizon. Shape, scale and colours unchanged.
export const BAG_SHIFT_M = 550, BAG_SHIFT_BRG = 298;
const BAG_DLAT = BAG_SHIFT_M * Math.cos(BAG_SHIFT_BRG * Math.PI / 180) / 111195;
const BAG_DLON = BAG_SHIFT_M * Math.sin(BAG_SHIFT_BRG * Math.PI / 180) / (111195 * Math.cos(47.2327 * Math.PI / 180));
const BAGUENAUD = [[-2.3505478,47.2333293],[-2.3504424,47.2331011],[-2.3501629,47.2328296],[-2.3497157,47.2324984],[-2.3496795,47.2322386],[-2.3495069,47.2320172],[-2.3490974,47.2318634],[-2.34879,47.231992],[-2.3487254,47.2322136],[-2.3488507,47.2324863],[-2.3488575,47.2330156],[-2.3491983,47.2333255],[-2.3497585,47.2335664],[-2.3502786,47.233617],[-2.3505199,47.2334291],[-2.3505478,47.2333293]].map(([lon, lat]) => [lon + BAG_DLON, lat + BAG_DLAT]);
const PIERRE_PERCEE = [[-2.3448569,47.223716],[-2.3447871,47.2236031],[-2.3446021,47.2235995],[-2.3445135,47.2235594],[-2.3446101,47.2234956],[-2.3446906,47.2234246],[-2.3447026,47.2233663],[-2.3446061,47.2233417],[-2.3445028,47.2233517],[-2.3442426,47.22342],[-2.3441783,47.2234865],[-2.3441085,47.2236058],[-2.3439945,47.223604],[-2.3438886,47.2236259],[-2.3437706,47.223675],[-2.3436351,47.2237251],[-2.3436472,47.2237998],[-2.3437786,47.2238936],[-2.3439328,47.2238845],[-2.3440106,47.2238171],[-2.3440938,47.2237233],[-2.3441474,47.2236778],[-2.3442292,47.2236468],[-2.3442654,47.2236477],[-2.3442855,47.223696],[-2.3441984,47.2237935],[-2.3442091,47.2238599],[-2.3442587,47.2238827],[-2.3443714,47.2238864],[-2.3444827,47.2238836],[-2.3445176,47.2238381],[-2.344535,47.2237935],[-2.3446007,47.2237953],[-2.344645,47.2238244],[-2.3446899,47.2238563],[-2.3447783,47.2238306],[-2.3448086,47.2237853],[-2.3448569,47.223716]];
export const LANDMARKS = {
  baguenaud: { lat: 47.232664 + BAG_DLAT, lon: -2.3493961 + BAG_DLON, osm: 'way/4541548 (shifted 550 m WNW for readability)' },
  pierrePercee: { lat: 47.2236159, lon: -2.3443661, osm: 'way/4541549' },
};
const FOG_K = 0.4;     // landmarks are fogged as if at 40 % of their distance
const VIS_SCALE = 2.6; // islets enlarged ×2.6 around their true OSM centroid
const SHORE_DEG = 38;
const BAG_STRETCH = 2.0; // Baguenaud lengthened ×2 along its flank axis (parallel to the shore)
const PP_STRETCH = 2.8;  // foam footprint stretched along the broadside to wrap the whole rocky chain  // bearing from the islets towards Pornichet / Bonne Source (the side riders see)

function lessFog(mat) {
  mat.onBeforeCompile = (sh) => { // per-vertex haze factor (attribute fogK): Pierre Percée 0.4, Baguenaud 0.08 so the sandbar stays crisp on the horizon
    sh.vertexShader = 'attribute float fogK;\nvarying float vFogK;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n  vFogK = fogK;');
    sh.fragmentShader = 'varying float vFogK;\n' + sh.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replaceAll('vFogDepth', '(vFogDepth * vFogK)')); };
  mat.customProgramCacheKey = () => 'lessfog' + FOG_K;
  return mat;
}

class Buf {
  constructor() { this.p = []; this.c = []; this.f = []; this.k = FOG_K; }
  tri(a, b, c, ca, cb = ca, cc = ca) { this.f.push(this.k, this.k, this.k); this.p.push(...a, ...b, ...c); this.c.push(...ca, ...cb, ...cc); }
  add(geo, m4, colFn) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m4); this.p.push(v.x, v.y, v.z); this.f.push(this.k); this.c.push(...colFn(v)); }
  }
  geometry(alpha = false, smooth = false) {
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, alpha ? 4 : 3)); g.setAttribute('fogK', new THREE.Float32BufferAttribute(this.f, 1));
    if (smooth) g = mergeVertices(g, 0.02);
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}

function localPoly(T, ll) {
  let pts = ll.slice(0, -1).map(([lon, lat]) => T.toXZ(lat, lon));
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return { cx, cz, pts: pts.map(([x, z]) => [x - cx, z - cz]) };
}
const grow = (pts, d, s = 1) => pts.map(([x, z]) => { const r = Math.hypot(x, z) || 1; return [x * s + (x / r) * d, z * s + (z / r) * d]; });

function mound(B, ox, oz, pts, rings, seed) {
  const R = rings.map(([s, d, y, col]) => ({ v: grow(pts, d, s).map(([x, z]) => [ox + x, y + PN.noise(x * 0.08 + seed, z * 0.08, seed) * (y > 0.5 ? y * 0.2 : 0.1), oz + z]), col }));
  const n = pts.length;
  for (let r = 0; r < R.length - 1; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = R[r].v[i], b = R[r].v[j], c = R[r + 1].v[j], d = R[r + 1].v[i];
    B.tri(a, c, b, R[r].col, R[r + 1].col, R[r].col); B.tri(a, d, c, R[r].col, R[r + 1].col, R[r + 1].col);
  }
  const top = R[R.length - 1], cy = Math.max(...top.v.map((p) => p[1])) + 0.3, ctr = [ox, cy, oz];
  for (let i = 0; i < n; i++) B.tri(ctr, top.v[(i + 1) % n], top.v[i], top.col);
}

function rockBlock(B, seed, pos, size, rotY, tone) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 1).deleteAttribute('normal').deleteAttribute('uv')), P = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); v.multiplyScalar(1 + PN.noise(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6) * 0.3); P.setXYZ(i, v.x, v.y, v.z); }
  const m4 = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(...size));
  B.add(g, m4, (w) => { const t = tone * (0.85 + PN.noise(w.x * 0.3 + seed, w.y * 0.4, w.z * 0.3) * 0.3); return [t * 1.05, t * 0.98, t * 0.9]; });
}

// granite colour: dark wet foot → warm grey-brown → pale lichen-grey crown
// darker weathered Breton granite: near-black wet foot → rich grey-brown → slightly paler crown
const granite = (y, w) => { const n = PN.noise(w.x * 0.15, w.y * 0.2, w.z * 0.15) * 0.06, wet = THREE.MathUtils.smoothstep(y, 0.2, 2.5), top = THREE.MathUtils.smoothstep(y, 8, 16);
  const t = 0.17 + wet * 0.14 + top * 0.05 + n; return [t * 1.12, t * 1.0, t * 0.86]; };

// smooth low rock blob (welded icosphere, gently displaced, sunk into the sea)
function blob(loc, seed, cx, cz, rx, h, rz, det = 2) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, det).deleteAttribute('normal').deleteAttribute('uv')), P = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = PN.noise(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7) * 0.16;
    P.setXYZ(i, cx + v.x * rx * (1 + n), Math.max(-2.5, v.y * (h + 2) * (1 + n) - 2), cz + v.z * rz * (1 + n)); }
  loc.add(g, new THREE.Matrix4(), (w) => granite(w.y, w));
}

// Pierre Percée after Vincent's photo (seen from Bonne Source): local +z = hole axis (faces the shore), x = broadside, y = up from sea.
// Chain ≈ 260 m wide × 16 m high before VIS_SCALE: left mini-islet | gap | low plateau pierced in the middle | long low reef → end hump
function pierrePercee(B, m4, SEA) {
  const v = new THREE.Vector3(), loc = new Buf();
  // 1) central plateau (~100 m, 40 % of the chain): steep cliff shoulders, low almost flat domed top, organic arched hole above mid-height
  const s = new THREE.Shape();
  s.moveTo(-52, -2); s.bezierCurveTo(-49, 6, -46, 12, -38, 13.5); s.bezierCurveTo(-20, 15.5, 15, 16, 34, 14); s.bezierCurveTo(42, 13, 47, 7, 50, -2); s.lineTo(-52, -2);
  const hole = new THREE.Path(); // slightly irregular arch, ~7.5 m wide × 8.5 m tall, from y 4.6 to 13.1 (bridge ~2.5 m thick above)
  hole.moveTo(3.6, 4.8); hole.bezierCurveTo(4.3, 7.5, 4.4, 10.2, 3.2, 11.9); hole.bezierCurveTo(1.8, 13.4, -1.6, 13.3, -3.1, 11.6);
  hole.bezierCurveTo(-4.1, 9.8, -3.9, 7, -3.4, 4.6); hole.bezierCurveTo(-1.2, 4.1, 1.5, 4.2, 3.6, 4.8);
  s.holes.push(hole);
  { let g = new THREE.ExtrudeGeometry(s, { depth: 12, bevelEnabled: true, bevelThickness: 3, bevelSize: 1.6, bevelSegments: 3, curveSegments: 12 });
    g.translate(0, 0, -6); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 0.05);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = PN.noise(v.x * 0.1 + 9, v.y * 0.15, v.z * 0.1) * 1.1;
      const inHole = Math.abs(v.x) < 6.5 && v.y > 3 && v.y < 15 && Math.abs(v.z) < 9.5;
      P.setXYZ(i, v.x + (inHole ? 0 : n * 0.6), v.y + (inHole ? 0 : n * 0.5), v.z * (1 + 0.35 * Math.max(0, 1 - v.y / 15)) + (inHole ? 0 : n)); }
    loc.add(g, new THREE.Matrix4(), (w) => granite(w.y, w)); }
  blob(loc, 1, 0, 0, 56, 2.5, 16, 3);                    // low wet skirt under the plateau, sinks smoothly into the water
  // 2) left: short slope off the shoulder, narrow water gap, separate low islet tapering to the left
  blob(loc, 2, -58, 1, 10, 3.5, 9);
  blob(loc, 3, -88, 2, 16, 6, 10);                       // mini-islet hump
  blob(loc, 4, -104, 3, 14, 3, 8);                       // its tapering left end
  // 3) right: long low undulating reef ending in a small dark hump
  const reef = [[58, 4.5, 11], [72, 3.2, 10], [86, 3.8, 10], [100, 2.8, 9], [113, 3.0, 9]];
  reef.forEach(([x, h, rx], i) => blob(loc, 10 + i, x, (i % 2) * 2 - 1, rx, h, 8));
  blob(loc, 20, 128, 0, 9, 5.5, 8);                      // end hump at the far right tip
  for (let i = 0; i < loc.p.length; i += 3) { v.set(loc.p[i], loc.p[i + 1] + SEA, loc.p[i + 2]).applyMatrix4(m4); B.p.push(v.x, v.y, v.z); B.f.push(FOG_K); }
  B.c.push(...loc.c);
}

export function addOffshoreLandmarks(scene, track, T) {
  const SEA = T.SEA, B = new Buf(), F = new Buf();
  const shore = THREE.MathUtils.degToRad(SHORE_DEG), sx = Math.sin(shore), sz = -Math.cos(shore); // world x = east, z = south
  const foam = (ox, oz, pts, d0, d1, a0, col = [1, 1, 1], y0 = 0.12) => {
    const A = grow(pts, d0), Bz = grow(pts, d1), y = SEA + y0, n = pts.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = [ox + A[i][0], y, oz + A[i][1]], b = [ox + A[j][0], y, oz + A[j][1]], c = [ox + Bz[j][0], y, oz + Bz[j][1]], d = [ox + Bz[i][0], y, oz + Bz[i][1]];
      const ci = [...col, a0], co = [...col, 0]; F.tri(a, c, b, ci, co, ci); F.tri(a, d, c, ci, co, co); }
  };
  const scaleFrom = (buf, start, cx, cz) => { for (let i = start; i < buf.p.length; i += 3) { buf.p[i] = cx + (buf.p[i] - cx) * VIS_SCALE; buf.p[i + 1] = SEA + (buf.p[i + 1] - SEA) * VIS_SCALE; buf.p[i + 2] = cz + (buf.p[i + 2] - cz) * VIS_SCALE; } };
  // ---- Baguenaud: golden sand, gentle clean slope on the shore side; low dark rocks only on the two flanks
  const stretch = (o, k) => { const fx = -sz, fz = sx; o.pts = o.pts.map(([x, z]) => { const a = x * fx + z * fz; return [x + fx * a * (k - 1), z + fz * a * (k - 1)]; }); return o; };
  B.k = F.k = 0.08; // Baguenaud: almost no distance haze
  const bg = stretch(localPoly(T, BAGUENAUD), BAG_STRETCH);
  const WET = [0.80, 0.68, 0.46], SAND = [1.0, 0.86, 0.55], DRY = [1.0, 0.93, 0.68]; // bright sunlit gold
  mound(B, bg.cx, bg.cz, bg.pts, [[1.0, 8, SEA - 1.2, WET], [1.0, 0, SEA + 0.3, SAND], [0.8, 0, SEA + 2.6, SAND], [0.5, 0, SEA + 4.8, DRY]], 3.1); // crest ×1.7 (was 2.8 m)
  let k = 0;
  for (const side of [-1, 1]) { // flank directions: perpendicular to the shore bearing
    const fx = -sz * side, fz = sx * side;
    const far = bg.pts.reduce((m, p) => Math.max(m, p[0] * fx + p[1] * fz), 0);
    for (let r = 0; r < 4; r++, k++) {
      const along = far + 3 + r * 4.5, lat = (r - 1.5) * 9 + (k % 2) * 3; // spread along the shore-facing axis, beyond the flank tip
      const x = fx * along + sx * lat * 0.6 - sx * 6, z = fz * along + sz * lat * 0.6 - sz * 6;
      rockBlock(B, 11 + k, [bg.cx + x, SEA - 0.35, bg.cz + z], [4 + (k % 3) * 1.5, 0.9 + (k % 2) * 0.5, 3 + (k % 2)], k * 1.3, 0.3);
    }
  }
  foam(bg.cx, bg.cz, bg.pts, 10, 60, 0.55, [0.35, 0.9, 0.82], 0.08); // shallow turquoise halo
  foam(bg.cx, bg.cz, bg.pts, 2, 22, 0.9); // crisp white foam skirt
  scaleFrom(B, 0, bg.cx, bg.cz); scaleFrom(F, 0, bg.cx, bg.cz); const b0 = B.p.length, f0 = F.p.length; B.k = F.k = FOG_K;
  // ---- Pierre Percée: smooth monolith on the OSM centroid, hole axis aimed at the shore
  const pp = stretch(localPoly(T, PIERRE_PERCEE), PP_STRETCH);
  const m4 = new THREE.Matrix4().compose(new THREE.Vector3(pp.cx, 0, pp.cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(sx, sz), 0)), new THREE.Vector3(1, 1, 1));
  pierrePercee(B, m4, SEA);
  foam(pp.cx, pp.cz, pp.pts, 2, 20, 0.65);
  scaleFrom(B, b0, pp.cx, pp.cz); scaleFrom(F, f0, pp.cx, pp.cz);

  const solid = new THREE.Mesh(B.geometry(false, true), lessFog(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const foamMesh = new THREE.Mesh(F.geometry(true), lessFog(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  foamMesh.renderOrder = 2; solid.name = 'offshore-landmarks'; foamMesh.name = 'offshore-landmarks-foam';
  scene.add(solid, foamMesh);
  const info = { baguenaud: [bg.cx, bg.cz], pierrePercee: [pp.cx, pp.cz], scale: VIS_SCALE, tris: solid.geometry.index ? solid.geometry.index.count / 3 : 0, foamTris: F.p.length / 9 };
  console.log('Landmarks:', JSON.stringify(info));
  return info;
}
