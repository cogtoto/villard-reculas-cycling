// Normandy "toon" look (inspired by Abeto's Messenger): cel-shaded materials,
// cheap inverted-hull outlines, stylised sky/clouds and a pastel palette.
// Normandy route only — nothing here is used by Villard or Le Croisic.
import * as THREE from 'three';

// Outline ink: bluish dark grey (Messenger uses ~#373f42)
export const INK = 0x313b42;

// Palette (sRGB hex). One place to retune the whole Normandy mood.
export const PAL = {
  skyTop: 0x2f8fe8, skyMid: 0x7cc2f2, skyHorizon: 0xeaf4f2, sunDisc: 0xfff6d8, sunHalo: 0xfff9ea,
  fog: 0xd8ebf0,
  leaf: [0x4f9a3e, 0x5fae45, 0x6fbb4c, 0x3f8a3c, 0x82c454],
  hedge: [0x3f8c3e, 0x4c9a42, 0x5aa847, 0x3a7f3c],
  apple: [0x78bb4e, 0x8ac858, 0x6aae4a],
  trunk: 0x7a5236,
  walls: [0xf6eedb, 0xf3e3cf, 0xf7e9c8, 0xfaf5ec, 0xefdcc8],
  roofs: [0x5c6b80, 0x4f5d72, 0xa9573e, 0xc79a52],
  chimney: 0xb4644a,
  stone: 0xd9cdb4, slate: 0x55647a,
};

let _grad = null;
// 3-step ramp: shadow / mid / lit (hard cel bands)
export function toonGradient() {
  if (_grad) return _grad;
  const data = new Uint8Array([110, 190, 255]);
  _grad = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  _grad.minFilter = _grad.magFilter = THREE.NearestFilter;
  _grad.generateMipmaps = false;
  _grad.needsUpdate = true;
  return _grad;
}

export function toonMat(params = {}) {
  return new THREE.MeshToonMaterial({ gradientMap: toonGradient(), ...params });
}

// Toon material where white vertex colours take the per-instance colour and any
// other vertex colour (trunks, apples) is kept as is.
export function toonInstanceMat(params = {}) {
  const m = toonMat({ vertexColors: true, ...params });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `
#if defined( USE_COLOR ) && defined( USE_INSTANCING_COLOR )
  vColor = mix( color, instanceColor, step( 2.99, color.r + color.g + color.b ) );
#else
  #include <color_vertex>
#endif`);
  };
  m.customProgramCacheKey = () => 'toonInst';
  return m;
}

// ---------- outlines (inverted hull, constant screen width) ----------
const outlineUniforms = { uK: { value: 0.002 }, uFar: { value: 420 } };
function updateOutlineK() {
  // ~1.5 px at any resolution (60° vertical fov)
  outlineUniforms.uK.value = (1.5 * 2 * Math.tan(THREE.MathUtils.degToRad(30))) / Math.max(400, innerHeight);
}
updateOutlineK();
addEventListener('resize', updateOutlineK);

