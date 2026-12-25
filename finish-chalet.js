// Hero 3-story alpine finish chalet at Villard-Reculas + valley-side aerial arrival metadata.
// Low-poly, merged by material with vertex colors (~5 draw calls) — fast on Intel HD 5500 (low preset).
import * as THREE from 'three';
import { clampOutsideVillageChalets } from './chalets.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Geographic site of the finish chalet (downhill side of the finish road)
const FINISH_SITE = { lat: 45.092266, lon: 6.034288 };

function canvasTex(size, draw, rx = 2, ry = 2) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.repeat.set(rx, ry);
  return t;
}

// Subtle vertical larch-plank texture (neutral greyscale so vertex colors drive exact tones)
const larchTex = canvasTex(256, (g, S) => {
  g.fillStyle = '#dcdcdc';
  g.fillRect(0, 0, S, S);
  const plankW = 16;
  for (let x = 0; x < S; x += plankW) {
    const v = 205 + ((x * 37) % 34);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, plankW - 1, S);
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(x + plankW - 1, 0, 1, S);
    // Subtle wood grain streaks
    for (let k = 0; k < 4; k++) {
      g.fillStyle = 'rgba(0,0,0,0.05)';
      g.fillRect(x + 2 + ((k * 5 + x) % (plankW - 4)), 0, 1, S);
    }
  }
}, 3, 2);

// Subtle stucco / concrete texture (neutral greyscale for vertex colors)
const stuccoTex = canvasTex(256, (g, S) => {
  g.fillStyle = '#dedede';
  g.fillRect(0, 0, S, S);
  let s = 1337;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 650; i++) {
    const v = 200 + Math.floor(r() * 44);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * S, r() * S, 4 + r() * 14, 4 + r() * 14);
  }
}, 3, 3);

// Standing-seam charcoal metal roof texture (bac acier)
const seamRoofTex = canvasTex(256, (g, S) => {
  g.fillStyle = '#c8ccd2';
  g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 24) {
    g.fillStyle = '#d4d8de';
    g.fillRect(x, 0, 21, S);
    g.fillStyle = '#8b9098';
    g.fillRect(x + 21, 0, 2, S);
    g.fillStyle = '#f0f3f8';
    g.fillRect(x + 23, 0, 1, S);
  }
}, 4, 3);

function paintGeom(g, hex) {
  if (g.index) g = g.toNonIndexed();
  const col = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function addBox(arr, w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  arr.push(paintGeom(g, hex));
}

function addGableTri(arr, width, height, depth, x, y, z, hex) {
  const sh = new THREE.Shape();
  sh.moveTo(-width / 2, 0);
  sh.lineTo(width / 2, 0);
  sh.lineTo(0, height);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, steps: 1 });
  g.translate(x, y, z - depth / 2);
  // Ensure non-indexed compatibility with BoxGeometry before merge
  const ni = g.index ? g.toNonIndexed() : g;
  arr.push(paintGeom(ni, hex));
}

function addWindow(parts, x, y, z, w, h, {
  face = 'front', // 'front' (+Z), 'back' (-Z), 'east' (+X), 'west' (-X)
  shutterLeft = false,
  shutterRight = false,
  mullions = true,
  frameHex = 0xe8d5b0,
  shutterHex = 0xe5ae46,
  glassHex = 0x527494,
} = {}) {
  const t = 0.08;
  const f = 0.09;
  if (face === 'front' || face === 'back') {
    const s = face === 'front' ? 1 : -1;
    // Outer wooden frame
    addBox(parts.wood, w + f * 2, h + f * 2, t, x, y, z + s * 0.03, frameHex);
    // Glass pane
    addBox(parts.glass, w, h, 0.05, x, y, z + s * 0.06, glassHex);
    if (mullions) {
      addBox(parts.wood, 0.04, h, 0.04, x, y, z + s * 0.085, frameHex);
      addBox(parts.wood, w, 0.04, 0.04, x, y, z + s * 0.085, frameHex);
    }
    const sw = Math.min(0.55, w * 0.58);
    if (shutterLeft) {
      addBox(parts.wood, sw, h + 0.06, 0.06, x - w / 2 - f - sw / 2 - 0.02, y, z + s * 0.06, shutterHex);
      addBox(parts.wood, sw - 0.06, 0.06, 0.08, x - w / 2 - f - sw / 2 - 0.02, y + h * 0.3, z + s * 0.07, 0xc99232);
      addBox(parts.wood, sw - 0.06, 0.06, 0.08, x - w / 2 - f - sw / 2 - 0.02, y - h * 0.3, z + s * 0.07, 0xc99232);
    }
    if (shutterRight) {
      addBox(parts.wood, sw, h + 0.06, 0.06, x + w / 2 + f + sw / 2 + 0.02, y, z + s * 0.06, shutterHex);
      addBox(parts.wood, sw - 0.06, 0.06, 0.08, x + w / 2 + f + sw / 2 + 0.02, y + h * 0.3, z + s * 0.07, 0xc99232);
      addBox(parts.wood, sw - 0.06, 0.06, 0.08, x + w / 2 + f + sw / 2 + 0.02, y - h * 0.3, z + s * 0.07, 0xc99232);
    }
  } else {
    const s = face === 'east' ? 1 : -1;
    addBox(parts.wood, t, h + f * 2, w + f * 2, x + s * 0.03, y, z, frameHex);
    addBox(parts.glass, 0.05, h, w, x + s * 0.06, y, z, glassHex);
    if (mullions) {
      addBox(parts.wood, 0.04, h, 0.04, x + s * 0.085, y, z, frameHex);
      addBox(parts.wood, 0.04, 0.04, w, x + s * 0.085, y, z, frameHex);
    }
  }
}

