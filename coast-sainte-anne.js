import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Geometry merge helper (merges an array of non-indexed BufferGeometries)
// ---------------------------------------------------------------------------
function mergeGeos(geos) {
  let totalVerts = 0;
  const list = geos.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.uv) {
      const cnt = ng.attributes.position.count;
      ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    totalVerts += ng.attributes.position.count;
    return ng;
  });
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  let off = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, off * 3);
    norm.set(g.attributes.normal.array, off * 3);
    uv.set(g.attributes.uv.array, off * 2);
    off += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

// Compute box-projected world/local UVs (1 UV unit = tileSize meters) so granite & slate never stretch
function applyBoxUV(geo, tileU = 3.2, tileV = 3.2) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i)), nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x / tileU;
      uv[i * 2 + 1] = z / tileV;
    } else if (nx >= nz) {
      uv[i * 2] = z / tileU;
      uv[i * 2 + 1] = y / tileV;
    } else {
      uv[i * 2] = x / tileU;
      uv[i * 2 + 1] = y / tileV;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ---------------------------------------------------------------------------
// Procedural CanvasTextures (fast, crisp, zero external assets, HD 5500 safe)
// ---------------------------------------------------------------------------
function makeRand(seed) {
  let s = seed | 0;
  return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) / 4294967296); };
}

function makeGraniteRubbleTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rnd = makeRand(47268);

  // Warm sandy-ochre Breton lime mortar background
  ctx.fillStyle = '#9e8c72';
  ctx.fillRect(0, 0, W, H);

  // Draw rustic irregular granite rubble courses (moellons)
  const palette = [
    [176, 152, 118], // warm golden ochre granite
    [162, 141, 112], // honey-tan granite
    [146, 132, 112], // weathered warm grey-brown
    [186, 165, 132], // light sandy granite
    [128, 118, 104], // darker grey-brown granite
    [154, 131, 99],  // rusty ochre stone
    [169, 158, 140], // pale grey-beige granite
  ];

  let y = 0;
  const rowHeights = [26, 22, 30, 24, 28, 20, 32, 25, 23, 29, 24, 27, 22, 31, 26, 24, 28, 23, 26, 22];
  let rIdx = 0;
  while (y < H) {
    const rh = rowHeights[rIdx % rowHeights.length];
    rIdx++;
    let x = -Math.floor(rnd() * 24);
    while (x < W) {
      const bw = 24 + Math.floor(rnd() * 44);
      const bh = Math.max(12, rh - 3 - Math.floor(rnd() * 4));
      const dy = Math.floor((rh - bh) * rnd());
      const base = palette[Math.floor(rnd() * palette.length)];
      const v = (rnd() - 0.5) * 20;
      const r = Math.min(255, Math.max(0, Math.round(base[0] + v)));
      const g = Math.min(255, Math.max(0, Math.round(base[1] + v)));
      const b = Math.min(255, Math.max(0, Math.round(base[2] + v)));

      // Slightly irregular stone polygon
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const pad = 1.5;
      const j = () => (rnd() - 0.5) * 3.5;
      ctx.beginPath();
      ctx.moveTo(x + pad + j(), y + dy + pad + j());
      ctx.lineTo(x + bw - pad + j(), y + dy + pad + j());
      ctx.lineTo(x + bw - pad + j(), y + dy + bh - pad + j());
      ctx.lineTo(x + pad + j(), y + dy + bh - pad + j());
      ctx.closePath();
      ctx.fill();

      // Subtle top highlight & bottom shadow for stone relief
      ctx.strokeStyle = `rgba(255,248,232,${0.10 + rnd() * 0.08})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + pad + 1, y + dy + pad + 1);
      ctx.lineTo(x + bw - pad - 1, y + dy + pad + 1);
      ctx.stroke();

      ctx.strokeStyle = `rgba(40,32,22,${0.16 + rnd() * 0.12})`;
      ctx.beginPath();
      ctx.moveTo(x + pad + 1, y + dy + bh - pad);
      ctx.lineTo(x + bw - pad - 1, y + dy + bh - pad);
      ctx.stroke();

      // Occasional tiny granite speckles
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = rnd() > 0.5 ? 'rgba(60,50,38,0.16)' : 'rgba(225,215,195,0.14)';
        ctx.fillRect(x + 3 + rnd() * (bw - 6), y + dy + 3 + rnd() * (bh - 6), 2, 2);
      }
      x += bw;
    }
    y += rh;
  }

  // Subtle vertical weathering streaks
  for (let i = 0; i < 36; i++) {
    const sx = rnd() * W, sw = 8 + rnd() * 24;
    const grd = ctx.createLinearGradient(sx, 0, sx, H);
    grd.addColorStop(0, 'rgba(65,58,48,0.08)');
    grd.addColorStop(0.5, 'rgba(180,155,115,0.04)');
    grd.addColorStop(1, 'rgba(55,48,38,0.10)');
    ctx.fillStyle = grd;
    ctx.fillRect(sx, 0, sw, H);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeDressedGraniteTexture() {
  const W = 256, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rnd = makeRand(9123);
  ctx.fillStyle = '#aba08e';
  ctx.fillRect(0, 0, W, H);
  // Subtle fine dressed granite grain & horizontal joints
  for (let y = 0; y < H; y += 32) {
    const sh = (rnd() - 0.5) * 14;
    ctx.fillStyle = `rgb(${172 + sh},${162 + sh},${145 + sh})`;
    ctx.fillRect(0, y + 1, W, 30);
    ctx.fillStyle = 'rgba(72,64,52,0.22)';
    ctx.fillRect(0, y, W, 1.5);
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(55,50,44,0.11)' : 'rgba(235,228,215,0.11)';
    ctx.fillRect(rnd() * W, rnd() * H, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSlateTexture() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rnd = makeRand(31415);
  ctx.fillStyle = '#3f4752';
  ctx.fillRect(0, 0, W, H);

  const rowH = 16;
  const tileW = 28;
  for (let r = 0; r < H / rowH; r++) {
    const y = r * rowH;
    const off = (r % 2) * (tileW * 0.5);
    for (let x = -tileW; x < W + tileW; x += tileW) {
      const v = (rnd() - 0.5) * 22;
      const cr = Math.round(74 + v);
      const cg = Math.round(83 + v);
      const cb = Math.round(95 + v);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(x + off + 0.8, y + 0.6, tileW - 1.6, rowH - 1.4);
      // Slight subtle lichen / salt-air highlight on random slates
      if (rnd() < 0.08) {
        ctx.fillStyle = 'rgba(150,158,150,0.12)';
        ctx.fillRect(x + off + 2, y + 2, tileW - 4, rowH - 4);
      }
    }
    // Crisp horizontal course shadow
    ctx.fillStyle = 'rgba(18,22,28,0.34)';
    ctx.fillRect(0, y + rowH - 1.5, W, 1.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeCoralDoorTexture(isDoublePortal) {
  const W = 256, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // Vibrant coral-red / vermilion painted wood from Vincent's Street View photo
  ctx.fillStyle = '#d65d4f';
  ctx.fillRect(0, 0, W, H);

  // Vertical wood plank grooves
  const planks = isDoublePortal ? 12 : 7;
  const pw = W / planks;
  for (let i = 0; i < planks; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,200,0.05)' : 'rgba(60,15,10,0.06)';
    ctx.fillRect(i * pw, 0, pw, H);
    ctx.fillStyle = 'rgba(70,18,12,0.32)';
    ctx.fillRect(i * pw, 0, 1.5, H);
  }

  // Center seam for double door
  if (isDoublePortal) {
    ctx.fillStyle = 'rgba(55,14,10,0.75)';
    ctx.fillRect(W / 2 - 2, 0, 4, H);
    // Horizontal mid-rail
    ctx.fillStyle = '#c04d40';
    ctx.fillRect(0, H * 0.42, W, 12);
    ctx.fillStyle = 'rgba(60,15,10,0.35)';
    ctx.fillRect(0, H * 0.42, W, 2);
    ctx.fillRect(0, H * 0.42 + 11, W, 2);

    // Upper dark multi-pane arched window grilles (petits bois) on each leaf
    for (const side of [0, 1]) {
      const gx = side === 0 ? 22 : W / 2 + 14;
      const gw = W / 2 - 36;
      const gy = 22, gh = H * 0.34;
      ctx.fillStyle = '#1e2126';
      ctx.fillRect(gx, gy, gw, gh);
      // Red wooden mullions
      ctx.fillStyle = '#d65d4f';
      for (let mx = 1; mx <= 2; mx++) ctx.fillRect(gx + (gw * mx) / 3 - 2, gy, 4, gh);
      for (let my = 1; my <= 2; my++) ctx.fillRect(gx, gy + (gh * my) / 3 - 2, gw, 4);
      ctx.strokeStyle = '#9c392f';
      ctx.lineWidth = 4;
      ctx.strokeRect(gx, gy, gw, gh);
    }
  } else {
    // Side ogee door: subtle decorative carved arch molding & dark wrought iron handle
    ctx.strokeStyle = 'rgba(95,24,18,0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 22, W - 36, H - 36);
    ctx.fillStyle = '#252629';
    ctx.fillRect(W - 44, H * 0.56, 10, 26);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeStainedGlassTexture() {
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rnd = makeRand(777);
  ctx.fillStyle = '#262c2b';
  ctx.fillRect(0, 0, W, H);

  // Subtle muted Breton stained-glass diamond quarries (sage green, warm amber, slate blue)
  const cols = ['#3e5648', '#52624a', '#5e563f', '#3b4a57', '#4b4c46', '#665b42'];
  const step = 16;
  for (let y = -step; y < H + step; y += step) {
    for (let x = -step; x < W + step; x += step) {
      ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
      ctx.beginPath();
      ctx.moveTo(x, y - step * 0.5);
      ctx.lineTo(x + step * 0.5, y);
      ctx.lineTo(x, y + step * 0.5);
      ctx.lineTo(x - step * 0.5, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#181b1c';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  // Darker frame border
  ctx.strokeStyle = '#141718';
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// BEFORE: Exact current rendering from /workspace/vrc-relay/coast-town.js
// Building [47.268106, -2.424056, 18.5, 12.3, -0.634, 8.7, 9, "Rel", "E"]
// ST.CHURCH (st=6): plain granite box (18.5 x 7.2 x 12.3) with shader lancet slits + simple gable roof
// ---------------------------------------------------------------------------
export function buildBeforeChapel() {
  const grp = new THREE.Group();
  grp.name = 'chapel-before';

  // Exact coast-town.js formula for b = [lat, lon, w=18.5, l=12.3, rot, h=8.7, ..., "E"]:
  // b.wall = Math.max(7, b.h * 0.6) = 7.0; body scale = (18.5, 7.2, 12.3)
  // b.roofH = Math.min(b.l * 0.55, 9) = 6.765; roof scale = (18.5 * 1.03, 6.765, 12.3 * 1.1)
  const W = 18.5, L = 12.3, wallH = 7.2, roofH = 6.765;

  // Procedural canvas approximating coast-town.js ST.CHURCH shader (flat granite + black lancet slits every 4m)
  const makeBeforeWallTex = (lenM) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#9b958b';
    ctx.fillRect(0, 0, 512, 256);
    // Subtle granite hash blocks from coast-town.js
    const rnd = makeRand(42);
    for (let y = 0; y < 256; y += 14) {
      for (let x = 0; x < 512; x += 28) {
        const sh = (rnd() - 0.5) * 14;
        ctx.fillStyle = `rgb(${155 + sh},${149 + sh},${139 + sh})`;
        ctx.fillRect(x, y, 27, 13);
      }
    }
    // ST.CHURCH shader lancets: bw = W / floor(W/4), black slit from y=2m to y=7m
    const nb = Math.max(1, Math.floor(lenM / 4.0));
    const bwPx = 512 / nb;
    ctx.fillStyle = '#141920';
    for (let k = 0; k < nb; k++) {
      const cx = (k + 0.5) * bwPx;
      const wPx = bwPx * 0.2;
      const yBot = 256 * (1 - 2.0 / wallH);
      const yTop = 256 * (1 - 6.8 / wallH);
      ctx.beginPath();
      ctx.moveTo(cx - wPx / 2, yBot);
      ctx.lineTo(cx - wPx / 2, yTop + 14);
      ctx.lineTo(cx, yTop);
      ctx.lineTo(cx + wPx / 2, yTop + 14);
      ctx.lineTo(cx + wPx / 2, yBot);
      ctx.closePath();
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const wallLongMat = new THREE.MeshStandardMaterial({ map: makeBeforeWallTex(W), roughness: 0.9 });
  const wallEndMat = new THREE.MeshStandardMaterial({ map: makeBeforeWallTex(L), roughness: 0.9 });
  const bodyGeo = new THREE.BoxGeometry(W, wallH, L);
  const bodyMesh = new THREE.Mesh(bodyGeo, wallLongMat);
  bodyMesh.position.set(0, wallH / 2, 0);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  grp.add(bodyMesh);

  // Simple overhanging triangular gable prism (exact makeRoofGeometry in coast-town.js)
  const rw = W * 1.03, rl = L * 1.1;
  const rs = new THREE.Shape();
  rs.moveTo(-rl / 2, 0);
  rs.lineTo(rl / 2, 0);
  rs.lineTo(0, roofH);
  rs.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(rs, { depth: rw, bevelEnabled: false });
  roofGeo.translate(0, 0, -rw / 2);
  roofGeo.rotateY(Math.PI / 2);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x444b55, roughness: 0.72, flatShading: true });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, wallH, 0);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  grp.add(roofMesh);

  return { group: grp, stats: countStats(grp) };
}

// ---------------------------------------------------------------------------
// AFTER: Faithful Chapelle Sainte-Anne de Penchâteau (Le Pouliguen)
// Local axes:
//   +X = East (toward rear gable), -X = West (front gable w/ main coral-red portal)
//   +Z = South (road-facing long side wall w/ ogee coral-red doorway & lancet window)
//   -Z = North (rear/garden side w/ small granite lean-to sacristy)
//   +Y = Up (y = 0 at sidewalk level)
// ---------------------------------------------------------------------------
export function buildAfterChapel() {
  const grp = new THREE.Group();
  grp.name = 'chapel-after';

  // Authentic proportions from Vincent's Street View & Wikimedia photos
  // Fits comfortably inside the 18.5 x 12.3 m IGN footprint, zero road encroachment
  const L = 17.2;       // West-to-East length (X: -8.6 .. +8.6)
  const W = 8.6;        // North-to-South width (Z: -4.3 .. +4.3)
  const wallH = 4.65;   // Eaves wall height
  const roofH = 5.45;   // Steep ~52° Breton slate gable roof (ridge at y = 10.1 m)
  const halfL = L / 2;
  const halfW = W / 2;

  // Material buckets — merged cleanly for minimal draw calls (6 draw calls total!)
  const buckets = {
    rubble: [],   // rustic warm ochre-grey granite rubble walls
    dressed: [],  // dressed light grey-beige granite quoins, coping, arches, pinnacles, ogee
    slate: [],    // steep Breton dark blue-grey slate roof & bell-turret
    doorWest: [], // coral-red double portal door with upper arched grille panes
    doorSide: [], // coral-red single ogee side door
    glass: [],    // dark leaded stained glass + iron cross & notice board
  };

  const pushGeo = (bucket, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, boxTile = 3.2) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    g.applyMatrix4(m);
    if (boxTile > 0) {
      buckets[bucket].push(applyBoxUV(g, boxTile, boxTile));
      g.dispose();
    } else {
      buckets[bucket].push(g);
    }
  };

  // Helper: pointed Gothic arch shape (centered at x=0, base at y=0, width w, spring height sh, apex height ah)
  const pointedArchShape = (w, sh, ah, segs = 8) => {
    const s = new THREE.Shape();
    const hw = w / 2;
    s.moveTo(-hw, 0);
    s.lineTo(-hw, sh);
    // Left curve to apex
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const x = -hw * (1 - t) * (1 - 0.18 * t);
      const y = sh + (ah - sh) * Math.sin(t * Math.PI * 0.5);
      s.lineTo(x, y);
    }
    // Right curve down
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const x = hw * t * (0.82 + 0.18 * t);
      const y = ah - (ah - sh) * (1 - Math.cos(t * Math.PI * 0.5));
      s.lineTo(x, y);
    }
    s.lineTo(hw, 0);
    s.closePath();
    return s;
  };

  // Helper: molded pointed arch ring (outer - inner hole)
  const pointedArchRing = (ow, osh, oah, iw, ish, iah, depth) => {
    const outer = pointedArchShape(ow, osh, oah, 8);
    const inner = pointedArchShape(iw, ish, iah, 8);
    outer.holes.push(inner);
    return new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: false });
  };

  // -------------------------------------------------------------------------
  // 1. MAIN CHAPEL RUBBLE GRANITE BODY (rectangular nave + West & East gables)
  // -------------------------------------------------------------------------
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-halfW, 0);
  bodyShape.lineTo(halfW, 0);
  bodyShape.lineTo(halfW, wallH);
  bodyShape.lineTo(0, wallH + roofH);
  bodyShape.lineTo(-halfW, wallH);
  bodyShape.closePath();
  const mainBody = new THREE.ExtrudeGeometry(bodyShape, { depth: L, bevelEnabled: false });
  mainBody.translate(0, 0, -halfL);
  mainBody.rotateY(Math.PI / 2); // Extrusion along X (-halfL .. +halfL), gable profile in YZ
  pushGeo('rubble', mainBody, 0, 0, 0, 0, 0, 0, 3.0);

  // Weathered low granite plinth along the base
  pushGeo('dressed', new THREE.BoxGeometry(L + 0.06, 0.34, W + 0.06), 0, 0.17, 0, 0, 0, 0, 2.2);

  // Alternating dressed granite corner quoins (chaînages d'angle) on all 4 corners
  const qLevels = 7;
  const qH = (wallH - 0.45) / qLevels;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let k = 0; k < qLevels; k++) {
        const longX = k % 2 === 0;
        const qw = longX ? 0.62 : 0.36;
        const qd = longX ? 0.36 : 0.62;
        const qx = sx * (halfL - qw / 2 + 0.045);
        const qz = sz * (halfW - qd / 2 + 0.045);
        const qy = 0.36 + k * qH + qH / 2;
        pushGeo('dressed', new THREE.BoxGeometry(qw, qH - 0.02, qd), qx, qy, qz, 0, 0, 0, 1.8);
      }
    }
  }

  // Small North-side lean-to granite sacristy (away from road, matching Wikimedia ref)
  const sacW = 4.6, sacD = 2.6, sacH0 = 2.35, sacH1 = 3.85;
  const sacShape = new THREE.Shape();
  sacShape.moveTo(0, 0);
  sacShape.lineTo(sacD, 0);
  sacShape.lineTo(sacD, sacH0);
  sacShape.lineTo(0, sacH1);
  sacShape.closePath();
  const sacGeo = new THREE.ExtrudeGeometry(sacShape, { depth: sacW, bevelEnabled: false });
  sacGeo.translate(0, 0, -sacW / 2);
  sacGeo.rotateY(-Math.PI / 2); // leans against north wall (-Z)
  pushGeo('rubble', sacGeo, -2.2, 0, -halfW, 0, 0, 0, 2.8);

  // Sacristy slate lean-to roof
  const sacSlopeLen = Math.hypot(sacD + 0.25, sacH1 - sacH0);
  const sacSlopeAng = Math.atan2(sacH1 - sacH0, sacD);
  pushGeo('slate', new THREE.BoxGeometry(sacW + 0.35, 0.14, sacSlopeLen), -2.2, (sacH0 + sacH1) / 2 + 0.08, -halfW - sacD / 2 - 0.06, -sacSlopeAng, 0, 0, 2.2);

  // -------------------------------------------------------------------------
  // 2. STEEP DARK BLUE-GREY BRETON SLATE GABLE ROOF + STONE GABLE COPING
  // -------------------------------------------------------------------------
  const roofSlopeLen = Math.hypot(halfW + 0.28, roofH + 0.15);
  const roofAng = Math.atan2(roofH, halfW);
  // Two crisp slate roof planes recessed slightly between the raised stone gable copings
  for (const sz of [-1, 1]) {
    const plane = new THREE.BoxGeometry(L - 0.32, 0.16, roofSlopeLen);
    const cz = sz * (halfW / 2 + 0.06);
    const cy = wallH + roofH / 2 + 0.06;
    pushGeo('slate', plane, 0, cy, cz, sz * roofAng, 0, 0, 2.6);
  }
  // Dark slate ridge capping
  pushGeo('slate', new THREE.BoxGeometry(L - 0.25, 0.22, 0.32), 0, wallH + roofH + 0.16, 0, 0, 0, 0, 2.0);
  // Dark eaves trim / rain gutter along south & north eaves
  for (const sz of [-1, 1]) {
    pushGeo('glass', new THREE.BoxGeometry(L - 0.3, 0.14, 0.18), 0, wallH - 0.06, sz * (halfW + 0.18), 0, 0, 0, 1.5);
  }

  // Raised dressed-granite gable coping (rampants) on West (-X) and East (+X) gables
  const copeLen = Math.hypot(halfW + 0.16, roofH + 0.18);
  for (const sx of [-1, 1]) {
    const gx = sx * (halfL - 0.08);
    // Triangular gable face slightly proud at coping
    for (const sz of [-1, 1]) {
      const cope = new THREE.BoxGeometry(0.46, 0.26, copeLen);
      pushGeo('dressed', cope, gx, wallH + roofH / 2 + 0.16, sz * (halfW / 2 + 0.02), sz * roofAng, 0, 0, 1.8);
      // Carved stone kneeler (crossette) at eaves corner
      pushGeo('dressed', new THREE.BoxGeometry(0.56, 0.42, 0.56), gx, wallH + 0.12, sz * (halfW + 0.04), 0, 0, 0, 1.5);
    }
    // Crockets (choux frisés) along the East rear gable coping (visible in Vincent's Street View!)
    if (sx === 1) {
      for (const sz of [-1, 1]) {
        for (let k = 1; k <= 5; k++) {
          const t = k / 6.2;
          const cz = sz * halfW * (1 - t);
          const cy = wallH + roofH * t + 0.38;
          pushGeo('dressed', new THREE.ConeGeometry(0.11, 0.36, 5), gx, cy, cz, 0, 0, 0, 1.0);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. TALL CARVED STONE CORNER PINNACLES (PINACLES) & GABLE APEX FINIALS
  // -------------------------------------------------------------------------
  const addPinnacle = (x, y, z, scale = 1.0) => {
    // Square pedestal
    pushGeo('dressed', new THREE.BoxGeometry(0.40 * scale, 0.48 * scale, 0.40 * scale), x, y + 0.24 * scale, z, 0, 0, 0, 1.2);
    // Molded collar ring
    pushGeo('dressed', new THREE.BoxGeometry(0.46 * scale, 0.11 * scale, 0.46 * scale), x, y + 0.52 * scale, z, 0, 0, 0, 1.2);
    // Slender tapered octagonal shaft
    pushGeo('dressed', new THREE.CylinderGeometry(0.08 * scale, 0.16 * scale, 0.95 * scale, 8), x, y + 1.04 * scale, z, 0, Math.PI / 8, 0, 1.2);
    // Upper collar
    pushGeo('dressed', new THREE.CylinderGeometry(0.13 * scale, 0.11 * scale, 0.09 * scale, 8), x, y + 1.52 * scale, z, 0, Math.PI / 8, 0, 1.2);
    // Carved fleuron / ball finial
    pushGeo('dressed', new THREE.OctahedronGeometry(0.13 * scale, 0), x, y + 1.66 * scale, z, 0, 0, 0, 1.0);
  };

  // Tall corner pinnacles at BOTH West front eaves corners (iconic in Vincent's Street View!)
  addPinnacle(-halfL + 0.04, wallH + 0.28, halfW + 0.02, 1.05);
  addPinnacle(-halfL + 0.04, wallH + 0.28, -halfW - 0.02, 1.05);
  // Subtle smaller pinnacles at East rear eaves corners
  addPinnacle(halfL - 0.04, wallH + 0.28, halfW + 0.02, 0.65);
  addPinnacle(halfL - 0.04, wallH + 0.28, -halfW - 0.02, 0.65);
  // Stone finials at West & East gable peaks
  addPinnacle(-halfL + 0.04, wallH + roofH + 0.16, 0, 0.58);
  addPinnacle(halfL - 0.04, wallH + roofH + 0.16, 0, 0.62);

  // -------------------------------------------------------------------------
  // 4. SMALL SLATE BELL-TURRET (CLOCHETON D'ARDOISE) + IRON CROSS ON RIDGE
  // (Clearly seen in Wikimedia ref2 & peeking over the ridge in Vincent's photo!)
  // -------------------------------------------------------------------------
  const turretX = -0.8;
  const ridgeY = wallH + roofH;
  // Square slate-clad base rising cleanly through the ridge
  pushGeo('slate', new THREE.BoxGeometry(1.18, 1.65, 1.18), turretX, ridgeY + 0.35, 0, 0, 0, 0, 1.6);
  // Small flared slate skirt cornice
  pushGeo('slate', new THREE.CylinderGeometry(0.62, 0.92, 0.38, 4), turretX, ridgeY + 1.32, 0, 0, Math.PI / 4, 0, 1.4);
  // Slender octagonal slate spirelet
  pushGeo('slate', new THREE.CylinderGeometry(0.05, 0.54, 2.05, 8), turretX, ridgeY + 2.52, 0, 0, Math.PI / 8, 0, 1.4);
  // Delicate dark wrought-iron cross on top of the spirelet
  const crossY = ridgeY + 3.55;
  pushGeo('glass', new THREE.BoxGeometry(0.055, 1.05, 0.055), turretX, crossY + 0.45, 0, 0, 0, 0, 1.0);
  pushGeo('glass', new THREE.BoxGeometry(0.56, 0.055, 0.055), turretX, crossY + 0.66, 0, 0, 0, 0, 1.0);

  // -------------------------------------------------------------------------
  // 5. WEST FRONT GABLE FACADE (-X): POINTED GOTHIC PORTAL + CORAL-RED DOUBLE DOORS
  // -------------------------------------------------------------------------
  const westX = -halfL;
  // Outer molded Gothic stone archivolt (voussures)
  const pOuter = pointedArchRing(3.05, 1.95, 3.65, 2.48, 1.88, 3.30, 0.32);
  pOuter.rotateY(-Math.PI / 2);
  pushGeo('dressed', pOuter, westX + 0.14, 0, 0, 0, 0, 0, 1.8);

  // Inner chamfered stone archivolt
  const pInner = pointedArchRing(2.50, 1.88, 3.32, 2.16, 1.82, 3.06, 0.24);
  pInner.rotateY(-Math.PI / 2);
  pushGeo('dressed', pInner, westX + 0.18, 0, 0, 0, 0, 0, 1.6);

  // Outer dripstone / hood-mold arch
  const pHood = pointedArchRing(3.26, 2.02, 3.82, 3.02, 1.96, 3.64, 0.16);
  pHood.rotateY(-Math.PI / 2);
  pushGeo('dressed', pHood, westX - 0.10, 0, 0, 0, 0, 0, 1.6);

  // Coral-red double wooden doors with arched multi-pane upper windows (mapped cleanly 0..1!)
  const westDoorShape = pointedArchShape(2.24, 1.84, 3.12, 8);
  const westDoorGeo = new THREE.ExtrudeGeometry(westDoorShape, { depth: 0.14, bevelEnabled: false });
  // Normalize UVs on the extruded front face so the double-door texture maps cleanly
  const wdp = westDoorGeo.attributes.position;
  const wduv = new Float32Array(wdp.count * 2);
  for (let i = 0; i < wdp.count; i++) {
    wduv[i * 2] = (wdp.getX(i) + 1.12) / 2.24;
    wduv[i * 2 + 1] = wdp.getY(i) / 3.12;
  }
  westDoorGeo.setAttribute('uv', new THREE.BufferAttribute(wduv, 2));
  westDoorGeo.rotateY(-Math.PI / 2);
  pushGeo('doorWest', westDoorGeo, westX - 0.02, 0.02, 0, 0, 0, 0, 0);

  // Small grey-framed notice board to the left of the portal (north-west corner of facade, visible in Vincent's photo)
  pushGeo('dressed', new THREE.BoxGeometry(0.10, 0.88, 0.72), westX - 0.05, 1.48, -2.55, 0, 0, 0, 1.0);
  pushGeo('glass', new THREE.BoxGeometry(0.06, 0.74, 0.58), westX - 0.08, 1.48, -2.55, 0, 0, 0, 1.0);

  // -------------------------------------------------------------------------
  // 6. ROAD-FACING SOUTH WALL (+Z): HERO SIDE!
  //   (a) Small recessed square stone-framed window (x = -5.1)
  //   (b) Flamboyant Gothic ogee-arched doorway (porte en accolade) + coral-red door (x = -1.6)
  //   (c) Tall narrow two-light pointed Gothic lancet window w/ stained glass (x = +3.4)
  // -------------------------------------------------------------------------
  const southZ = halfW;

  // (a) Small square recessed stone-framed window (left of ogee door)
  const sqX = -5.15, sqY = 2.55;
  pushGeo('dressed', new THREE.BoxGeometry(1.12, 0.16, 0.24), sqX, sqY + 0.56, southZ + 0.04, 0, 0, 0, 1.4); // lintel
  pushGeo('dressed', new THREE.BoxGeometry(1.16, 0.16, 0.28), sqX, sqY - 0.56, southZ + 0.06, 0, 0, 0, 1.4); // sill
  pushGeo('dressed', new THREE.BoxGeometry(0.16, 1.04, 0.24), sqX - 0.48, sqY, southZ + 0.04, 0, 0, 0, 1.4); // left jamb
  pushGeo('dressed', new THREE.BoxGeometry(0.16, 1.04, 0.24), sqX + 0.48, sqY, southZ + 0.04, 0, 0, 0, 1.4); // right jamb
  pushGeo('glass', new THREE.BoxGeometry(0.84, 0.98, 0.08), sqX, sqY, southZ + 0.01, 0, 0, 0, 0);

  // (b) SIGNATURE FLAMBOYANT GOTHIC OGEE-ARCHED DOORWAY (PORTE EN ACCOLADE)
  const ogX = -1.55;
  // Recessed molded pointed stone doorway arch
  const ogInnerArch = pointedArchRing(1.76, 1.45, 2.55, 1.18, 1.38, 2.18, 0.26);
  pushGeo('dressed', ogInnerArch, ogX, 0, southZ - 0.06, 0, 0, 0, 1.5);

  // Matching coral-red wooden door
  const sideDoorShape = pointedArchShape(1.22, 1.40, 2.22, 8);
  const sideDoorGeo = new THREE.ExtrudeGeometry(sideDoorShape, { depth: 0.12, bevelEnabled: false });
  const sdp = sideDoorGeo.attributes.position;
  const sduv = new Float32Array(sdp.count * 2);
  for (let i = 0; i < sdp.count; i++) {
    sduv[i * 2] = (sdp.getX(i) + 0.61) / 1.22;
    sduv[i * 2 + 1] = sdp.getY(i) / 2.22;
  }
  sideDoorGeo.setAttribute('uv', new THREE.BufferAttribute(sduv, 2));
  pushGeo('doorSide', sideDoorGeo, ogX, 0.02, southZ + 0.01, 0, 0, 0, 0);

  // Sculptural reverse-curve OGEE HOOD MOLD (accolade)
  const ogeeCurvePts = (w, y0, yApex, n = 10) => {
    const pts = [];
    // Left half: sweeps out-and-up, inflects inward to sharp vertical ogee point
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = -w * (1 - t) * (1 - t) * (1 + 0.55 * t);
      const y = y0 + (yApex - y0) * (t * t * (3 - 2 * t) * 0.72 + t * 0.28);
      pts.push([x, y]);
    }
    for (let i = n - 1; i >= 0; i--) {
      const t = i / n;
      const x = w * (1 - t) * (1 - t) * (1 + 0.55 * t);
      const y = y0 + (yApex - y0) * (t * t * (3 - 2 * t) * 0.72 + t * 0.28);
      pts.push([x, y]);
    }
    return pts;
  };
  const outerOgee = ogeeCurvePts(1.22, 1.48, 3.05, 10);
  const innerOgee = ogeeCurvePts(0.98, 1.48, 2.74, 10);
  const ogShape = new THREE.Shape();
  ogShape.moveTo(outerOgee[0][0], outerOgee[0][1]);
  for (let i = 1; i < outerOgee.length; i++) ogShape.lineTo(outerOgee[i][0], outerOgee[i][1]);
  for (let i = innerOgee.length - 1; i >= 0; i--) ogShape.lineTo(innerOgee[i][0], innerOgee[i][1]);
  ogShape.closePath();
  pushGeo('dressed', new THREE.ExtrudeGeometry(ogShape, { depth: 0.22, bevelEnabled: false }), ogX, 0, southZ + 0.04, 0, 0, 0, 1.4);

  // Two sculpted horizontal stone corbels (culots) at the springing of the ogee arch
  for (const sx of [-1, 1]) {
    pushGeo('dressed', new THREE.BoxGeometry(0.36, 0.16, 0.28), ogX + sx * 1.16, 1.46, southZ + 0.12, 0, 0, 0, 1.2);
  }
  // Tall vertical carved stone finial (fleuron / pinacle) rising straight above the ogee apex!
  pushGeo('dressed', new THREE.BoxGeometry(0.20, 0.88, 0.22), ogX, 3.38, southZ + 0.14, 0, 0, 0, 1.2);
  pushGeo('dressed', new THREE.BoxGeometry(0.34, 0.16, 0.28), ogX, 3.84, southZ + 0.15, 0, 0, 0, 1.2);
  pushGeo('dressed', new THREE.ConeGeometry(0.14, 0.26, 6), ogX, 4.02, southZ + 0.15, 0, 0, 0, 1.0);

  // (c) Tall narrow two-light pointed Gothic lancet window (right / east half of south wall)
  const addLancetWindow = (x, y, z, ry, winW = 1.06, winH = 2.55) => {
    const frame = pointedArchRing(winW + 0.34, winH * 0.68, winH + 0.18, winW, winH * 0.66, winH, 0.22);
    pushGeo('dressed', frame, x, y, z, 0, ry, 0, 1.5);
    // Stone sill
    pushGeo('dressed', new THREE.BoxGeometry(winW + 0.42, 0.16, 0.28), x, y - 0.06, z + Math.cos(ry) * 0.08, 0, ry, 0, 1.4);
    // Central stone mullion (meneau) dividing the two lancet lights
    pushGeo('dressed', new THREE.BoxGeometry(0.10, winH * 0.72, 0.14), x, y + winH * 0.36, z + Math.cos(ry) * 0.06, 0, ry, 0, 1.2);
    // Upper tracery ring/oculus
    const oculus = new THREE.TorusGeometry(winW * 0.16, 0.045, 5, 10);
    pushGeo('dressed', oculus, x, y + winH * 0.79, z + Math.cos(ry) * 0.08, 0, ry, 0, 1.0);
    // Leaded stained glass pane
    const gl = new THREE.ExtrudeGeometry(pointedArchShape(winW + 0.04, winH * 0.66, winH + 0.02, 6), { depth: 0.06, bevelEnabled: false });
    pushGeo('glass', gl, x, y, z - Math.cos(ry) * 0.01, 0, ry, 0, 0);
  };

  addLancetWindow(3.35, 1.38, southZ - 0.02, 0, 1.02, 2.55);

  // East (rear) gable chancel window (pointed Gothic window with stained glass)
  const eastWinFrame = pointedArchRing(1.86, 1.85, 2.95, 1.42, 1.78, 2.68, 0.24);
  eastWinFrame.rotateY(Math.PI / 2);
  pushGeo('dressed', eastWinFrame, halfL - 0.06, 1.45, 0, 0, 0, 0, 1.6);
  const eastGlass = new THREE.ExtrudeGeometry(pointedArchShape(1.46, 1.80, 2.70, 6), { depth: 0.06, bevelEnabled: false });
  eastGlass.rotateY(Math.PI / 2);
  pushGeo('glass', eastGlass, halfL - 0.01, 1.45, 0, 0, 0, 0, 0);
  // Central mullion on east window
  pushGeo('dressed', new THREE.BoxGeometry(0.14, 1.95, 0.11), halfL + 0.04, 2.42, 0, 0, 0, 0, 1.2);

  // -------------------------------------------------------------------------
  // MERGE EACH MATERIAL BUCKET -> ONLY 6 DRAW CALLS TOTAL!
  // -------------------------------------------------------------------------
  const materials = {
    rubble: new THREE.MeshStandardMaterial({ map: makeGraniteRubbleTexture(), roughness: 0.92, metalness: 0.02 }),
    dressed: new THREE.MeshStandardMaterial({ map: makeDressedGraniteTexture(), roughness: 0.86, metalness: 0.02 }),
    slate: new THREE.MeshStandardMaterial({ map: makeSlateTexture(), roughness: 0.70, metalness: 0.06 }),
    doorWest: new THREE.MeshStandardMaterial({ map: makeCoralDoorTexture(true), roughness: 0.65, metalness: 0.04 }),
    doorSide: new THREE.MeshStandardMaterial({ map: makeCoralDoorTexture(false), roughness: 0.65, metalness: 0.04 }),
    glass: new THREE.MeshStandardMaterial({ map: makeStainedGlassTexture(), roughness: 0.35, metalness: 0.18 }),
  };

  for (const [key, list] of Object.entries(buckets)) {
    if (!list.length) continue;
    const merged = mergeGeos(list);
    const mesh = new THREE.Mesh(merged, materials[key]);
    mesh.name = 'chapel-' + key;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);
  }

  return { group: grp, stats: countStats(grp) };
}

// ---------------------------------------------------------------------------

export const SAINTE_ANNE = {
  lat: 47.268106,
  lon: -2.424056,
  rotY: -0.634, // IGN BD TOPO angle: +X = ESE along road, +Z = SSW facing road (ogee-arched coral-red doorway), -X = WNW portal
};

export function sainteAnneFrame(T) {
  const [x, z] = T.toXZ(SAINTE_ANNE.lat, SAINTE_ANNE.lon);
  const c = Math.cos(SAINTE_ANNE.rotY), s = Math.sin(SAINTE_ANNE.rotY);
  return { x, z, c, s, rotY: SAINTE_ANNE.rotY };
}

export function sainteAnneClaim(T, x, z, pad = 5) {
  const f = sainteAnneFrame(T);
  const dx = x - f.x, dz = z - f.z;
  const lx = dx * f.c - dz * f.s;
  const lz = dx * f.s + dz * f.c;
  return Math.abs(lx) <= 10.5 + pad && Math.abs(lz) <= 6.0 + pad;
}

function countStats(root) {
  let drawCalls = 0, triangles = 0;
  root.traverse((o) => {
    if (o.isMesh && o.geometry) {
      drawCalls += Array.isArray(o.material) ? Math.min(o.material.length, o.geometry.groups?.length || 1) : 1;
      const idx = o.geometry.index;
      triangles += idx ? idx.count / 3 : o.geometry.attributes.position.count / 3;
    }
  });
  return { drawCalls, triangles: Math.round(triangles) };
}

export function addChapelleSainteAnne(scene, terrain) {
  const f = sainteAnneFrame(terrain);
  const { group: grp, stats } = buildAfterChapel();
  grp.name = "chapelle-sainte-anne-pouliguen";
  grp.position.set(f.x, 0, f.z);
  grp.rotation.y = f.rotY;
  grp.updateMatrixWorld(true);

  const Wpt = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(grp.matrixWorld);
  let gMin = Infinity, gSum = 0, gCnt = 0, roadMin = Infinity;
  for (let lx = -9.5; lx <= 9.5; lx += 3.1) {
    for (let lz = -4.5; lz <= 4.5; lz += 2.25) {
      const p = Wpt(lx, lz);
      const h = terrain.heightAt(p.x, p.z);
      gMin = Math.min(gMin, h);
      gSum += h; gCnt++;
      roadMin = Math.min(roadMin, terrain.distTo(p.x, p.z));
    }
  }
  const g = Math.max(gMin + 0.05, (gSum / gCnt) - 0.08);
  grp.position.y = g;

  const plinthH = Math.max(1.2, (g - gMin) + 1.0);
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(18.6, plinthH, 8.6),
    new THREE.MeshStandardMaterial({ color: 0x8f8370, roughness: 0.94 })
  );
  plinth.position.set(0, -plinthH / 2 + 0.05, 0);
  plinth.receiveShadow = true;
  grp.add(plinth);

  scene.add(grp);
  const info = { x: +f.x.toFixed(1), y: +g.toFixed(2), z: +f.z.toFixed(1), roadMin: +roadMin.toFixed(1), drawCalls: stats.drawCalls + 1, tris: stats.triangles + 12 };
  if (typeof window !== "undefined") window._sainteAnneStats = info;
  console.log("[sainte-anne]", JSON.stringify(info));
  return info;
}