let _outlineMat = null;
export function outlineMaterial() {
  if (_outlineMat) return _outlineMat;
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uK = outlineUniforms.uK; sh.uniforms.uFar = outlineUniforms.uFar;
    sh.vertexShader = 'attribute vec3 outlineDir;\nuniform float uK;\nuniform float uFar;\n' + sh.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = vec4( transformed, 1.0 );
vec3 oDir = outlineDir;
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  oDir = mat3( instanceMatrix ) * oDir;
#endif
mvPosition = modelViewMatrix * mvPosition;
oDir = normalize( mat3( modelViewMatrix ) * oDir );
float oDist = -mvPosition.z;
mvPosition.xyz += oDir * ( uK * oDist + 0.012 );
gl_Position = projectionMatrix * mvPosition;
if ( oDist > uFar ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );`);
  };
  m.customProgramCacheKey = () => 'toonOutline';
  _outlineMat = m;
  return m;
}

// outlineDir = smooth normal (blobs) — welds split vertices so the hull has no cracks
export function setSmoothOutlineDir(geo) {
  const pos = geo.attributes.position, n = pos.count, acc = new Map(), dir = new Float32Array(n * 3);
  const nor = geo.attributes.normal;
  const key = (i) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  for (let i = 0; i < n; i++) { const k = key(i), a = acc.get(k) || [0, 0, 0]; a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); acc.set(k, a); }
  for (let i = 0; i < n; i++) { const a = acc.get(key(i)), L = Math.hypot(a[0], a[1], a[2]) || 1; dir.set([a[0] / L, a[1] / L, a[2] / L], i * 3); }
  geo.setAttribute('outlineDir', new THREE.BufferAttribute(dir, 3));
  return geo;
}
// outlineDir = direction from a centre point (boxes, prisms: an expanded copy, no cracks)
export function setCentroidOutlineDir(geo, cx = 0, cy = 0, cz = 0) {
  const pos = geo.attributes.position, n = pos.count, dir = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i) - cx, y = pos.getY(i) - cy, z = pos.getZ(i) - cz, L = Math.hypot(x, y, z) || 1;
    dir.set([x / L, y / L, z / L], i * 3);
  }
  geo.setAttribute('outlineDir', new THREE.BufferAttribute(dir, 3));
  return geo;
}

// Outline twin of a mesh / instanced mesh (shares geometry + instance matrices)
export function makeOutline(mesh) {
  let o;
  if (mesh.isInstancedMesh) {
    o = new THREE.InstancedMesh(mesh.geometry, outlineMaterial(), mesh.count);
    o.instanceMatrix = mesh.instanceMatrix;
    o.boundingSphere = mesh.boundingSphere ? mesh.boundingSphere.clone() : null;
    if (!o.boundingSphere) { mesh.computeBoundingSphere(); o.boundingSphere = mesh.boundingSphere.clone(); }
  } else {
    o = new THREE.Mesh(mesh.geometry, outlineMaterial());
  }
  o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale);
  o.castShadow = false; o.receiveShadow = false;
  o.matrixAutoUpdate = mesh.matrixAutoUpdate;
  o.userData.isOutline = true;
  return o;
}

// ---------- sky ----------
export function toonSkyMaterial(sunDir) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
    uniforms: {
      uHorizon: { value: new THREE.Color(PAL.skyHorizon) }, uMid: { value: new THREE.Color(PAL.skyMid) }, uTop: { value: new THREE.Color(PAL.skyTop) },
      uDisc: { value: new THREE.Color(PAL.sunDisc) }, uHalo: { value: new THREE.Color(PAL.sunHalo) }, uSun: { value: sunDir }
    },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 uHorizon, uMid, uTop, uDisc, uHalo, uSun; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0);
        // soft bands: cream horizon -> light blue -> vivid blue
        vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.16, h));
        c = mix(c, uTop, smoothstep(0.12, 0.65, h));
        float s = dot(d, normalize(uSun));
        // cel sun: hard disc + one flat halo ring + faint glow
        float glow = pow(max(s, 0.0), 24.0) * 0.18;
        c += uHalo * glow;
        c = mix(c, mix(c, uHalo, 0.38), smoothstep(0.9955, 0.9962, s));
        c = mix(c, uDisc, smoothstep(0.99905, 0.99925, s));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// Stylised cumulus: flat white top, flat lilac-blue underside, thin ink rim.
function cloudTexture(seed) {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const blobs = [];
  const n = 5 + Math.floor(r() * 3), base = H * 0.78;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, rad = (0.13 + 0.1 * Math.sin(t * Math.PI) + r() * 0.05) * W * 0.5;
    blobs.push([W * (0.12 + t * 0.76), base - rad * (0.55 + r() * 0.35), rad]);
  }
  const shape = (ctx, grow) => {
    ctx.beginPath();
    for (const [x, y, rad] of blobs) { ctx.moveTo(x + rad + grow, y); ctx.arc(x, y, rad + grow, 0, Math.PI * 2); }
    ctx.rect(W * 0.12 - grow, base - H * 0.12 - grow, W * 0.76 + 2 * grow, H * 0.12 + grow * 2);
  };
  // rim
  g.fillStyle = 'rgba(70,95,125,0.55)'; shape(g, 4); g.fill();
  // body + flat-bottom clip
  g.save(); g.beginPath(); g.rect(0, 0, W, base + 4); g.clip();
  g.fillStyle = '#ffffff'; shape(g, 0); g.fill();
  // underside shade band (flat colour, hard edge)
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = '#c9d6ee'; g.beginPath();
  for (const [x, y, rad] of blobs) { g.moveTo(x + rad, y + rad * 0.42); g.ellipse(x, y + rad * 0.42, rad * 1.02, rad * 0.62, 0, 0, Math.PI * 2); }
  g.fill();
  g.restore();
  // erase below flat base (rim too)
  g.clearRect(0, base + 4, W, H);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Clouds far away (inside camera.far) so terrain occludes them properly; they follow the camera.
export function addToonClouds(scene, count = 9) {
  const clouds = [], texs = [cloudTexture(7), cloudTexture(19), cloudTexture(41)];
  let s = 1234; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({ map: texs[i % 3], transparent: true, depthWrite: false, fog: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    const az = (i / count) * Math.PI * 2 + r() * 0.5, el = THREE.MathUtils.degToRad(7 + r() * 16), dist = 2300;
    const off = { x: Math.cos(el) * Math.cos(az) * dist, y: Math.sin(el) * dist, z: Math.cos(el) * Math.sin(az) * dist };
    sp.position.set(off.x, off.y, off.z);
    sp.userData.offset = off;
    const w = 420 + r() * 380; sp.scale.set(w, w * 0.5, 1);
    sp.frustumCulled = false; sp.renderOrder = -998;
    scene.add(sp); clouds.push(sp);
  }
  window._skyClouds = clouds; // main.js keeps them centred on the camera
  return clouds;
}