function addBalcony(parts, x0, x1, yDeck, zWall, depth, {
  wrapEast = 0,
  brackets = 3,
  woodHex = 0xc98a4a,
  railHex = 0xbe8246,
  bracketHex = 0xa86c34,
} = {}) {
  const bw = x1 - x0;
  const cx = (x0 + x1) / 2;
  const zFront = zWall + depth;
  // Main deck slab + front fascia beam
  addBox(parts.wood, bw + wrapEast, 0.16, depth, cx + wrapEast / 2, yDeck, zWall + depth / 2, woodHex);
  addBox(parts.wood, bw + wrapEast + 0.1, 0.22, 0.14, cx + wrapEast / 2, yDeck - 0.06, zFront - 0.05, bracketHex);

  // Heavy diagonal timber brackets underneath
  for (let i = 0; i < brackets; i++) {
    const bx = x0 + 0.65 + (i / Math.max(1, brackets - 1)) * (bw - 1.3);
    // Horizontal corbel beam
    addBox(parts.wood, 0.18, 0.20, depth + 0.15, bx, yDeck - 0.18, zWall + depth / 2, bracketHex);
    // Diagonal strut bracing down into the facade wall
    addBox(parts.wood, 0.16, 1.35, 0.16, bx, yDeck - 0.68, zWall + depth * 0.42, bracketHex, -0.72, 0, 0);
  }

  // Railing posts, top/bottom rails & vertical balusters (front)
  const rH = 1.02;
  const yRailMid = yDeck + 0.08 + rH / 2;
  addBox(parts.wood, bw + wrapEast + 0.08, 0.09, 0.12, cx + wrapEast / 2, yDeck + 0.08 + rH, zFront - 0.06, railHex);
  addBox(parts.wood, bw + wrapEast + 0.04, 0.07, 0.09, cx + wrapEast / 2, yDeck + 0.20, zFront - 0.06, railHex);
  // Corner & intermediate heavy posts
  for (let i = 0; i <= brackets; i++) {
    const px = x0 + (i / brackets) * (bw + wrapEast);
    addBox(parts.wood, 0.11, rH + 0.08, 0.11, px, yRailMid, zFront - 0.06, bracketHex);
  }
  // Vertical balusters
  for (let px = x0 + 0.22; px < x1 + wrapEast - 0.14; px += 0.22) {
    addBox(parts.wood, 0.045, rH - 0.14, 0.045, px, yRailMid + 0.02, zFront - 0.06, railHex);
  }
  // Left side railing
  addBox(parts.wood, 0.10, 0.09, depth, x0 + 0.05, yDeck + 0.08 + rH, zWall + depth / 2, railHex);
  addBox(parts.wood, 0.08, 0.07, depth, x0 + 0.05, yDeck + 0.20, zWall + depth / 2, railHex);
  for (let pz = zWall + 0.22; pz < zFront - 0.15; pz += 0.24) {
    addBox(parts.wood, 0.045, rH - 0.14, 0.045, x0 + 0.05, yRailMid + 0.02, pz, railHex);
  }
  // Right side railing (including wrap-around if present)
  const rDepth = depth + (wrapEast > 0 ? 1.8 : 0);
  const rX = x1 + wrapEast - 0.05;
  addBox(parts.wood, 0.10, 0.09, rDepth, rX, yDeck + 0.08 + rH, zFront - rDepth / 2, railHex);
  addBox(parts.wood, 0.08, 0.07, rDepth, rX, yDeck + 0.20, zFront - rDepth / 2, railHex);
  for (let pz = zFront - rDepth + 0.22; pz < zFront - 0.15; pz += 0.24) {
    addBox(parts.wood, 0.045, rH - 0.14, 0.045, rX, yRailMid + 0.02, pz, railHex);
  }
  if (wrapEast > 0) {
    addBox(parts.wood, wrapEast + 0.2, 0.16, 1.8, x1 + wrapEast / 2, yDeck, zWall - 0.9, woodHex);
  }
}

