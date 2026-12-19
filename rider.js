// Cycliste manga / cartoon (cel-shaded, contours fins) sur un vélo route carbone noir VAN RYSEL.
// Own code. Toon materials + vertex colours: the whole rider is ~19 draw calls (old model: ~40).
// Repère local : +Z = avant, +Y = haut, X = latéral (le côté transmission est à -X = droite du coureur). Unités : mètres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (y, z, x = 0) => new THREE.Vector3(x, y, z);
const UPV = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

// ---------- palette (sRGB hex) ----------
const K0 = {
  jersey: 0xf6f6f4, jerseyGrey: 0xd9dde5, jerseyFold: 0xe4e6ec, navy: 0x1d3a78,
  shorts: 0x191b21, shortsHem: 0x2e3038, skin: 0xe8b28c, skinShade: 0xd99c76, hair: 0x4a2f22,
  helmet: 0xf8f8f6, vent: 0x23272e, lens: 0x16212e, lensGlint: 0x5b7fa3,
  sock: 0xfafafa, shoe: 0xf4f4f2, shoeBlack: 0x1b1d22, glove: 0x1e2026,
  carbon: 0x16181d, carbonHi: 0x434a56, matte: 0x101216, saddle: 0x15171b,
  tire: 0x17181b, rim: 0x14161a, rimHi: 0x3c434d, spoke: 0xaeb4bc, steel: 0xaab0b8, steelDark: 0x6c727c, ring: 0x2a2d34,
};

