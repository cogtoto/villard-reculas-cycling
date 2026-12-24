// Hôtel Barrière L'Hermitage (Esplanade Lucien-Barrière, La Baule-Escoublac)
// Faithful Anglo-Norman / Breton-Balnéaire palace built from Vincent's Esplanade & Beachfront reference photos:
// - Shifted closer to the Esplanade road (~7-9m setback) with clean paved promenade + lawn (ZERO sand on road side)
// - Cream/ivory plaster facade, forest-green colombages, deep burgundy slatted balconies, dark slate roof with
//   central "L'HERMITAGE" hipped gable, 4 sharp green-timbered triangular gables & 2 rows of white dormers
// - Columned cream porte-cochère with "L'HERMITAGE" frieze, sleek red arched awning, 3 flags, black fence & palms
// - Seafront: flat wide La Baule beach (zero dunes), outdoor turquoise swimming pool + sun deck, lush hedges &
//   maritime pines, low stone seawall with white railing, and Eden Beach white glass-roofed terrace & white parasols.
// Optimized for Intel HD Graphics 5500: geometries merged by material (~22 draw calls, ~6,200 triangles).
import * as THREE from 'three';

export const HERMITAGE = {
  lat: 47.280195,
  lon: -2.410229,
  rotY: 0.3055,     // local +X = ENE, local +Z = SSE (beach/sea), local -Z = NNW (Esplanade/road)
  shiftNNW: 15.5,   // bring hotel 15.5m closer to Esplanade Lucien-Barrière road (safe ~8-9m fence setback)
  halfL: 41.0,
  halfD: 11.2,
};

export function hermitageFrame(T) {
  const [x0, z0] = T.toXZ(HERMITAGE.lat, HERMITAGE.lon);
  const c = Math.cos(HERMITAGE.rotY), s = Math.sin(HERMITAGE.rotY);
  // Shift along local -Z = (-s, -c)
  const x = x0 - s * HERMITAGE.shiftNNW;
  const z = z0 - c * HERMITAGE.shiftNNW;
  return { x, z, c, s, rotY: HERMITAGE.rotY };
}

// Footprint claim for generic buildings (coast-town.js)
export function hermitageClaim(T, x, z, pad = 6) {
  const f = hermitageFrame(T);
  const dx = x - f.x, dz = z - f.z;
  const lx = dx * f.c - dz * f.s;
  const lz = dx * f.s + dz * f.c;
  return Math.abs(lx) <= HERMITAGE.halfL + 12 + pad && lz >= -(34 + pad) && lz <= (42 + pad);
}

// Wide beachfront & Esplanade exclusion for sand dunes, marram tufts, sand fences & random parasols (coast-seaside.js)
export function hermitageBeachClear(T, x, z) {
  const f = hermitageFrame(T);
  const dx = x - f.x, dz = z - f.z;
  const lx = dx * f.c - dz * f.s;
  const lz = dx * f.s + dz * f.c;
  return Math.abs(lx) <= 105 && lz >= -48 && lz <= 165;
}