function addSpruce(arr, x, yBase, z, height = 11.5, radius = 2.4) {
  // Trunk
  const trunk = new THREE.CylinderGeometry(0.14, 0.28, height * 0.45, 6);
  trunk.translate(x, yBase + height * 0.225, z);
  arr.push(paintGeom(trunk.toNonIndexed(), 0x563c27));
  // 5 layered spruce foliage tiers
  const tiers = [
    [0.24, 0.34, 1.00, 0x264b2c],
    [0.40, 0.32, 0.84, 0x2c5632],
    [0.56, 0.29, 0.66, 0x316037],
    [0.72, 0.25, 0.48, 0x37693d],
    [0.86, 0.22, 0.28, 0x3f7344],
  ];
  for (const [yFrac, hFrac, rFrac, col] of tiers) {
    const c = new THREE.ConeGeometry(radius * rFrac, height * hFrac, 7);
    c.translate(x, yBase + height * (yFrac + hFrac * 0.45), z);
    arr.push(paintGeom(c.toNonIndexed(), col));
  }
}

function buildChaletGeometries() {
  const parts = { wood: [], masonry: [], roof: [], glass: [], trees: [] };

  // Local coordinates:
  //   y = 0.0   => road-level concrete parking forecourt
  //   z = -5.6  => north (road-facing) gable wall
  //   z = +5.6  => south (valley-facing) 3-story hero facade
  //   x = -5.3..+5.3 => width = 10.6 m (-X = west/left from valley, +X = east/right from valley)
  const W = 10.6;
  const D = 11.2;
  const halfW = W / 2;
  const halfD = D / 2;

  const STUCCO = 0xcbb38b;
  const STUCCO_DARK = 0xb59c74;
  const CONCRETE = 0xb7b1a6;
  const LARCH = 0xd08b46;
  const LARCH_WARM = 0xc6803d;
  const TIMBER_DARK = 0x9b622e;
  const ROOF_DARK = 0x2d323a;
  const SOLAR = 0x152033;
  const CHIMNEY = 0xebe6dd;

  // ------------------------------------------------------------------ 1. Bottom plinth (warm sand/beige stucco)
  // Deep foundation skirt so the chalet sits solidly into the steep alpine hillside with zero floating
  addBox(parts.masonry, W + 0.2, 4.2, D + 0.2, 0, -10.3, 0, STUCCO_DARK);
  // Visible stucco ground level (-8.2 to -5.2)
  addBox(parts.masonry, W, 3.0, D, 0, -6.7, 0, STUCCO);

  // Ground-level valley facade openings (+Z) with golden-yellow wooden shutters
  addWindow(parts, -3.45, -6.55, halfD, 0.72, 0.72, { shutterLeft: true, mullions: false });
  // Glazed terrace door + tall golden shutter on left
  addBox(parts.wood, 1.18, 2.34, 0.10, -1.15, -7.02, halfD + 0.03, 0xe8d5b0);
  addBox(parts.glass, 0.96, 2.12, 0.05, -1.15, -7.02, halfD + 0.06, 0x527494);
  addBox(parts.wood, 0.04, 2.12, 0.04, -1.15, -7.02, halfD + 0.085, 0xe8d5b0);
  addBox(parts.wood, 0.96, 0.04, 0.04, -1.15, -6.55, halfD + 0.085, 0xe8d5b0);
  addBox(parts.wood, 0.96, 0.04, 0.04, -1.15, -7.45, halfD + 0.085, 0xe8d5b0);
  addBox(parts.wood, 0.72, 2.25, 0.06, -2.08, -7.02, halfD + 0.06, 0xe5ae46);
  // Right square window + golden shutter on left
  addWindow(parts, 1.35, -6.75, halfD, 0.85, 0.95, { shutterLeft: true });

  // ------------------------------------------------------------------ 2. Middle floor (warm honey-orange larch)
  addBox(parts.wood, W + 0.06, 2.95, D + 0.06, 0, -3.72, 0, LARCH);
  // Subtle horizontal floor band trim
  addBox(parts.wood, W + 0.18, 0.14, D + 0.18, 0, -5.18, 0, TIMBER_DARK);

  // Left half middle-floor windows (2 small square windows)
  addWindow(parts, -3.65, -3.65, halfD, 0.88, 0.98, { mullions: true });
  addWindow(parts, -1.80, -3.65, halfD, 0.88, 0.98, { mullions: true });

  // Right half middle-floor windows behind lower-right balcony (with golden shutters!)
  addWindow(parts, 1.10, -3.65, halfD, 0.86, 1.18, { shutterRight: true });
  addWindow(parts, 3.25, -3.65, halfD, 0.86, 1.18, { shutterRight: true });

  // Lower-right cantilevered wooden balcony (+X half, wrapping slightly onto +X flank)
  addBalcony(parts, -0.35, halfW, -5.10, halfD, 1.55, { wrapEast: 0.45, brackets: 3 });

  // Right-side (+X) wooden terrace over beige stucco retaining wall
  const terX0 = halfW, terX1 = halfW + 5.8;
  const terZ0 = -1.6, terZ1 = 3.8;
  const terW = terX1 - terX0, terD = terZ1 - terZ0;
  const terCX = (terX0 + terX1) / 2, terCZ = (terZ0 + terZ1) / 2;
  // Retaining wall under terrace
  addBox(parts.masonry, terW, 6.2, terD, terCX, -7.2, terCZ, STUCCO);
  // Wooden terrace deck + joists
  addBox(parts.wood, terW + 0.2, 0.18, terD + 0.2, terCX, -4.02, terCZ, LARCH_WARM);
  for (let tx = terX0 + 0.5; tx <= terX1 - 0.3; tx += 1.1) {
    addBox(parts.wood, 0.14, 0.22, terD + 0.3, tx, -4.22, terCZ, TIMBER_DARK);
  }
  // Terrace railing along valley edge (+Z) and outer east edge (+X)
  addBox(parts.wood, terW, 0.09, 0.10, terCX, -2.95, terZ1, 0xbe8246);
  addBox(parts.wood, terW, 0.07, 0.08, terCX, -3.45, terZ1, 0xbe8246);
  for (let tx = terX0 + 0.2; tx <= terX1; tx += 0.95) {
    addBox(parts.wood, 0.10, 1.05, 0.10, tx, -3.45, terZ1, TIMBER_DARK);
  }
  // Vertical wooden privacy wall behind terrace (connecting up to road retaining wall)
  addBox(parts.wood, terW, 2.2, 0.14, terCX, -2.85, terZ0, LARCH_WARM);

  // ------------------------------------------------------------------ 3. Upper floor & Double-tiered grand gable
  // Upper wall band (-2.25 to +0.45)
  addBox(parts.wood, W + 0.06, 2.75, D + 0.06, 0, -0.88, 0, LARCH);
  // Main rear full-width gable triangle (eaves at y = +0.45, ridge at y = +4.45 => H = 4.0 m)
  const mainEaveY = 0.45;
  const mainRidgeH = 4.0;
  const mainRidgeY = mainEaveY + mainRidgeH; // +4.45 m above road!
  addGableTri(parts.wood, W + 0.04, mainRidgeH, D, 0, mainEaveY, 0, LARCH);

  // Upper-left cantilevered wooden balcony (under the projecting front gable!)
  addBalcony(parts, -halfW - 0.05, -0.15, -2.22, halfD, 1.65, { brackets: 3 });

  // Recessed glazed balcony doors behind upper-left balcony
  addBox(parts.wood, 2.75, 2.15, 0.10, -2.45, -1.05, halfD + 0.03, 0xe8d5b0);
  addBox(parts.glass, 1.15, 1.92, 0.05, -3.12, -1.05, halfD + 0.06, 0x4b6c8c);
  addBox(parts.glass, 1.15, 1.92, 0.05, -1.78, -1.05, halfD + 0.06, 0x4b6c8c);

  // Upper-right panoramic windows (2 tall vertical + 2 clerestory above + 2 tiny attic windows!)
  addWindow(parts, 1.25, -0.58, halfD, 1.05, 1.78, { mullions: false });
  addWindow(parts, 3.05, -0.58, halfD, 1.05, 1.78, { mullions: false });
  // 2 small clerestory windows above left panoramic window
  addWindow(parts, 0.72, 0.92, halfD, 0.62, 0.76, { mullions: false });
  addWindow(parts, 1.52, 0.92, halfD, 0.62, 0.76, { mullions: false });
  // 2 tiny attic windows on the upper main gable
  addWindow(parts, 1.85, 2.38, halfD, 0.56, 0.64, { mullions: false });
  addWindow(parts, 2.82, 1.82, halfD, 0.56, 0.64, { mullions: false });

  // ------------------------------------------------------------------ 4. Double-tiered Roof (Main + Projecting Front Gable)
  const roofPitch = Math.atan2(mainRidgeH, halfW); // ~37°
  const eaveOverX = 1.45;
  const slopeLen = (halfW + eaveOverX) / Math.cos(roofPitch);
  const roofThick = 0.24;

  // Main roof slopes (spanning z = -halfD - 1.3 to +halfD + 0.6)
  const mainRoofZ0 = -halfD - 1.35;
  const mainRoofZ1 = halfD + 0.65;
  const mainRoofLenZ = mainRoofZ1 - mainRoofZ0;
  const mainRoofCZ = (mainRoofZ0 + mainRoofZ1) / 2;
  for (const side of [-1, 1]) {
    // Charcoal standing-seam roof slab
    const g = new THREE.BoxGeometry(slopeLen, roofThick, mainRoofLenZ);
    g.rotateZ(-side * roofPitch);
    g.translate(
      side * (slopeLen / 2) * Math.cos(roofPitch),
      mainRidgeY - (slopeLen / 2) * Math.sin(roofPitch) + 0.08,
      mainRoofCZ
    );
    parts.roof.push(paintGeom(g, ROOF_DARK));

    // Warm timber fascia & soffit underside visible under eaves
    const uf = new THREE.BoxGeometry(slopeLen - 0.1, 0.10, mainRoofLenZ - 0.06);
    uf.rotateZ(-side * roofPitch);
    uf.translate(
      side * (slopeLen / 2) * Math.cos(roofPitch),
      mainRidgeY - (slopeLen / 2) * Math.sin(roofPitch) - 0.08,
      mainRoofCZ
    );
    parts.wood.push(paintGeom(uf, LARCH_WARM));
  }
  // Ridge beam + cap
  addBox(parts.roof, 0.36, 0.20, mainRoofLenZ + 0.06, 0, mainRidgeY + 0.14, mainRoofCZ, ROOF_DARK);

  // Projecting lower front gable roof on the valley side (signature double-tiered silhouette!)
  const frontPeakY = mainRidgeY - 1.35; // +3.10 m
  const frontSlopeLen = (halfW + 1.55) / Math.cos(roofPitch);
  const frontZ0 = halfD - 0.2;
  const frontZ1 = halfD + 2.35; // shelters the upper-left balcony completely!
  const frontLenZ = frontZ1 - frontZ0;
  const frontCZ = (frontZ0 + frontZ1) / 2;
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(frontSlopeLen, 0.22, frontLenZ);
    g.rotateZ(-side * roofPitch);
    g.translate(
      side * (frontSlopeLen / 2) * Math.cos(roofPitch),
      frontPeakY - (frontSlopeLen / 2) * Math.sin(roofPitch) + 0.06,
      frontCZ
    );
    parts.roof.push(paintGeom(g, ROOF_DARK));

    // Exposed pale-timber bargeboard on the front edge (+Z)
    const fb = new THREE.BoxGeometry(frontSlopeLen, 0.24, 0.16);
    fb.rotateZ(-side * roofPitch);
    fb.translate(
      side * (frontSlopeLen / 2) * Math.cos(roofPitch),
      frontPeakY - (frontSlopeLen / 2) * Math.sin(roofPitch) - 0.04,
      frontZ1 - 0.06
    );
    parts.wood.push(paintGeom(fb, 0xe0aa66));
  }
  addBox(parts.roof, 0.32, 0.18, frontLenZ + 0.04, 0, frontPeakY + 0.10, frontCZ, ROOF_DARK);

  // Heavy exposed timber king-post + triangular truss under the front gable eave (visible in chalet-3 & chalet-4)
  addBox(parts.wood, 0.24, 3.6, 0.24, -0.15, 1.15, frontZ1 - 0.35, TIMBER_DARK);
  addBox(parts.wood, 4.8, 0.24, 0.24, -2.55, 0.35, frontZ1 - 0.35, TIMBER_DARK);
  addBox(parts.wood, 2.5, 0.20, 0.20, -1.45, 1.35, frontZ1 - 0.35, TIMBER_DARK, 0, 0, 0.62);
  // Exposed timber purlin ends (pannes) sticking out under both gables
  for (const side of [-1, 1]) {
    for (const frac of [0.35, 0.72]) {
      const px = side * halfW * frac;
      const py = frontPeakY - Math.abs(px) * Math.tan(roofPitch) - 0.22;
      addBox(parts.wood, 0.22, 0.26, frontLenZ + 0.2, px, py, frontCZ, TIMBER_DARK);
      const pyMain = mainRidgeY - Math.abs(px) * Math.tan(roofPitch) - 0.22;
      addBox(parts.wood, 0.22, 0.26, 1.8, px, pyMain, mainRoofZ0 + 0.85, TIMBER_DARK);
    }
  }

  // Dark solar panel array mounted on the upper +X (East / road-left) roof slope
  const spW = 2.65, spZ = 8.4;
  const spDist = 1.85; // distance down-slope from ridge
  const spX = spDist * Math.cos(roofPitch);
  const spY = mainRidgeY - spDist * Math.sin(roofPitch) + 0.24;
  const spG = new THREE.BoxGeometry(spW, 0.08, spZ);
  spG.rotateZ(-roofPitch);
  spG.translate(spX, spY, -0.35);
  parts.roof.push(paintGeom(spG, SOLAR));

  // Long shed dormer (chien-assis) on the lower +X roof slope (chalet-1)
  const dormZ0 = -3.4, dormZ1 = 2.2;
  const dormLenZ = dormZ1 - dormZ0;
  const dormCZ = (dormZ0 + dormZ1) / 2;
  const dormX = 3.15;
  const dormYBase = 1.48;
  const dormH = 1.55;
  // Dormer front timber wall & cheeks
  addBox(parts.wood, 2.5, dormH, dormLenZ, dormX - 1.15, dormYBase + dormH / 2, dormCZ, LARCH);
  // 2 small wooden dormer windows facing +X
  addWindow(parts, dormX + 0.12, dormYBase + 0.78, dormCZ - 1.35, 0.82, 0.92, { face: 'east' });
  addWindow(parts, dormX + 0.12, dormYBase + 0.78, dormCZ + 1.35, 0.82, 0.92, { face: 'east' });
  // Dormer shed roof (gently sloped charcoal metal) + exposed rafter tails
  const dormRoof = new THREE.BoxGeometry(3.2, 0.16, dormLenZ + 0.55);
  dormRoof.rotateZ(-0.14);
  dormRoof.translate(dormX - 1.15, dormYBase + dormH + 0.16, dormCZ);
  parts.roof.push(paintGeom(dormRoof, ROOF_DARK));
  for (let rz = dormZ0 - 0.1; rz <= dormZ1 + 0.1; rz += 0.65) {
    addBox(parts.wood, 0.55, 0.14, 0.11, dormX + 0.35, dormYBase + dormH - 0.04, rz, LARCH_WARM);
  }

  // White rectangular chimney near the ridge (chalet-1 & chalet-3)
  addBox(parts.masonry, 0.68, 1.55, 0.68, -0.45, mainRidgeY + 0.65, -0.95, CHIMNEY);
  addBox(parts.roof, 0.82, 0.10, 0.82, -0.45, mainRidgeY + 1.46, -0.95, 0x454a52);

  // ------------------------------------------------------------------ 5. Road-level North Gable & Concrete Parking Forecourt
  // Wide double vertical-plank timber doors on north gable (-Z, flush with road deck y=0)
  addBox(parts.wood, 3.65, 2.55, 0.14, 0.0, 1.28, -halfD - 0.05, 0xb67638);
  addBox(parts.wood, 3.85, 0.22, 0.22, 0.0, 2.62, -halfD - 0.08, TIMBER_DARK);
  addBox(parts.wood, 0.10, 2.55, 0.18, 0.0, 1.28, -halfD - 0.07, TIMBER_DARK); // center door seam
  // Small window to the right of the double doors (when viewed from road => -X side)
  addWindow(parts, -3.15, 1.38, -halfD, 0.68, 0.82, { face: 'back', mullions: false });
  // Heavy diagonal roof eave brackets on north gable
  for (const sx of [-1, 1]) {
    addBox(parts.wood, 0.20, 1.2, 0.20, sx * 3.8, 0.95, -halfD - 0.45, TIMBER_DARK, 0, 0, -sx * 0.65);
  }

  // Concrete parking forecourt slab flush with road (y = -0.04, z = -halfD to -halfD - 6.0)
  const deckD = 6.0;
  const deckW = W + 1.4;
  const deckCZ = -halfD - deckD / 2;
  addBox(parts.masonry, deckW, 0.32, deckD, 0, -0.18, deckCZ, CONCRETE);
  // Retaining wall under concrete deck so it never floats on the slope
  addBox(parts.masonry, deckW - 0.3, 5.2, deckD - 0.3, 0, -2.92, deckCZ, STUCCO_DARK);

  // Vertical-slat natural wood railing along the East (+X) and West (-X) edges of the parking forecourt
  const railY = 0.02;
  const railH = 1.05;
  for (const sx of [-1, 1]) {
    const rx = sx * (deckW / 2 - 0.12);
    addBox(parts.wood, 0.10, 0.09, deckD - 0.2, rx, railY + railH, deckCZ, 0xd49a56);
    addBox(parts.wood, 0.08, 0.08, deckD - 0.2, rx, railY + 0.18, deckCZ, 0xd49a56);
    for (let rz = -halfD - 0.25; rz >= -halfD - deckD + 0.25; rz -= 0.28) {
      const heavy = Math.abs((rz + halfD) % 1.4) < 0.2;
      addBox(parts.wood, heavy ? 0.11 : 0.055, railH, heavy ? 0.11 : 0.055, rx, railY + railH / 2, rz, heavy ? TIMBER_DARK : 0xd49a56);
    }
  }

  // Weathered horizontal-slat wooden street fence extending along the road edge just past the parking deck
  const fenceZ = -halfD - deckD + 0.18;
  for (const [fx0, fx1] of [[-deckW / 2 - 7.5, -deckW / 2], [deckW / 2, deckW / 2 + 7.0]]) {
    const fw = fx1 - fx0, fcx = (fx0 + fx1) / 2;
    for (const fy of [0.28, 0.56, 0.84, 1.08]) {
      addBox(parts.wood, fw, 0.12, 0.05, fcx, fy, fenceZ, 0xa89278);
    }
    for (let px = fx0 + 0.1; px <= fx1 + 0.01; px += 2.2) {
      addBox(parts.wood, 0.12, 1.20, 0.12, px, 0.60, fenceZ, 0x87745e);
    }
  }

  // ------------------------------------------------------------------ 6. 2 Alpine spruces flanking the chalet (chalet-1 & chalet-3)
  addSpruce(parts.trees, halfW + 7.4, -6.8, 4.2, 10.6, 2.2);
  addSpruce(parts.trees, -halfW - 7.0, -7.6, 6.0, 12.4, 2.4);

  const merged = {};
  for (const key of Object.keys(parts)) {
    if (parts[key].length) {
      merged[key] = mergeGeometries(parts[key], false);
    }
  }
  return merged;
}