// ---------- little geometry accumulator: everything ends up as vertex-coloured, non-indexed ----------
class Part {
  constructor() { this.vis = []; this.ol = []; }
  add(geo, color, m = null, outline = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    _c.set(color); for (let i = 0; i < n; i++) col.set([_c.r, _c.g, _c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.vis.push(g);
    if (outline) this.ol.push(g);
    return this;
  }
  addPaintedGeo(g, outline = false) { // geometry already carrying a colour attribute
    g.deleteAttribute('uv'); this.vis.push(g); if (outline) this.ol.push(g); return this;
  }
  visGeo() { return this.vis.length ? mergeGeometries(this.vis, false) : null; }
  olGeo() {
    if (!this.ol.length) return null;
    const gs = this.ol.map((g) => {
      const o = new THREE.BufferGeometry();
      o.setAttribute('position', g.attributes.position.clone());
      o.setAttribute('normal', g.attributes.normal.clone());
      return smoothDir(o);
    });
    return mergeGeometries(gs, false);
  }
}
// outline direction = normal averaged over coincident vertices (closed hull without cracks)
function smoothDir(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count, acc = new Map(), dir = new Float32Array(n * 3);
  const key = (i) => `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
  for (let i = 0; i < n; i++) { const k = key(i), a = acc.get(k) || [0, 0, 0]; a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); acc.set(k, a); }
  for (let i = 0; i < n; i++) { const a = acc.get(key(i)), L = Math.hypot(a[0], a[1], a[2]) || 1; dir.set([a[0] / L, a[1] / L, a[2] / L], i * 3); }
  geo.setAttribute('outlineDir', new THREE.BufferAttribute(dir, 3));
  return geo;
}

const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
// ellipsoid at c with radii r (+ optional Euler rotation)
const ELL = new THREE.SphereGeometry(1, 10, 6);
function ell(part, c, r, color, outline = false, rot = null, geo = ELL) {
  _q.identity(); if (rot) _q.setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  _m.compose(c, _q, _s.set(r[0], r[1], r[2]));
  return part.add(geo, color, _m.clone(), outline);
}
// tapered round limb between a and b (r0 at a, r1 at b), optional elliptical squash sx/sz
function limb(part, a, b, r0, r1, color, outline = false, seg = 8, sx = 1, sz = 1, caps = true) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  _q.setFromUnitVectors(UPV, d.clone().normalize());
  _m.compose(a.clone().add(b).multiplyScalar(0.5), _q, _s.set(sx, 1, sz));
  return part.add(new THREE.CylinderGeometry(r1, r0, L, seg, 1, !caps), color, _m.clone(), outline);
}
// frame tube: elliptical section (sx across, sz along the in-plane perpendicular)
const tube = (part, a, b, sx, sz, color = K0.carbon, seg = 8) => limb(part, a, b, 1, 1, color, false, seg, sx / 2, sz / 2);
function box(part, c, s, color, outline = false, rot = null) { return ell(part, c, s, color, outline, rot, BOXG); }
const BOXG = new THREE.BoxGeometry(2, 2, 2); // half-extent 1 → pass half sizes

// ---------- textures ----------
function logoTexture() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 1024, 128);
  g.font = 'italic 900 92px "Arial Black", Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = '6px';
  g.fillStyle = '#f7f7f5'; g.fillText('VAN RYSEL', 512, 68);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
let _grad = null;
function gradient() {
  if (_grad) return _grad;
  _grad = new THREE.DataTexture(new Uint8Array([120, 195, 255]), 3, 1, THREE.RedFormat);
  _grad.minFilter = _grad.magFilter = THREE.NearestFilter; _grad.generateMipmaps = false; _grad.needsUpdate = true;
  return _grad;
}
let _olMat = null;
function outlineMat() {
  if (_olMat) return _olMat;
  const m = new THREE.MeshBasicMaterial({ color: 0x1f262d, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec3 outlineDir;\n' + sh.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
vec3 oDir = normalize( mat3( modelViewMatrix ) * outlineDir );
mvPosition.xyz += oDir * ( 0.0008 * -mvPosition.z + 0.0032 );
gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'riderOutline';
  _olMat = m; return m;
}

// ---------- sharing between riders (the player and the group-ride bots, v0.5.58) ----------
// Geometries with identical content (bike, wheels, shoes, shorts... only jerseys / helmets differ) are stored once;
// the toon material is shared too (jerseys are vertex colours), as are the logo texture and material.
const _geoCache = new Map();
function shareGeo(g) {
  if (!g) return g;
  let h = 2166136261 >>> 0;
  for (const name of ['position', 'color', 'outlineDir']) {
    const a = g.attributes[name]; if (!a) continue;
    const arr = a.array, step = Math.max(1, Math.floor(arr.length / 4096));
    h = Math.imul(h ^ arr.length, 16777619) >>> 0;
    for (let i = 0; i < arr.length; i += step) h = Math.imul(h ^ Math.round(arr[i] * 4096), 16777619) >>> 0;
  }
  const key = h + ':' + g.attributes.position.count;
  const hit = _geoCache.get(key);
  if (hit) { g.dispose(); return hit; }
  _geoCache.set(key, g);
  return g;
}
let _toon = null, _logoMat = null;
const toonMaterial = () => _toon || (_toon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient() }));
const logoMaterial = () => _logoMat || (_logoMat = new THREE.MeshBasicMaterial({ map: logoTexture(), transparent: true, depthWrite: false, toneMapped: false }));

// ---------- the model ----------
// opts.colors overrides palette entries (bots of the group ride, v0.5.58: other jerseys / helmets)
export function createRider(opts = {}) {
  const K = { ...K0, ...(opts.colors || {}) };
  const group = new THREE.Group(); group.name = 'rider';
  const toon = toonMaterial();
  const olm = outlineMat();
  const meshOf = (part, { cast = true, outline = true } = {}) => {
    const g = shareGeo(part.visGeo()); const m = new THREE.Mesh(g, toon); m.castShadow = cast;
    if (outline) { const og = shareGeo(part.olGeo()); if (og) { const o = new THREE.Mesh(og, olm); o.userData.isOutline = true; o.castShadow = false; m.add(o); } }
    return m;
  };

  // --- frame geometry (taille M) ---
  const R = V(0.34, -0.5), F = V(0.34, 0.5), BB = V(0.27, -0.08);
  const ST = V(0.80, -0.24), HT = V(0.80, 0.40), HB = V(0.64, 0.45), SS = V(0.74, -0.215);

  // ===== static bike (frame, cockpit, saddle, chain, derailleur, logo) =====
  const bike = new Part();
  tube(bike, BB, HB, 0.048, 0.092);                     // aero down tube (carries the logo)
  tube(bike, ST, HT, 0.036, 0.062);                     // top tube
  tube(bike, BB, ST, 0.04, 0.072);                      // seat tube
  tube(bike, HB, HT.clone().add(V(0.02, 0.0)), 0.05, 0.08); // head tube
  for (const x of [-0.055, 0.055]) {
    tube(bike, V(BB.y, BB.z, x * 0.6), V(R.y, R.z, x), 0.024, 0.04, K.carbon, 6);   // chain stays
    tube(bike, V(SS.y, SS.z, x * 0.4), V(R.y, R.z, x), 0.02, 0.034, K.carbon, 6);   // seat stays
    tube(bike, V(HB.y, HB.z, x * 0.7), V(F.y, F.z, x), 0.026, 0.056, K.carbon, 6);  // aero fork
  }
  tube(bike, ST, V(0.935, -0.29), 0.034, 0.056, K.carbon, 6);   // seat post
  ell(bike, V(0.955, -0.3), [0.062, 0.02, 0.14], K.saddle);     // saddle
  tube(bike, V(0.945, -0.17), V(0.95, -0.42), 0.012, 0.012, K.steelDark, 5);   // rails
  // cockpit: stem, flat top bar, hoods, drops
  tube(bike, HT.clone().add(V(0.02, 0)), V(0.85, 0.52), 0.04, 0.05);
  limb(bike, V(0.848, 0.54, -0.21), V(0.848, 0.54, 0.21), 0.013, 0.013, K.matte, false, 6);
  for (const x of [-0.205, 0.205]) {
    limb(bike, V(0.848, 0.54, x), V(0.885, 0.66, x), 0.017, 0.021, K.matte, false, 6);            // hood
    const curve = new THREE.CatmullRomCurve3([V(0.858, 0.57, x), V(0.835, 0.64, x), V(0.775, 0.665, x), V(0.715, 0.635, x), V(0.69, 0.56, x)].map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    bike.add(new THREE.TubeGeometry(curve, 10, 0.0125, 6, false), K.matte);                         // drop
  }
  // down tube highlight (cel sheen) and top-tube sheen
  for (const sx of [-1, 1]) tube(bike, BB.clone().lerp(HB, 0.06).add(V(0.0, -0.0, sx * 0.0)).add(V(0.026, -0.012)).setX(sx * 0.0), BB.clone().lerp(HB, 0.94).add(V(0.026, -0.012)).setX(sx * 0.0), 0.05, 0.016, K.carbonHi, 6);
  // chain: two strands from the chainring (drive side = -X) to the rear sprocket
  const cx0 = -0.075, cx1 = -0.042;
  limb(bike, V(BB.y + 0.1, BB.z, cx0), V(R.y + 0.05, R.z, cx1), 0.0065, 0.0065, K.steelDark, false, 4);
  limb(bike, V(BB.y - 0.1, BB.z, cx0), V(R.y - 0.05, R.z, cx1), 0.0065, 0.0065, K.steelDark, false, 4);
  // rear derailleur + pulleys, rear cassette
  box(bike, V(0.30, -0.53, -0.055), [0.012, 0.045, 0.014], K.matte);
  ell(bike, V(0.255, -0.525, -0.05), [0.011, 0.03, 0.03], K.steelDark, false, null, ELL);
  ell(bike, V(0.205, -0.5, -0.05), [0.011, 0.024, 0.024], K.steelDark);
  // brake calipers
  box(bike, V(R.y + 0.2, R.z - 0.02, 0), [0.014, 0.03, 0.03], K.matte);
  box(bike, V(F.y + 0.2, F.z + 0.015, 0), [0.014, 0.03, 0.03], K.matte);
  const bikeMesh = meshOf(bike, { outline: false }); group.add(bikeMesh);

  // logo VAN RYSEL on both sides of the down tube (own canvas texture, one merged draw call)
  {
    const logoMat = logoMaterial();
    const mid = BB.clone().lerp(HB, 0.5), geos = [];
    const dir = new THREE.Vector3().subVectors(HB, BB).normalize();
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.43, 0.054);
      const n = new THREE.Vector3(s, 0, 0);
      // text reads front-wards on the drive (-X) side, and stays upright on the other
      const xAxis = s === -1 ? dir.clone() : dir.clone().negate();
      const yAxis = new THREE.Vector3().crossVectors(n, xAxis).normalize();
      g.applyMatrix4(new THREE.Matrix4().makeBasis(xAxis, yAxis, n).setPosition(s * 0.0255, mid.y + 0.004, mid.z));
      geos.push(g);
    }
    const logo = new THREE.Mesh(shareGeo(mergeGeometries(geos, false)), logoMat); logo.renderOrder = 2; group.add(logo);
  }

  // ===== wheels (spin) =====
  const wheels = [];
  const makeWheel = (rear) => {
    const p = new Part();
    const spokeG = new THREE.BoxGeometry(0.005, 0.25, 0.004);
    // wheel local frame: axle = Z (rotated to X by the group), disc plane = XY
    const tire = new THREE.TorusGeometry(0.318, 0.0175, 5, 32); tire.scale(1, 1, 1.25);
    p.add(tire, K.tire);
    const rim = new THREE.TorusGeometry(0.287, 0.03, 5, 32); rim.scale(1, 1, 0.55);
    p.add(rim, K.rim);
    const rimHi = new THREE.TorusGeometry(0.305, 0.0045, 3, 32); rimHi.scale(1, 1, 1);
    p.add(rimHi, K.rimHi, new THREE.Matrix4().makeTranslation(0, 0, 0.0165));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
      m.compose(new THREE.Vector3(-s * 0.145, c * 0.145, i % 2 ? 0.009 : -0.009), q, new THREE.Vector3(1, 1, 1));
      p.add(spokeG, K.spoke, m);
    }
    p.add(new THREE.CylinderGeometry(0.024, 0.024, 0.11, 8), K.steel, new THREE.Matrix4().makeRotationX(Math.PI / 2));
    if (rear) { // cassette on the drive side (-X ⇒ local -Z)
      p.add(new THREE.CylinderGeometry(0.048, 0.026, 0.045, 10), K.steelDark, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, -0.04));
    }
    p.add(new THREE.CylinderGeometry(0.078, 0.078, 0.004, 16), K.steel, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, 0.05)); // disc rotor
    const mesh = meshOf(p, { outline: false });
    const w = new THREE.Group(); w.position.copy(rear ? R : F); w.rotation.y = Math.PI / 2; w.add(mesh);
    group.add(w); wheels.push(w);
  };
  makeWheel(true); makeWheel(false);

  // ===== crankset (turns) =====
  const crank = new THREE.Group(); crank.position.copy(BB); group.add(crank);
  {
    const p = new Part();
    p.add(new THREE.CylinderGeometry(0.104, 0.104, 0.007, 28), K.ring, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-0.072, 0, 0));
    p.add(new THREE.CylinderGeometry(0.07, 0.07, 0.009, 20), K.steelDark, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-0.074, 0, 0));
    p.add(new THREE.CylinderGeometry(0.1, 0.1, 0.004, 28), K.steel, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-0.0685, 0, 0)); // tooth rim
    for (const s of [-1, 1]) {            // arms: drive side at -X
      const x = s * 0.088;
      limb(p, new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, -s * 0.17, 0), 0.016, 0.012, K.matte, false, 6, 1, 1.6);
    }
    // arms rotate with the crank: local +Y = crank angle 0 on the -X (drive) side
    const arm = new THREE.Mesh(shareGeo(p.visGeo()), toon); arm.castShadow = false; crank.add(arm);
  }

  // ===== upper body (rocks a little with the pedal stroke) =====
  const PIV = V(0.95, -0.22);
  const upper = new THREE.Group(); upper.position.copy(PIV); group.add(upper);
  const U = new Part();
  const HIP = V(1.0, -0.22), SH = V(1.33, 0.24);
  // --- torso: lofted slim section, jersey panels / stripe painted per face ---
  {
    const ax = new THREE.Vector3(0, SH.y - HIP.y, SH.z - HIP.z), len = ax.length(); ax.normalize();
    const perp = new THREE.Vector3(0, ax.z, -ax.y); // up/back normal of the torso axis
    const rings = [[0.0, 0.108, 0.095], [0.16, 0.112, 0.088], [0.36, 0.118, 0.09], [0.58, 0.132, 0.1], [0.78, 0.152, 0.098], [0.92, 0.16, 0.085], [1.0, 0.13, 0.07]]; // w = lateral half-width (v0.5.64: fuller belly, no pinched waist from behind), d = depth (profile unchanged)
    const N = 14, pos = [], idx = [];
    for (const [t, w, d] of rings) {
      const c = new THREE.Vector3().copy(HIP).addScaledVector(ax, t * len);
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2, u = Math.cos(a) * w, v = Math.sin(a) * d * (Math.sin(a) > 0 ? 1.0 : 0.9);
        pos.push(u, c.y + perp.y * v, c.z + perp.z * v);
      }
    }
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < N; k++) {
      const a = r * N + k, b = r * N + (k + 1) % N, c2 = (r + 1) * N + k, d2 = (r + 1) * N + (k + 1) % N;
      idx.push(a, c2, b, b, c2, d2);
    }
    { // make sure triangles face outward (compare the first one with the ring centre)
      const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      const e1 = P(idx[1]).sub(P(idx[0])), e2 = P(idx[2]).sub(P(idx[0])), fn = e1.cross(e2);
      const mid = P(idx[0]).add(P(idx[1])).add(P(idx[2])).multiplyScalar(1 / 3), cen = new THREE.Vector3().copy(HIP).addScaledVector(ax, 0.0);
      cen.x = 0; mid.x = mid.x; if (fn.dot(mid.sub(new THREE.Vector3(0, HIP.y, HIP.z))) < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g = g.toNonIndexed();
    // flip winding if needed (outward normals): check the first triangle against the axis
    const nrm = g.attributes.normal; const col = new Float32Array(g.attributes.position.count * 3);
    for (let tri = 0; tri < g.attributes.position.count / 3; tri++) {
      const q = Math.floor(tri / 2), r = Math.floor(q / N), k = q % N, a = ((k + 0.5) / N) * Math.PI * 2;
      const cs = Math.cos(a), sn = Math.sin(a), t0 = rings[r][0];
      let color = K.jersey;
      if (t0 < 0.14) color = K.shorts;                                              // shorts waistband peeks out under the jersey
      else if (Math.abs(cs) > 0.78 && t0 < 0.8) color = K.jerseyGrey;              // side panels
      else if (t0 >= 0.76 && t0 < 0.9 && sn > 0.1) color = K.navy;                 // thin stripe across the shoulders (back)
      else if ((k === 2 || k === 11) && t0 > 0.15 && t0 < 0.6 && sn > 0.1) color = K.jerseyFold; // soft folds on the back
      _c.set(color); for (let v = 0; v < 3; v++) col.set([_c.r, _c.g, _c.b], (tri * 3 + v) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    void nrm;
    U.addPaintedGeo(g, true);
  }
  ell(U, HIP.clone().add(V(-0.02, -0.02)), [0.1, 0.1, 0.125], K.shorts, true, [0.3, 0, 0]);        // pelvis / bib shorts
  ell(U, V(1.335, 0.245), [0.178, 0.07, 0.085], K.jersey, true, [0.25, 0, 0]);                            // shoulders / yoke
  // --- neck + head ---
  limb(U, V(1.36, 0.26), V(1.43, 0.335), 0.045, 0.04, K.skinShade, true, 8);
  ell(U, V(1.468, 0.368), [0.087, 0.098, 0.1], K.skin, true);                                          // head
  ell(U, V(1.44, 0.462), [0.016, 0.022, 0.024], K.skin);                                              // nose
  for (const x of [-0.088, 0.088]) ell(U, V(1.468, 0.352, x), [0.012, 0.028, 0.02], K.skinShade);      // ears
  ell(U, V(1.455, 0.322), [0.092, 0.086, 0.088], K.hair, false);                                        // hair at the nape
  // --- helmet: white shell, tail, dark vents ---
  {
    const hc = V(1.524, 0.352), tilt = 0.1, r = [0.108, 0.092, 0.145];
    const hm = new THREE.Matrix4().compose(hc, new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0)), new THREE.Vector3(r[0], r[1], r[2]));
    const shell = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    U.add(shell, K.helmet, hm, true);
    for (const [dx, dy, dz] of [[-0.42, 0.9, 0.38], [0.42, 0.9, 0.38], [-0.5, 0.82, -0.3], [0.5, 0.82, -0.3], [0, 0.97, 0.05]]) {
      const n = new THREE.Vector3(dx, dy, dz).normalize();
      const lm = new THREE.Matrix4().compose(n.clone().multiplyScalar(1.012), new THREE.Quaternion().setFromUnitVectors(UPV, n), new THREE.Vector3(0.02 / r[0], 0.0065 / r[1], 0.058 / r[2]));
      U.add(ELL, K.vent, new THREE.Matrix4().multiplyMatrices(hm, lm), false);
    }
    ell(U, V(1.505, 0.252), [0.034, 0.03, 0.062], K.helmet, true, [0.4, 0, 0]);                           // aero tail
    // strap
    limb(U, V(1.42, 0.37, -0.092), V(1.37, 0.37, -0.08), 0.005, 0.005, K.shoeBlack, false, 4);
    limb(U, V(1.42, 0.37, 0.092), V(1.37, 0.37, 0.08), 0.005, 0.005, K.shoeBlack, false, 4);
  }
  // --- sunglasses: wrap lens + temples ---
  ell(U, V(1.462, 0.452), [0.083, 0.026, 0.03], K.lens, false, [0.1, 0, 0]);
  ell(U, V(1.468, 0.478), [0.03, 0.007, 0.008], K.lensGlint);
  for (const x of [-1, 1]) limb(U, V(1.464, 0.43, x * 0.083), V(1.464, 0.35, x * 0.09), 0.0055, 0.0055, K.lens, false, 4);
  // --- arms: sleeve + navy cuff, bare forearm, black gloves on the hoods ---
  for (const side of [-1, 1]) {
    const x = side * 0.164, S = V(SH.y - 0.015, SH.z + 0.005, x), E = V(1.055, 0.435, side * 0.176), H = V(0.885, 0.625, side * 0.205);
    ell(U, S, [0.062, 0.062, 0.062], K.jersey, true);
    const cuff = S.clone().lerp(E, 0.5);
    limb(U, S, cuff, 0.058, 0.05, K.jersey, true, 8);
    limb(U, cuff, cuff.clone().lerp(E, 0.14), 0.052, 0.052, K.navy, false, 8);
    limb(U, cuff.clone().lerp(E, 0.12), E, 0.046, 0.04, K.skin, true, 8);
    ell(U, E, [0.042, 0.042, 0.042], K.skin, false);
    limb(U, E, H.clone().lerp(E, 0.12), 0.04, 0.03, K.skin, true, 8);
    ell(U, H, [0.037, 0.04, 0.052], K.glove, true, [-0.5, 0, 0]);
    ell(U, H.clone().add(V(-0.03, 0.045)), [0.035, 0.025, 0.04], K.glove);
  }
  const upperMesh = meshOf(U); upperMesh.position.copy(PIV).multiplyScalar(-1); upper.add(upperMesh);

  // ===== animated legs (2-bone IK) =====
  const L1 = 0.44, L2 = 0.43;
  const LX = 0.66, LC = 0.72; // lateral squash of thighs / calves (seen from behind); depth kept for the profile
  const legs = [-1, 1].map((s) => {
    const thighP = new Part(), calfP = new Part(), shoeP = new Part();
    // thigh (local +Y towards the knee): bib shorts, hem, bare thigh
    limb(thighP, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.3, 0), 0.088, 0.073, K.shorts, true, 8, LX);
    ell(thighP, new THREE.Vector3(0, 0, 0), [0.088 * LX, 0.088, 0.088], K.shorts, true);
    limb(thighP, new THREE.Vector3(0, 0.285, 0), new THREE.Vector3(0, 0.318, 0), 0.075, 0.075, K.shortsHem, false, 8, LX);
    limb(thighP, new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, L1, 0), 0.07, 0.057, K.skin, true, 8, LX);
    // calf (starts at the knee): knee cap, calf, sock
    ell(calfP, new THREE.Vector3(0, 0, 0), [0.056 * LC, 0.058, 0.056], K.skin, true);
    limb(calfP, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.15, 0), 0.054, 0.059, K.skin, true, 8, LC);
    limb(calfP, new THREE.Vector3(0, 0.14, 0), new THREE.Vector3(0, 0.31, 0), 0.059, 0.036, K.skin, true, 8, LC);
    limb(calfP, new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, L2, 0), 0.04, 0.034, K.sock, true, 8, LC);
    // shoe, with pedal: origin at the ankle point (Pc)
    ell(shoeP, V(-0.008, 0.045), [0.043, 0.04, 0.13], K.shoe, true);                                   // upper
    ell(shoeP, V(-0.012, 0.15), [0.04, 0.03, 0.05], K.shoeBlack, false);                               // toe cap
    box(shoeP, V(-0.05, 0.045), [0.044, 0.0045, 0.125], K.shoeBlack, true);                            // sole
    box(shoeP, V(0.03, 0.04), [0.04, 0.008, 0.045], K.shoeBlack);                                       // black strap / dial plate on top
    ell(shoeP, V(0.014, -0.006), [0.034, 0.03, 0.046], K.sock);                                         // ankle cuff
    box(shoeP, V(-0.0625, 0.045), [0.05, 0.0035, 0.05], K.matte);                                      // pedal body
    const mk = (part) => meshOf(part);
    const thigh = mk(thighP), calf = mk(calfP), shoe = mk(shoeP);
    group.add(thigh, calf, shoe);
    return { s, hip: V(HIP.y - 0.03, HIP.z, s * 0.078), thigh, calf, shoe };
  });
  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), Pv = new THREE.Vector3(), Kv = new THREE.Vector3(), Pcv = new THREE.Vector3(), dv = new THREE.Vector3();
  let crankA = 0;
  function pose() {
    legs.forEach((l, i) => {
      const a = crankA + i * Math.PI;
      Pv.set(l.s * 0.105, BB.y + Math.cos(a) * 0.17 + 0.05, BB.z + Math.sin(a) * 0.17);
      const H = l.hip, d = Math.min(L1 + L2 - 0.005, H.distanceTo(Pv));
      const dir = tmp.subVectors(Pv, H).normalize();
      const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, L1 * L1 - along * along));
      fwd.set(0, -dir.z, dir.y); if (fwd.z < 0) fwd.negate();
      Kv.copy(H).addScaledVector(dir, along).addScaledVector(fwd, hgt);
      Pcv.copy(H).addScaledVector(dir, d);
      l.thigh.position.copy(H); l.thigh.quaternion.setFromUnitVectors(UPV, dv.subVectors(Kv, H).normalize());
      l.calf.position.copy(Kv); l.calf.quaternion.setFromUnitVectors(UPV, dv.subVectors(Pcv, Kv).normalize());
      l.shoe.position.copy(Pcv); l.shoe.rotation.x = 0.08 + 0.2 * Math.sin(a + 0.5); // ankling
    });
    crank.rotation.x = crankA;
  }
  pose();

  return {
    group,
    update(dt, cadenceRpm, speedMs) {
      for (const w of wheels) w.rotateZ(-(speedMs / 0.335) * dt);
      const moving = (speedMs || 0) > 0.3;
      crankA += ((cadenceRpm || 0) / 60) * Math.PI * 2 * dt * (moving ? 1 : 0);
      pose();
      // subtle rocking of the upper body with the stroke
      upper.rotation.z = moving ? Math.sin(crankA) * 0.014 : 0;
      upper.rotation.x = moving ? Math.sin(crankA * 2) * 0.006 : 0;
    },
  };
}