function mergeGeos(geos) {
  const cleaned = [];
  let totalVerts = 0;
  for (const g of geos) {
    const ng = g.index ? g.toNonIndexed() : g;
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.uv) {
      const cnt = ng.attributes.position.count;
      ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    cleaned.push(ng);
    totalVerts += ng.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  let off = 0;
  for (const g of cleaned) {
    pos.set(g.attributes.position.array, off * 3);
    norm.set(g.attributes.normal.array, off * 3);
    uv.set(g.attributes.uv.array, off * 2);
    off += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function addBox(arr, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  arr.push(g);
}

function addCyl(arr, rT, rB, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rT, rB, h, seg);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  arr.push(g);
}

function addPlane(arr, w, h, x, y, z, ry = 0, rx = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  arr.push(g);
}

function makePitchedRoof(wX, h, dZ, hipX = 0) {
  const hw = wX / 2, hd = dZ / 2, rw = Math.max(0.2, hw - hipX);
  const v = [
    -hw, 0, -hd,   hw, 0, -hd,   hw, 0, hd,   -hw, 0, hd,
    -rw, h, 0,     rw, h, 0
  ];
  const idx = [0, 4, 5,  0, 5, 1,  2, 5, 4,  2, 4, 3,  3, 4, 0,  1, 5, 2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  const p = ng.attributes.position;
  const uvs = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uvs[i * 2] = p.getX(i) * 0.12;
    uvs[i * 2 + 1] = (p.getY(i) + Math.abs(p.getZ(i))) * 0.14;
  }
  ng.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return ng;
}

function makeCrossGableRoof(wX, h, dZ) {
  const hw = wX / 2, hd = dZ / 2;
  const v = [
    -hw, 0, -hd,   hw, 0, -hd,   hw, 0, hd,   -hw, 0, hd,
    0, h, -hd,     0, h, hd
  ];
  const idx = [3, 5, 4,  3, 4, 0,  1, 4, 5,  1, 5, 2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  g.dispose();
  ng.computeVertexNormals();
  const p = ng.attributes.position;
  const uvs = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uvs[i * 2] = p.getZ(i) * 0.15;
    uvs[i * 2 + 1] = p.getY(i) * 0.15;
  }
  ng.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return ng;
}

function makeTriWall(wX, h, zPos, flip = false) {
  const hw = wX / 2;
  const v = flip
    ? [-hw, 0, zPos,  hw, 0, zPos,  0, h, zPos]
    : [ hw, 0, zPos, -hw, 0, zPos,  0, h, zPos];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  g.computeVertexNormals();
  return g;
}

function makeFacadeTexture(bays, isCenter = false) {
  const W = 1024, H = 512;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');

  c.fillStyle = '#efe7d2';
  c.fillRect(0, 0, W, H);

  const grad = c.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(255,250,235,0.12)');
  grad.addColorStop(0.7, 'rgba(220,205,175,0.06)');
  grad.addColorStop(1, 'rgba(180,165,140,0.16)');
  c.fillStyle = grad;
  c.fillRect(0, 0, W, H);

  const yColombEnd = 100;
  const yGroundStart = 370;

  c.fillStyle = '#e5decb';
  c.fillRect(0, yGroundStart, W, H - yGroundStart);
  c.strokeStyle = 'rgba(135,125,108,0.35)';
  c.lineWidth = 2;
  for (let y = yGroundStart + 10; y < H; y += 16) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
  }
  c.fillStyle = '#f5efe0';
  c.fillRect(0, yGroundStart - 8, W, 10);
  c.fillStyle = 'rgba(90,80,65,0.35)';
  c.fillRect(0, yGroundStart + 2, W, 4);

  const GREEN = '#20492e';
  const GREEN_DARK = '#163520';
  c.fillStyle = '#f3ecd8';
  c.fillRect(0, 0, W, yColombEnd);
  c.fillStyle = GREEN;
  c.fillRect(0, 0, W, 10);
  c.fillRect(0, yColombEnd - 9, W, 9);
  c.fillStyle = GREEN_DARK;
  c.fillRect(0, 10, W, 3);

  const studStep = W / (bays * 6);
  for (let i = 0; i <= bays * 6; i++) {
    c.fillStyle = GREEN;
    c.fillRect(i * studStep - 3, 8, 6, yColombEnd - 15);
  }

  const bayW = W / bays;
  for (let i = 0; i < bays; i++) {
    const cx = (i + 0.5) * bayW;
    const winW = Math.min(bayW * 0.48, 72);

    const w4 = winW * 0.92, h4 = 66, y4 = 20;
    c.fillStyle = GREEN;
    c.fillRect(cx - w4 / 2 - 5, y4 - 4, w4 + 10, h4 + 8);
    c.fillStyle = '#25333c';
    c.fillRect(cx - w4 / 2, y4, w4, h4);
    if (i === bays - 2 && !isCenter) {
      c.fillStyle = '#1f5a38';
      c.fillRect(cx - w4 / 2, y4, w4, h4);
    } else {
      c.strokeStyle = '#efeadd';
      c.lineWidth = 3;
      c.strokeRect(cx - w4 / 2 + 2, y4 + 2, w4 - 4, h4 - 4);
      c.beginPath();
      c.moveTo(cx, y4); c.lineTo(cx, y4 + h4);
      c.moveTo(cx - w4 / 2, y4 + h4 * 0.35); c.lineTo(cx + w4 / 2, y4 + h4 * 0.35);
      c.stroke();
    }

    const rowYs = [122, 206, 290];
    const rowH = 62;
    for (let r = 0; r < 3; r++) {
      const wy = rowYs[r];
      c.fillStyle = 'rgba(85,72,58,0.28)';
      c.fillRect(cx - winW / 2 - 3, wy - 3, winW + 6, rowH + 6);
      const wg = c.createLinearGradient(0, wy, 0, wy + rowH);
      wg.addColorStop(0, '#2b3d4a');
      wg.addColorStop(0.55, '#1d2730');
      wg.addColorStop(1, '#343c42');
      c.fillStyle = wg;
      c.fillRect(cx - winW / 2, wy, winW, rowH);
      c.strokeStyle = '#f2ede0';
      c.lineWidth = 3;
      c.strokeRect(cx - winW / 2 + 2, wy + 2, winW - 4, rowH - 4);
      c.beginPath();
      c.moveTo(cx, wy); c.lineTo(cx, wy + rowH);
      c.moveTo(cx - winW / 2, wy + rowH * 0.36); c.lineTo(cx + winW / 2, wy + rowH * 0.36);
      c.stroke();
      c.fillStyle = '#6c1a20';
      c.fillRect(cx - winW / 2 - 6, wy + rowH - 12, winW + 12, 14);
    }

    const aw = Math.min(bayW * 0.52, 86);
    const ayTop = yGroundStart + 22;
    const ayBot = H - 18;
    const rArch = aw / 2;
    c.fillStyle = '#181e22';
    c.beginPath();
    c.arc(cx, ayTop + rArch, rArch, Math.PI, 0);
    c.lineTo(cx + rArch, ayBot);
    c.lineTo(cx - rArch, ayBot);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(235,228,210,0.45)';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(cx - rArch, ayTop + rArch); c.lineTo(cx + rArch, ayTop + rArch);
    c.moveTo(cx, ayTop); c.lineTo(cx, ayBot);
    c.stroke();
    if (i < bays - 1) {
      const lx = (i + 1) * bayW;
      c.fillStyle = '#1b1d20';
      c.fillRect(lx - 5, ayTop + 34, 10, 16);
      c.fillStyle = '#f5e0a8';
      c.fillRect(lx - 3, ayTop + 38, 6, 8);
    }
  }

  c.fillStyle = 'rgba(85, 22, 26, 0.35)';
  c.fillRect(0, yColombEnd, W, 6);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBalconyRailingTexture() {
  const W = 128, H = 64;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, W, H);
  c.fillStyle = '#7e1e25';
  c.fillRect(0, 0, W, 11);
  c.fillRect(0, H - 14, W, 14);
  c.fillStyle = '#5e1319';
  c.fillRect(0, 11, W, 3);
  for (let x = 4; x < W; x += 12) {
    c.fillStyle = '#872229';
    c.fillRect(x, 11, 5, H - 24);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCenterGableTexture() {
  const W = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');

  c.fillStyle = '#f1ead6';
  c.fillRect(0, 0, W, H);

  const GREEN = '#1f4a2e';
  c.fillStyle = GREEN;
  c.fillRect(0, 0, W, 14);
  c.fillRect(0, H - 14, W, 14);
  c.fillRect(0, 88, W, 10);
  c.fillRect(0, 178, W, 10);

  const cols = 8;
  const step = W / cols;
  c.strokeStyle = GREEN;
  c.lineWidth = 7;
  for (let i = 0; i <= cols; i++) c.fillRect(i * step - 4, 0, 8, H);
  for (const bx of [0, 1, 3, 4, 6, 7]) {
    const x0 = bx * step + 4, x1 = (bx + 1) * step - 4;
    c.beginPath();
    c.moveTo(x0, 96); c.lineTo(x1, 178);
    c.moveTo(x1, 96); c.lineTo(x0, 178);
    c.stroke();
  }
  for (let i = 0; i < 24; i++) c.fillRect(i * (W / 24) - 2, 182, 4, H - 190);

  for (const wx of [105, 256, 407]) {
    const ww = wx === 256 ? 88 : 54;
    c.fillStyle = '#202c34';
    c.fillRect(wx - ww / 2, 102, ww, 74);
    c.strokeStyle = '#f2ede0';
    c.lineWidth = 3;
    c.strokeRect(wx - ww / 2 + 2, 104, ww - 4, 70);
    c.beginPath(); c.moveTo(wx, 102); c.lineTo(wx, 176); c.stroke();
    c.fillStyle = '#7e1f26';
    c.fillRect(wx - ww / 2 - 2, 148, ww + 4, 28);
  }

  c.fillStyle = '#7c9aa1';
  c.beginPath();
  c.moveTo(56, 50); c.lineTo(94, 22); c.lineTo(W - 94, 22);
  c.lineTo(W - 56, 50); c.lineTo(W - 94, 78); c.lineTo(94, 78);
  c.closePath();
  c.fill();
  c.strokeStyle = GREEN;
  c.lineWidth = 6;
  c.stroke();

  c.fillStyle = '#f7f3e8';
  c.font = 'bold 42px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText("L'HERMITAGE", W / 2, 52);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeTriGableTexture() {
  const W = 256, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#f1ead6';
  c.fillRect(0, 0, W, H);
  const GREEN = '#1f4a2e';
  c.fillStyle = GREEN;
  c.strokeStyle = GREEN;
  c.lineWidth = 9;
  c.fillRect(0, H - 14, W, 14);
  c.fillRect(0, H * 0.56, W, 10);
  c.fillRect(W / 2 - 5, 0, 10, H);
  c.fillRect(W * 0.25 - 4, H * 0.56, 8, H * 0.44);
  c.fillRect(W * 0.75 - 4, H * 0.56, 8, H * 0.44);
  c.beginPath();
  c.moveTo(W * 0.5, 18); c.lineTo(14, H - 12);
  c.moveTo(W * 0.5, 18); c.lineTo(W - 14, H - 12);
  c.moveTo(W * 0.25, H * 0.56); c.lineTo(W * 0.5, H - 12);
  c.moveTo(W * 0.75, H * 0.56); c.lineTo(W * 0.5, H - 12);
  c.stroke();
  c.fillStyle = '#202b33';
  c.fillRect(W / 2 - 26, H * 0.62, 52, 70);
  c.strokeStyle = '#f2ede0';
  c.lineWidth = 3;
  c.strokeRect(W / 2 - 24, H * 0.62 + 2, 48, 66);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePorteSignTexture() {
  const W = 512, H = 96;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#efe8d5';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#dcd1b5';
  c.fillRect(0, 0, W, 10);
  c.fillRect(0, H - 10, W, 10);
  c.fillStyle = '#1f1c16';
  c.font = 'bold 50px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText("L'HERMITAGE", W / 2, H / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSlateTexture() {
  const W = 256, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#2d3540';
  c.fillRect(0, 0, W, H);
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    for (let col = 0; col < 12; col++) {
      const x = col * 22 + (row % 2 ? 11 : 0);
      const v = 40 + ((row * 37 + col * 19) % 18);
      c.fillStyle = 'rgb(' + v + ',' + (v + 7) + ',' + (v + 16) + ')';
      c.fillRect(x, y, 20, 14);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Sparkling turquoise/azure swimming pool water texture with underwater tile grid & sunlit caustics
function makePoolWaterTexture() {
  const W = 256, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const grad = c.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#1ab8d8');
  grad.addColorStop(0.5, '#26cce6');
  grad.addColorStop(1, '#159ec4');
  c.fillStyle = grad;
  c.fillRect(0, 0, W, H);
  // Subtle underwater ceramic tile grid
  c.strokeStyle = 'rgba(255,255,255,0.16)';
  c.lineWidth = 1;
  for (let x = 0; x < W; x += 16) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  for (let y = 0; y < H; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  // Sunlit water caustic ripples
  c.strokeStyle = 'rgba(220,252,255,0.38)';
  c.lineWidth = 2.5;
  for (let i = 0; i < 18; i++) {
    const cx = ((i * 53) % (W - 24)) + 12;
    const cy = ((i * 37) % (H - 16)) + 8;
    c.beginPath();
    c.ellipse(cx, cy, 14 + (i % 3) * 5, 4 + (i % 2) * 2, 0.15, 0, Math.PI * 2);
    c.stroke();
  }
  // Darker turquoise rim depth shadow
  c.strokeStyle = 'rgba(10,75,110,0.45)';
  c.lineWidth = 8;
  c.strokeRect(2, 2, W - 4, H - 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Stone paving texture for the Esplanade promenade (zero sand on the road side!)
function makeEsplanadePavingTexture() {
  const W = 256, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#cfcbc2';
  c.fillRect(0, 0, W, H);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const v = 198 + ((row * 17 + col * 29) % 16);
      c.fillStyle = 'rgb(' + v + ',' + (v - 3) + ',' + (v - 9) + ')';
      c.fillRect(col * 32 + 1, row * 32 + 1, 30, 30);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function addLaBauleHermitage(scene, terrain) {
  const f = hermitageFrame(terrain);
  const grp = new THREE.Group();
  grp.name = 'hotel-hermitage-labaule';
  grp.position.set(f.x, 0, f.z);
  grp.rotation.y = f.rotY;
  grp.updateMatrixWorld(true);

  const Wpt = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(grp.matrixWorld);
  let gMin = Infinity, gSum = 0, gCnt = 0, roadMinFence = Infinity, roadMinCurb = Infinity;
  for (let lx = -43; lx <= 43; lx += 7) {
    for (let lz = -26; lz <= 26; lz += 6.5) {
      const p = Wpt(lx, lz);
      const h = terrain.heightAt(p.x, p.z);
      gMin = Math.min(gMin, h);
      gSum += h; gCnt++;
    }
    const pf = Wpt(lx, -25.0);
    roadMinFence = Math.min(roadMinFence, terrain.distTo(pf.x, pf.z));
    const pc = Wpt(lx, -29.8);
    roadMinCurb = Math.min(roadMinCurb, terrain.distTo(pc.x, pc.z));
  }
  // Sample beach elevation at seawall (+Z = 27..38) so Eden Beach sits cleanly on the flat sand
  let beachSum = 0, beachCnt = 0;
  for (let lx = -36; lx <= 36; lx += 9) {
    const pb = Wpt(lx, 32);
    beachSum += terrain.heightAt(pb.x, pb.z);
    beachCnt++;
  }
  const g = Math.max(gMin + 0.15, (gSum / gCnt) + 0.12);
  const gBeachRel = (beachSum / beachCnt) - g; // local Y of flat beach sand in front of seawall
  grp.position.y = g;

  // Geometry buckets merged by material
  const gCream = [];
  const gWhite = [];          // crisp white parasols, Eden Beach pavilion, seawall railing, loungers
  const gGlass = [];          // Eden Beach translucent glass roof & French doors
  const gSlate = [];
  const gBurgundy = [];
  const gBalcRail = [];
  const gGreen = [];
  const gRedAwning = [];
  const gDarkIron = [];
  const gStone = [];          // hotel plinth, stone seawall, pool deck
  const gPaving = [];         // paved Esplanade promenade & sidewalk on road side (NO sand!)
  const gLawn = [];           // manicured front & sea-side garden lawn
  const gHedge = [];          // lush dark-green coastal hedges & pine foliage
  const gTrunk = [];          // palm & maritime pine trunks
  const gPalmLeaf = [];       // coastal fan palm fronds
  const gWingFaces = [];
  const gCenterFaces = [];
  const gEndFaces = [];
  const gTriGableFaces = [];
  const gCenterGableFaces = [];

  // ---- 1. Esplanade Side (NNW, -Z): Paved Promenade + Lawn — ZERO SAND between road and hotel! ----
  const baseDepth = (g - gMin) + 2.0;
  // Main stone foundation under hotel + forecourt + sea-side pool garden (z from -25.2 to +26.5)
  addBox(gStone, 90, baseDepth, 51.7, 0, -baseDepth / 2 + 0.08, 0.65);
  // Wide paved Esplanade sidewalk / promenade extending from fence (-25.2) right to the road curb (-30.2)
  // Covers the entire frontage (-56 to +56) so ZERO sand appears on the road side!
  addBox(gPaving, 114, baseDepth, 16.0, 0, -baseDepth / 2 + 0.04, -22.2);
  // Crisp granite curb along the road-side edge of the Esplanade promenade (z = -30.1)
  addBox(gCream, 114, 0.35, 0.45, 0, 0.14, -30.1);
  // Manicured green front lawn panels inside the black fence (left & right of porte-cochère)
  addBox(gLawn, 33, 0.18, 7.6, -26.5, 0.14, -20.8);
  addBox(gLawn, 33, 0.18, 7.6, 26.5, 0.14, -20.8);
  // Clean green garden strips flanking the hotel on East & West ends (no sand creeping onto road side)
  addBox(gLawn, 12, 0.18, 36.0, -51.0, 0.10, -7.0);
  addBox(gLawn, 12, 0.18, 36.0, 51.0, 0.10, -7.0);

  // ---- 2. Main Palace Masses ----
  addBox(gCream, 17.6, 19.2, 22.4, 0, 9.6, 0);
  addBox(gCream, 21.8, 18.2, 19.0, -19.7, 9.1, 0);
  addBox(gCream, 21.8, 18.2, 19.0, 19.7, 9.1, 0);
  addBox(gCream, 10.4, 18.8, 22.4, -35.8, 9.4, 0);
  addBox(gCream, 11.4, 20.2, 23.0, 36.3, 10.1, 0); // slightly taller East pavilion matching Vincent's beach photo!

  for (const dirZ of [-1, 1]) {
    const ry = dirZ < 0 ? Math.PI : 0;
    const eps = dirZ * 0.05;
    addPlane(gCenterFaces, 17.6, 19.2, 0, 9.6, dirZ * 11.2 + eps, ry);
    addPlane(gWingFaces, 21.8, 18.2, -19.7, 9.1, dirZ * 9.5 + eps, ry);
    addPlane(gWingFaces, 21.8, 18.2, 19.7, 9.1, dirZ * 9.5 + eps, ry);
    addPlane(gEndFaces, 10.4, 18.8, -35.8, 9.4, dirZ * 11.2 + eps, ry);
    addPlane(gEndFaces, 11.4, 20.2, 36.3, 10.1, dirZ * 11.5 + eps, ry);
  }
  // Textured East & West short end walls (visible to cyclists approaching from either direction)
  addPlane(gWingFaces, 22.4, 18.8, -41.06, 9.4, 0, -Math.PI / 2);
  addPlane(gWingFaces, 23.0, 20.2, 42.06, 10.1, 0, Math.PI / 2);

  // ---- 3. 3D Deep Burgundy / Oxblood Red Slatted Wooden Balconies ----
  const addBalcony = (w, x, y, zFront, dirZ) => {
    const depth = 0.85;
    const zc = zFront + dirZ * (depth / 2);
    const zRail = zFront + dirZ * depth;
    addBox(gBurgundy, w + 0.12, 0.20, depth + 0.08, x, y, zc);
    const gf = new THREE.PlaneGeometry(w, 0.92);
    const uvs = gf.attributes.uv;
    const rep = Math.max(1, Math.round(w / 1.3));
    for (let i = 0; i < uvs.count; i++) uvs.setX(i, uvs.getX(i) * rep);
    if (dirZ < 0) gf.rotateY(Math.PI);
    gf.translate(x, y + 0.54, zRail);
    gBalcRail.push(gf);
    for (const s of [-1, 1]) {
      const gs = new THREE.PlaneGeometry(depth, 0.92);
      gs.rotateY(s * Math.PI / 2);
      gs.translate(x + s * (w / 2), y + 0.54, zc);
      gBalcRail.push(gs);
    }
  };

  for (const dirZ of [-1, 1]) {
    const zWing = dirZ * 9.5;
    addBalcony(21.4, -19.7, 14.3, zWing, dirZ);
    addBalcony(21.4, 19.7, 14.3, zWing, dirZ);
    for (const side of [-1, 1]) {
      const wx0 = side * 19.7;
      for (let b = 0; b < 5; b++) {
        const bx = wx0 - 10.9 + (b + 0.5) * (21.8 / 5);
        for (const fy of [5.3, 8.35, 11.4]) addBalcony(2.3, bx, fy, zWing, dirZ);
      }
    }
    const zPav = dirZ * 11.2;
    addBalcony(16.6, 0, 15.1, zPav, dirZ);
    addBalcony(16.6, 0, 12.1, zPav, dirZ);
    for (let b = 0; b < 4; b++) {
      const bx = -8.8 + (b + 0.5) * (17.6 / 4);
      addBalcony(2.5, bx, 6.1, zPav, dirZ);
      addBalcony(2.5, bx, 9.1, zPav, dirZ);
    }
    // West end pavilion
    addBalcony(9.6, -35.8, 14.8, zPav, dirZ);
    for (let b = 0; b < 2; b++) {
      const bx = -35.8 - 5.2 + (b + 0.5) * 5.2;
      for (const fy of [5.5, 8.6, 11.7]) addBalcony(2.6, bx, fy, zPav, dirZ);
    }
    // East end pavilion (slightly taller & projecting, matching Vincent's beachfront photo)
    const zEast = dirZ * 11.5;
    addBalcony(10.6, 36.3, 16.0, zEast, dirZ);
    for (let b = 0; b < 2; b++) {
      const bx = 36.3 - 5.7 + (b + 0.5) * 5.7;
      for (const fy of [6.0, 9.2, 12.5]) addBalcony(2.8, bx, fy, zEast, dirZ);
    }
  }

  // ---- 4. Forest-Green Eaves Cornice ----
  for (const dirZ of [-1, 1]) {
    addBox(gGreen, 22.0, 0.35, 0.9, -19.7, 18.2, dirZ * 9.8);
    addBox(gGreen, 22.0, 0.35, 0.9, 19.7, 18.2, dirZ * 9.8);
    addBox(gGreen, 18.2, 0.35, 0.9, 0, 19.2, dirZ * 11.5);
    addBox(gGreen, 11.0, 0.35, 0.9, -35.8, 18.8, dirZ * 11.5);
    addBox(gGreen, 12.0, 0.35, 0.9, 36.3, 20.2, dirZ * 11.8);
  }

  // ---- 5. Steep Dark Slate Roofs, Central "L'HERMITAGE" Gable, Sharp Triangular Gables & Dormers ----
  for (const side of [-1, 1]) {
    const r = makePitchedRoof(23.0, 6.8, 20.2, 1.0);
    r.translate(side * 19.7, 18.2, 0);
    gSlate.push(r);
  }
  {
    const rW = makePitchedRoof(11.6, 6.5, 23.6, 3.2);
    rW.translate(-35.8, 18.8, 0);
    gSlate.push(rW);
    const rE = makePitchedRoof(12.6, 6.8, 24.2, 3.4);
    rE.translate(36.3, 20.2, 0);
    gSlate.push(rE);
    const rC = makePitchedRoof(18.8, 6.8, 23.6, 4.2);
    rC.translate(0, 19.2, 0);
    gSlate.push(rC);
  }

  // Central Pavilion projecting "L'HERMITAGE" half-timbered upper gable (both NNW & SSE!)
  for (const dirZ of [-1, 1]) {
    addBox(gCream, 15.2, 4.6, 0.5, 0, 21.5, dirZ * 11.2);
    addPlane(gCenterGableFaces, 15.2, 4.6, 0, 21.5, dirZ * 11.5, dirZ < 0 ? Math.PI : 0);
    const cap = makePitchedRoof(15.8, 1.55, 3.0, 1.2);
    cap.translate(0, 23.75, dirZ * 10.2);
    gSlate.push(cap);
    addBox(gGreen, 15.8, 0.32, 0.5, 0, 23.85, dirZ * 11.55);
    addBox(gGreen, 0.32, 4.7, 0.5, -7.65, 21.5, dirZ * 11.45);
    addBox(gGreen, 0.32, 4.7, 0.5, 7.65, 21.5, dirZ * 11.45);
  }

  // Sharp triangular green-timbered gables (4 across intermediate wings + 2 on end pavilions, matching Vincent's beach photo!)
  const addSharpGable = (gx, yBase, halfD, wX = 5.0, hG = 5.8) => {
    const cr = makeCrossGableRoof(wX + 0.4, hG + 0.3, halfD * 2 + 1.2);
    cr.translate(gx, yBase, 0);
    gSlate.push(cr);
    for (const dirZ of [-1, 1]) {
      const tw = makeTriWall(wX, hG, dirZ * (halfD + 0.45), dirZ > 0);
      tw.translate(gx, yBase, 0);
      gTriGableFaces.push(tw);
      const slopeLen = Math.hypot(wX * 0.52, hG + 0.2);
      const ang = Math.atan2(hG + 0.2, wX * 0.52);
      addBox(gGreen, slopeLen, 0.26, 0.45, gx - wX * 0.26, yBase + hG * 0.5, dirZ * (halfD + 0.65), 0, 0, ang);
      addBox(gGreen, slopeLen, 0.26, 0.45, gx + wX * 0.26, yBase + hG * 0.5, dirZ * (halfD + 0.65), 0, 0, -ang);
    }
  };
  for (const gx of [-24.5, -14.8, 14.8, 24.5]) addSharpGable(gx, 18.3, 9.7, 4.8, 5.6);
  addSharpGable(-35.8, 18.9, 11.3, 4.8, 5.6);
  addSharpGable(36.3, 20.3, 11.6, 5.0, 5.8);

  // Crisp white-framed dormers between gables
  const addDormer = (x, y, z, w, h, d, dirZ) => {
    addBox(gCream, w, h, d, x, y + h / 2, z);
    addBox(gDarkIron, w * 0.72, h * 0.68, 0.12, x, y + h * 0.5, z + dirZ * (d / 2 + 0.03));
    addBox(gSlate, w + 0.35, 0.25, d + 0.4, x, y + h + 0.12, z + dirZ * 0.1);
  };
  for (const dirZ of [-1, 1]) {
    for (const dx of [-29.0, -19.7, -10.5, 10.5, 19.7, 29.0]) addDormer(dx, 18.7, dirZ * 8.6, 1.85, 2.0, 2.3, dirZ);
    for (const dx of [-29.0, -19.7, 19.7, 29.0]) addDormer(dx, 22.0, dirZ * 5.2, 1.55, 1.45, 2.1, dirZ);
  }
  for (const cx of [-32, -19.7, 19.7, 32]) {
    addBox(gCream, 1.25, 3.0, 1.25, cx, 24.8, 0);
    addBox(gSlate, 1.5, 0.28, 1.5, cx, 26.3, 0);
  }

  // ---- 6. Grand Columned Porte-Cochère (NNW Esplanade facade) ----
  addBox(gCream, 12.8, 1.35, 6.6, 0, 5.75, -14.4);
  addBox(gCream, 13.4, 0.38, 7.2, 0, 6.55, -14.4);
  addBox(gCream, 13.0, 0.55, 6.8, 0, 6.95, -14.4);
  for (const sx of [-5.8, -3.4, 3.4, 5.8]) {
    if (Math.abs(sx) > 4.5) {
      addBox(gCream, 1.05, 5.1, 1.05, sx, 2.55, -17.1);
      addBox(gCream, 1.25, 0.35, 1.25, sx, 0.18, -17.1);
    } else {
      addCyl(gCream, 0.38, 0.42, 5.1, 8, sx, 2.55, -17.1);
      addBox(gCream, 0.95, 0.35, 0.95, sx, 0.18, -17.1);
    }
  }
  for (const sx of [-5.8, 5.8]) addBox(gCream, 1.0, 5.1, 1.0, sx, 2.55, -11.8);

  const porteSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 1.2),
    new THREE.MeshStandardMaterial({ map: makePorteSignTexture(), roughness: 0.78 })
  );
  porteSignMesh.position.set(0, 5.78, -17.74);
  porteSignMesh.rotation.y = Math.PI;
  grp.add(porteSignMesh);

  {
    const gAwn = new THREE.CylinderGeometry(1.75, 1.75, 5.2, 8, 1, false, -Math.PI / 2, Math.PI);
    gAwn.scale(1.0, 1.0, 0.52);
    gAwn.rotateX(Math.PI / 2);
    gAwn.translate(0, 4.15, -14.0);
    gRedAwning.push(gAwn);
    addBox(gRedAwning, 3.5, 0.35, 5.2, 0, 4.0, -14.0);
  }

  // 3 Flagpoles + 3 flags
  const flagXs = [-2.2, 0, 2.2];
  for (let i = 0; i < 3; i++) addCyl(gCream, 0.04, 0.055, 4.6, 5, flagXs[i], 9.4, -17.0);
  {
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 64;
    const c = cv.getContext('2d');
    c.fillStyle = '#1b3d8a'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#1b3d8a'; c.fillRect(64, 0, 21, 64);
    c.fillStyle = '#f5f5f5'; c.fillRect(85, 0, 22, 64);
    c.fillStyle = '#cc222a'; c.fillRect(107, 0, 21, 64);
    c.fillStyle = '#b9364a'; c.fillRect(128, 0, 64, 64);
    const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace;
    const fm = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.72, side: THREE.DoubleSide });
    const fGeos = [];
    for (let i = 0; i < 3; i++) {
      const gF = new THREE.PlaneGeometry(1.5, 0.95);
      const uv = gF.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 3);
      gF.rotateY(0.28);
      gF.translate(flagXs[i] + 0.76, 10.95, -17.0);
      fGeos.push(gF);
    }
    grp.add(new THREE.Mesh(mergeGeos(fGeos), fm));
  }

  // ---- 7. Esplanade Fence, Lamp Posts & Coastal Palms (NNW side) ----
  for (const side of [-1, 1]) {
    const x0 = side > 0 ? 8.5 : -44.0;
    const x1 = side > 0 ? 44.0 : -8.5;
    const len = x1 - x0, xm = (x0 + x1) / 2;
    addBox(gDarkIron, len, 0.08, 0.08, xm, 1.35, -25.0);
    addBox(gDarkIron, len, 0.08, 0.08, xm, 0.35, -25.0);
    const nPosts = Math.round(len / 4.2);
    for (let i = 0; i <= nPosts; i++) addBox(gDarkIron, 0.12, 1.45, 0.12, x0 + (i / nPosts) * len, 0.75, -25.0);
  }
  for (const lx of [-24, -8.5, 8.5, 24]) {
    addCyl(gDarkIron, 0.06, 0.11, 3.6, 5, lx, 1.8, -23.5);
    addBox(gCream, 0.36, 0.48, 0.36, lx, 3.8, -23.5);
  }

  const palmPos = [[-32, -16.0], [-23, -17.0], [-14, -17.5], [11.5, -17.0], [17.5, -17.5], [26, -17.0], [34, -16.0]];
  for (let i = 0; i < palmPos.length; i++) {
    const [px, pz] = palmPos[i];
    const h = 2.6 + (i % 3) * 0.65;
    addCyl(gTrunk, 0.16, 0.24, h, 5, px, h / 2, pz);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + i * 0.4;
      const gLeaf = new THREE.ConeGeometry(0.75, 2.1, 4);
      gLeaf.scale(1.0, 1.0, 0.22);
      gLeaf.rotateX(Math.PI * 0.38);
      gLeaf.rotateY(a);
      gLeaf.translate(px + Math.sin(a) * 0.9, h + 0.35, pz + Math.cos(a) * 0.9);
      gPalmLeaf.push(gLeaf);
    }
  }

  // ---- 8. SEA SIDE (+Z): Outdoor Swimming Pool, Lush Hedges & Maritime Pines, Seawall & Eden Beach Terrace! ----
  // 8a. Manicured sea-facing garden lawn behind the seawall (z = +11.2 .. +26.0)
  addBox(gLawn, 86.0, 0.18, 14.5, 0, 0.16, 18.5);
  // Outdoor Swimming Pool (22m x 9.5m) on a sunlit limestone sun-deck terrace right in front of the hotel on the sea side
  // (z = +40.5 .. +50.0, unobstructed & gleaming turquoise from both the beach and aerial views!)
  const yp = gBeachRel;
  addBox(gCream, 31.0, 0.55, 15.2, 0, yp + 0.12, 45.2); // raised warm stone sun-deck
  // Crisp white pool coping rim framing the 22m x 9.5m turquoise water basin
  addBox(gWhite, 23.0, 0.14, 0.55, 0, yp + 0.44, 40.25);
  addBox(gWhite, 23.0, 0.14, 0.55, 0, yp + 0.44, 50.15);
  addBox(gWhite, 0.55, 0.14, 10.5, -11.25, yp + 0.44, 45.2);
  addBox(gWhite, 0.55, 0.14, 10.5, 11.25, yp + 0.44, 45.2);
  // Sparkling turquoise pool water plane (1 draw call!)
  const poolMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(22.0, 9.5),
    new THREE.MeshStandardMaterial({ map: makePoolWaterTexture(), roughness: 0.16, metalness: 0.14 })
  );
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.position.set(0, yp + 0.43, 45.2);
  grp.add(poolMesh);
  // Sun loungers around the pool deck (white frames + crimson beach towels!)
  for (const [lx, lz] of [
    [-13.4, 42.0], [-13.4, 45.2], [-13.4, 48.4],
    [13.4, 42.0], [13.4, 45.2], [13.4, 48.4],
    [-8.0, 51.5], [-4.0, 51.5], [4.0, 51.5], [8.0, 51.5]
  ]) {
    addBox(gWhite, 0.85, 0.25, 1.9, lx, yp + 0.48, lz);
    addBox(gRedAwning, 0.72, 0.08, 1.2, lx, yp + 0.63, lz);
  }

  // 8b. Lush green hedges & tall maritime pines framing the seafront garden (exact look of Vincent's beach photo!)
  for (const [hx, hz, hw, hh, hd] of [
    [-23, 13.5, 14, 3.2, 4.0],
    [23, 13.5, 14, 3.2, 4.0],
    [-38, 16.5, 10, 2.8, 4.5],
    [39, 16.5, 10, 2.8, 4.5],
  ]) {
    addBox(gHedge, hw, hh, hd, hx, hh / 2 + 0.15, hz);
  }
  // 8 Tall Maritime Pines (warm brown trunks + layered low-poly umbrella pine crowns)
  const pineSpecs = [
    [-44, 18, 11.5, 4.2], [-37, 21, 9.8, 3.8], [-27, 17, 9.2, 3.5], [-18, 14.5, 8.0, 3.0],
    [18, 14.5, 8.4, 3.2], [28, 18, 10.5, 4.0], [38, 20, 10.0, 3.8], [45, 17, 11.0, 4.0],
  ];
  for (const [px, pz, ph, rad] of pineSpecs) {
    addCyl(gTrunk, 0.22, 0.34, ph, 5, px, ph / 2, pz);
    const c1 = new THREE.DodecahedronGeometry(rad, 0);
    c1.scale(1.25, 0.52, 1.15);
    c1.translate(px, ph + 0.4, pz);
    gHedge.push(c1);
    const c2 = new THREE.DodecahedronGeometry(rad * 0.72, 0);
    c2.scale(1.2, 0.45, 1.1);
    c2.translate(px + 0.9, ph + 1.5, pz - 0.6);
    gHedge.push(c2);
  }

  // 8c. Low stone seawall (muret de digue en pierre) with crisp white horizontal railing along beach edge (z = +26.4)
  const wallH = Math.max(1.4, -gBeachRel + 0.55);
  addBox(gStone, 110, wallH, 0.8, 0, 0.25 - wallH / 2 + 0.3, 26.4);
  addBox(gCream, 110.2, 0.18, 0.95, 0, 0.62, 26.4); // stone coping
  // White horizontal railing above seawall
  addBox(gWhite, 108, 0.08, 0.08, 0, 1.45, 26.4);
  addBox(gWhite, 108, 0.06, 0.06, 0, 1.05, 26.4);
  for (let rx = -52; rx <= 52; rx += 4.0) addBox(gWhite, 0.08, 0.85, 0.08, rx, 1.08, 26.4);

  // 8d. Iconic Eden Beach white restaurant / beach-club terrace right on the flat La Baule sand (z = +27.5 .. +37.5)
  const yb = gBeachRel; // flat sand level right in front of seawall
  // Raised wooden/stone beach-club deck on the sand
  addBox(gStone, 66, 0.45, 9.5, 0, yb + 0.15, 31.8);
  // Central white & glass-roofed pavilion (exact match to Vincent's beachfront photo!)
  addBox(gWhite, 10.6, 3.6, 0.35, 0, yb + 2.1, 35.8); // front white frame
  addBox(gDarkIron, 3.2, 2.8, 0.42, 0, yb + 1.75, 35.82); // central dark French doors
  addBox(gGlass, 9.8, 2.8, 5.2, 0, yb + 1.75, 33.1); // glazed dining pavilion interior
  // Pitched white/glass roof over central pavilion & two flanking low-pitched white glass pavilions
  for (const [px, pw] of [[0, 11.2], [-10.5, 8.8], [10.5, 8.8]]) {
    const gr = makePitchedRoof(pw, 1.45, 6.2, 0.8);
    gr.translate(px, yb + 3.85, 33.1);
    gGlass.push(gr);
    addBox(gWhite, pw + 0.3, 0.25, 6.5, px, yb + 3.85, 33.1);
  }
  // Flanking white pergola frames extending left & right along the beach club
  for (const side of [-1, 1]) {
    const px0 = side * 24.5;
    addBox(gWhite, 18.0, 0.22, 5.6, px0, yb + 3.35, 32.8);
    for (const dx of [-8.5, -3.0, 3.0, 8.5]) {
      addBox(gWhite, 0.18, 3.1, 0.18, px0 + dx, yb + 1.8, 35.4);
      addBox(gWhite, 0.18, 3.1, 0.18, px0 + dx, yb + 1.8, 30.2);
    }
  }
  // Iconic rows of bright WHITE beach parasols + loungers right on the flat sandy beach!
  for (const px of [-36, -30, -24, -18, -12, -6.5, 6.5, 12, 18, 24, 30, 36]) {
    // Front row on flat sand in front of terrace
    addCyl(gWhite, 0.05, 0.06, 2.55, 5, px, yb + 1.25, 37.8);
    const umb = new THREE.ConeGeometry(2.35, 0.72, 6);
    umb.translate(px, yb + 2.65, 37.8);
    gWhite.push(umb);
    // Pairs of beach loungers beneath parasols
    addBox(gWhite, 0.75, 0.22, 1.8, px - 0.9, yb + 0.18, 39.2);
    addBox(gWhite, 0.75, 0.22, 1.8, px + 0.9, yb + 0.18, 39.2);
  }
  // Second row of white parasols on the terrace deck
  for (const px of [-27, -16, -8, 8, 16, 27]) {
    addCyl(gWhite, 0.05, 0.06, 2.4, 5, px, yb + 1.5, 33.8);
    const umb = new THREE.ConeGeometry(2.1, 0.65, 6);
    umb.translate(px, yb + 2.8, 33.8);
    gWhite.push(umb);
  }

  // ---- 9. Merge every material bucket into ONE mesh ----
  const addMerged = (geos, mat, cast = true, recv = true) => {
    if (!geos.length) return 0;
    const geo = mergeGeos(geos);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = recv;
    grp.add(m);
    return geo.attributes.position.count / 3;
  };

  let tris = 0;
  grp.traverse((o) => {
    if (o.isMesh && o.geometry) tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
  });

  tris += addMerged(gWingFaces, new THREE.MeshStandardMaterial({ map: makeFacadeTexture(5, false), roughness: 0.85 }), false, true);
  tris += addMerged(gCenterFaces, new THREE.MeshStandardMaterial({ map: makeFacadeTexture(4, true), roughness: 0.85 }), false, true);
  tris += addMerged(gEndFaces, new THREE.MeshStandardMaterial({ map: makeFacadeTexture(2, false), roughness: 0.85 }), false, true);
  tris += addMerged(gCenterGableFaces, new THREE.MeshStandardMaterial({ map: makeCenterGableTexture(), roughness: 0.82 }), false, true);
  tris += addMerged(gTriGableFaces, new THREE.MeshStandardMaterial({ map: makeTriGableTexture(), roughness: 0.84, side: THREE.DoubleSide }), false, true);
  tris += addMerged(gBalcRail, new THREE.MeshStandardMaterial({ map: makeBalconyRailingTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.78 }), false, false);
  tris += addMerged(gCream, new THREE.MeshStandardMaterial({ color: 0xf1ead6, roughness: 0.85 }));
  tris += addMerged(gWhite, new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.78 }), false, true);
  tris += addMerged(gGlass, new THREE.MeshStandardMaterial({ color: 0xcfe0ea, roughness: 0.25, metalness: 0.15 }), false, true);
  tris += addMerged(gSlate, new THREE.MeshStandardMaterial({ map: makeSlateTexture(), roughness: 0.78 }));
  tris += addMerged(gBurgundy, new THREE.MeshStandardMaterial({ color: 0x7b1e24, roughness: 0.76 }), false, true);
  tris += addMerged(gGreen, new THREE.MeshStandardMaterial({ color: 0x1e4a2e, roughness: 0.80 }), false, true);
  tris += addMerged(gRedAwning, new THREE.MeshStandardMaterial({ color: 0x981f28, roughness: 0.74 }), false, true);
  tris += addMerged(gDarkIron, new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.62, metalness: 0.25 }), false, false);
  tris += addMerged(gStone, new THREE.MeshStandardMaterial({ color: 0xd6cfc0, roughness: 0.92 }), false, true);
  tris += addMerged(gPaving, new THREE.MeshStandardMaterial({ map: makeEsplanadePavingTexture(), roughness: 0.90 }), false, true);
  tris += addMerged(gLawn, new THREE.MeshStandardMaterial({ color: 0x4b7c38, roughness: 0.95 }), false, true);
  tris += addMerged(gHedge, new THREE.MeshStandardMaterial({ color: 0x2c5626, roughness: 0.90 }), true, true);
  tris += addMerged(gTrunk, new THREE.MeshStandardMaterial({ color: 0x6b533b, roughness: 0.92 }), false, true);
  tris += addMerged(gPalmLeaf, new THREE.MeshStandardMaterial({ color: 0x3b6e32, roughness: 0.85 }), false, false);

  let drawCalls = 0;
  grp.traverse((o) => { if (o.isMesh) drawCalls++; });

  scene.add(grp);
  const stats = {
    x: +f.x.toFixed(1),
    y: +g.toFixed(2),
    z: +f.z.toFixed(1),
    roadMinFence: +roadMinFence.toFixed(1),
    roadMinCurb: +roadMinCurb.toFixed(1),
    drawCalls,
    tris: Math.round(tris),
  };
  if (typeof window !== 'undefined') window._hermitageStats = stats;
  console.log('[hermitage]', JSON.stringify(stats));
  return stats;
}