function toLocal(lat, lon, origin) {
  const R = 6371000;
  const k = Math.cos((origin.lat0 * Math.PI) / 180);
  return {
    x: ((lon - origin.lon0) * Math.PI / 180) * R * k,
    z: -((lat - origin.lat0) * Math.PI / 180) * R
  };
}

export function addFinishChalet(scene, track, terrain) {
  const pts = track.pts;
  const end = pts[pts.length - 1];
  const prev = pts[Math.max(0, pts.length - 12)];
  const dirX = end.x - prev.x, dirZ = end.z - prev.z;
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  const fx = dirX / dirLen, fz = dirZ / dirLen;

  const site = toLocal(FINISH_SITE.lat, FINISH_SITE.lon, track.origin);
  // Downhill direction perpendicular to the road toward the valley (right side when riding into finish)
  let sx = -fz, sz = fx;
  // Make sure (sx, sz) points toward the geographic chalet site
  if (sx * (site.x - end.x) + sz * (site.z - end.z) < 0) { sx = -sx; sz = -sz; }

  // Place chalet center 14.8 m off road centerline so:
  //   - parking forecourt (-Z = -5.6..-11.6) connects flush with road edge at 3.2 m from centerline
  //   - 3-story valley facade (+Z = +5.6) stands 20.4 m downhill overlooking the valley
  const offset = 14.8;
  const cx = end.x + sx * offset;
  const cz = end.z + sz * offset;

  // Local +Z points in (sx, sz) = valley direction; Local -Z points back to road!
  // With rotation.y = rot: local (0, 0, 1) maps to (sin(rot), 0, cos(rot)).
  const rot = Math.atan2(sx, sz);

  // Road deck height = road surface elevation at the finish
  const roadGroundY = Math.max(end.y, terrain.heightAt(end.x, end.z));
  const cy = roadGroundY + 0.36;

  const geoms = buildChaletGeometries();
  const mats = {
    wood: new THREE.MeshStandardMaterial({ map: larchTex, vertexColors: true, roughness: 0.84 }),
    masonry: new THREE.MeshStandardMaterial({ map: stuccoTex, vertexColors: true, roughness: 0.92 }),
    roof: new THREE.MeshStandardMaterial({ map: seamRoofTex, vertexColors: true, roughness: 0.62, metalness: 0.22 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.38 }),
    trees: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90 }),
  };

  const group = new THREE.Group();
  group.position.set(cx, cy, cz);
  group.rotation.y = rot;
  for (const key of Object.keys(geoms)) {
    const mesh = new THREE.Mesh(geoms[key], mats[key]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  scene.add(group);

  if (terrain.houses) terrain.houses.push({ x: cx, z: cz, r: 22 });

  // Build home arrival descriptor compatible with createArrival() in normandy-maregirouette.js
  // Local (lx, lz) -> world (x, z) using group transform
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const local = (lx, lz) => ({
    x: cx + lx * cosR + lz * sinR,
    z: cz - lx * sinR + lz * cosR,
  });
  // Reference height for arrival keyframes: chalet deck height (cy) rather than steep valley floor,
  // so camera elevation stays smooth and reliably frames the 3-story valley facade & village behind it.
  // Finish road point in chalet-local axes, so the opening shot stays behind the rider.
  const endDx = end.x - cx, endDz = end.z - cz;
  const endLx = endDx * cosR - endDz * sinR;
  const endLz = endDx * sinR + endDz * cosR;
  const prevDx = prev.x - cx, prevDz = prev.z - cz;
  let ax = endLx - (prevDx * cosR - prevDz * sinR);
  let az = endLz - (prevDx * sinR + prevDz * cosR);
  const al = Math.hypot(ax, az) || 1;
  ax /= al; az /= al;
  const roadL = Math.hypot(endLx, endLz) || 1;
  const ox = endLx / roadL, oz = endLz / roadL; // from the chalet toward the finish road
  const home = {
    x: cx, y: cy, z: cz, rot,
    hasIntro: false,
    finishDist: track.length,
    arrivalTitle: 'Welcome to Villard-Reculas',
    arrivalSub: 'Finish · Villard-Reculas (1,495 m)',
    arrivalDuration: 9,
    local,
    groundAt: (lx, lz) => {
      const p = local(lx, lz);
      return Math.max(cy - 6.0, terrain.heightAt(p.x, p.z));
    },
    // [t (scaled to 7s base), [lx, dyAboveGroundAt, lz], [lookLx, lookDy, lookLz]]
    // Open on the rider, then pull back on the road side and around the valley flank.
    // Every key stays outside the chalet; the path is linear so it cannot cut a corner through the roof.
    arrivalKeys: [
    [1.15, [endLx - ax * 11 + ox * 1.6, 3.7, endLz - az * 11 + oz * 1.6], [endLx, 1.45, endLz]],
    [2.5, [endLx - ax * 16 + ox * 7.5, 8.4, endLz - az * 16 + oz * 7.5], [endLx * 0.35, 2.6, endLz * 0.35]],
    [4.0, [-22, 11.2, 6], [0, 3.1, 0]],
    [5.5, [-18, 12.0, 22], [0.2, 3.4, 1]],
    [7.0, [-12, 12.6, 34], [0.4, 3.5, 0]],
  ],
    cutArrival: true,
    linearArrival: true,
  };
  terrain.home = home;

  // Camera keep-out: body, eaves, terrace and roof. Local axes match the mesh.
  home.clampCamera = (pos) => {
    clampOutsideFinishChalet(pos, { x: cx, y: cy, z: cz, rot }, 1.85);
    if (typeof window !== 'undefined') clampOutsideVillageChalets(pos, window._villageChalets, 2.15);
  };

  console.log(`Finish chalet built (3-story Oisans hero, 5 draw calls) at (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${cz.toFixed(1)})`);
  return { x: cx, y: cy, z: cz, rot, home };
}

// Body ±5.3 / ±5.6, terrace to +11.1, front roof to +7.95, parking deck to z=-11.6, ridge and chimney to ~+6.0.
const FINISH_KEEP = { minX: -9.1, maxX: 13.3, minZ: -13.0, maxZ: 9.15, minY: -11.2, maxY: 7.15 };

export function finishChaletInside(pos, chalet, pad = 1.15) {
  if (!pos || !chalet) return false;
  const cosR = Math.cos(chalet.rot), sinR = Math.sin(chalet.rot);
  const dx = pos.x - chalet.x, dz = pos.z - chalet.z;
  const lx = dx * cosR - dz * sinR;
  const lz = dx * sinR + dz * cosR;
  const ly = pos.y - chalet.y;
  const minX = FINISH_KEEP.minX - pad, maxX = FINISH_KEEP.maxX + pad;
  const minZ = FINISH_KEEP.minZ - pad, maxZ = FINISH_KEEP.maxZ + pad;
  const minY = FINISH_KEEP.minY, maxY = FINISH_KEEP.maxY + pad;
  return lx > minX && lx < maxX && lz > minZ && lz < maxZ && ly > minY && ly < maxY;
}

// Push a camera position out of the finish-chalet volume (same role as the ground floor).
export function clampOutsideFinishChalet(pos, chalet, pad = 1.15) {
  if (!pos || !chalet) return pos;
  const cosR = Math.cos(chalet.rot), sinR = Math.sin(chalet.rot);
  const dx = pos.x - chalet.x, dz = pos.z - chalet.z;
  let lx = dx * cosR - dz * sinR;
  let lz = dx * sinR + dz * cosR;
  let ly = pos.y - chalet.y;
  // Body, eaves, terrace (+X to 11.1), roof overhang, and the volume under the roof.
  const minX = FINISH_KEEP.minX - pad, maxX = FINISH_KEEP.maxX + pad;
  const minZ = FINISH_KEEP.minZ - pad, maxZ = FINISH_KEEP.maxZ + pad;
  const minY = FINISH_KEEP.minY, maxY = FINISH_KEEP.maxY + pad;
  if (lx <= minX || lx >= maxX || lz <= minZ || lz >= maxZ || ly <= minY || ly >= maxY) return pos;
  // Leave sideways. Rising onto the roof still puts the camera inside the silhouette.
  const exits = [
    { d: lx - minX, apply: () => { lx = minX; } },
    { d: maxX - lx, apply: () => { lx = maxX; } },
    { d: lz - minZ, apply: () => { lz = minZ; } },
    { d: maxZ - lz, apply: () => { lz = maxZ; } },
  ];
  exits.sort((a, b) => a.d - b.d);
  exits[0].apply();
  pos.x = chalet.x + lx * cosR + lz * sinR;
  pos.z = chalet.z - lx * sinR + lz * cosR;
  pos.y = chalet.y + ly;
  return pos;
}
