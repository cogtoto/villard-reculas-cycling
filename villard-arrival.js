// Villard-Reculas final village approach polish (last ~450 m):
// - Uphill dry-stone retaining walls with wooden double garage doors
// - Downhill weathered horizontal-slat wooden roadside fence
// - Alpine spruces & larches framing the tiered village chalets
// Merged into 3 draw calls total — fast on Intel HD 5500 (low preset).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleTrack } from './gpx.js';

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

function makeDryStoneTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#c8c2b8';
  g.fillRect(0, 0, 256, 256);
  let s = 7331;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let y = 0; y < 256; y += 16) {
    let x = (y % 32 === 0 ? 0 : -12);
    while (x < 256) {
      const w = 20 + Math.floor(r() * 26);
      const h = 13 + Math.floor(r() * 3);
      const v = 165 + Math.floor(r() * 55);
      g.fillStyle = `rgb(${v},${Math.floor(v * 0.96)},${Math.floor(v * 0.90)})`;
      g.fillRect(x + 1, y + 1, w - 2, h - 1);
      g.strokeStyle = 'rgba(60,55,48,0.45)';
      g.lineWidth = 1.5;
      g.strokeRect(x + 1, y + 1, w - 2, h - 1);
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1.5);
  t.anisotropy = 4;
  return t;
}

function addBoxWorld(arr, w, h, d, x, y, z, rotY, hex) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  arr.push(paintGeom(g, hex));
}

function addVillageTree(arr, x, y, z, height, radius, isLarch) {
  const trunk = new THREE.CylinderGeometry(0.12, 0.24, height * 0.42, 6);
  trunk.translate(x, y + height * 0.21, z);
  arr.push(paintGeom(trunk.toNonIndexed(), 0x573d28));

  const palette = isLarch
    ? [0x587236, 0x67813c, 0x768f42, 0x859c4a]
    : [0x24492b, 0x2a5431, 0x315f38, 0x3a6a40];

  const tiers = [
    [0.22, 0.36, 1.00, palette[0]],
    [0.40, 0.33, 0.80, palette[1]],
    [0.58, 0.29, 0.60, palette[2]],
    [0.75, 0.25, 0.38, palette[3]],
  ];
  for (const [yf, hf, rf, col] of tiers) {
    const c = new THREE.ConeGeometry(radius * rf, height * hf, 7);
    c.translate(x, y + height * (yf + hf * 0.45), z);
    arr.push(paintGeom(c.toNonIndexed(), col));
  }
}

export function addVillardArrivalPolish(scene, track, terrain, finishChalet) {
  const stoneParts = [];
  const woodParts = [];
  const treeParts = [];

  const L = track.length;

  // ------------------------------------------------------------------ 1. Downhill horizontal wooden street fence
  // Along the final ~150 m leading up to the finish chalet parking deck (downhill = right side of road)
  const fenceStart = Math.max(0, L - 155);
  const fenceEnd = Math.max(0, L - 12);
  let prevP = null;
  for (let d = fenceStart; d <= fenceEnd; d += 3.2) {
    const sm = sampleTrack(track, d);
    // Right-hand side (downhill valley side): (+fz? wait: dir=(fx,fz), right = (-fz, fx))
    const rx = -sm.dir.z, rz = sm.dir.x;
    const off = 3.9;
    const x = sm.pos.x + rx * off;
    const z = sm.pos.z + rz * off;
    if (terrain.distTo && terrain.distTo(x, z) < 3.4) { prevP = null; continue; }
    const yRoad = Math.max(sm.pos.y, terrain.heightAt(sm.pos.x, sm.pos.z));
    const yG = terrain.heightAt(x, z);
    // Place post base at ground, rising cleanly above road edge
    const postTop = Math.max(yRoad + 1.15, yG + 1.15);
    const postBot = Math.min(yG - 0.5, yRoad - 0.8);
    const postH = postTop - postBot;
    const ang = Math.atan2(sm.dir.x, sm.dir.z);
    addBoxWorld(woodParts, 0.13, postH, 0.13, x, (postTop + postBot) / 2, z, ang, 0x8a7761);

    if (prevP) {
      const dx = x - prevP.x, dz = z - prevP.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen > 0.5 && segLen < 6.0) {
        const mx = (x + prevP.x) / 2, mz = (z + prevP.z) / 2;
        const myTop = (postTop + prevP.top) / 2;
        const segAng = Math.atan2(dx, dz);
        // 4 horizontal weathered timber planks (matching Street View)
        for (const dy of [-0.14, -0.38, -0.62, -0.86]) {
          addBoxWorld(woodParts, 0.05, 0.13, segLen + 0.06, mx, myTop + dy, mz, segAng, 0xa8947b);
        }
      }
    }
    prevP = { x, z, top: postTop };
  }

  // ------------------------------------------------------------------ 2. Uphill dry-stone retaining walls & wooden garage doors
  // Along the uphill (left) side of the final ~185 m village street (matching Street View)
  const houses = terrain.houses || [];
  const garageDists = [L - 44, L - 68, L - 94, L - 122, L - 150, L - 176];
  for (let i = 0; i < garageDists.length; i++) {
    const d = garageDists[i];
    if (d < 100) continue;
    const sm = sampleTrack(track, d);
    // Left-hand side (uphill): (+fz, -fx)
    const lx = sm.dir.z, lz = -sm.dir.x;
    const off = 4.6;
    const wx = sm.pos.x + lx * off;
    const wz = sm.pos.z + lz * off;
    if (terrain.distTo && terrain.distTo(wx, wz) < 3.8) continue;
    // Avoid intersecting existing IGN village chalets
    let hitChalet = false;
    for (const h of houses) { if ((h.x - wx) ** 2 + (h.z - wz) ** 2 < 12 * 12) { hitChalet = true; break; } }
    if (hitChalet) continue;
    const yRoad = Math.max(sm.pos.y, terrain.heightAt(sm.pos.x, sm.pos.z)) + 0.35;
    const ang = Math.atan2(sm.dir.x, sm.dir.z); // local +Z along road, +X toward road (-lx? wait: let's compute inward normal)
    // Build wall aligned along road tangent (local Z = road dir, local X = perpendicular)
    const wallLen = 10.5;
    const wallH = 3.1;
    const wallDepth = 2.6;
    // Dry-stone retaining block embedded into uphill bank
    const backX = wx + lx * (wallDepth * 0.45);
    const backZ = wz + lz * (wallDepth * 0.45);
    addBoxWorld(stoneParts, wallDepth, wallH + 1.4, wallLen, backX, yRoad + wallH / 2 - 0.7, backZ, ang, 0xb8b0a3);
    // Concrete coping / top terrace ledge
    addBoxWorld(stoneParts, wallDepth + 0.25, 0.24, wallLen + 0.2, backX, yRoad + wallH + 0.08, backZ, ang, 0xc7c2b8);
    // Concrete garage surround & lintel facing road
    const faceX = wx - lx * 0.85;
    const faceZ = wz - lz * 0.85;
    addBoxWorld(stoneParts, 0.24, 2.55, 3.35, faceX, yRoad + 1.25, faceZ, ang, 0xcbc5b9);
    // Warm weathered double wooden garage doors recessed slightly in surround
    const doorX = wx - lx * 0.96;
    const doorZ = wz - lz * 0.96;
    addBoxWorld(woodParts, 0.10, 2.25, 2.75, doorX, yRoad + 1.12, doorZ, ang, i % 2 === 0 ? 0x9b6636 : 0x8a582e);
    // Center seam + horizontal cross-braces on wooden garage doors
    addBoxWorld(woodParts, 0.14, 2.25, 0.08, doorX, yRoad + 1.12, doorZ, ang, 0x5c3a1d);
    addBoxWorld(woodParts, 0.14, 0.12, 2.75, doorX, yRoad + 1.75, doorZ, ang, 0x6e4724);
    addBoxWorld(woodParts, 0.14, 0.12, 2.75, doorX, yRoad + 0.55, doorZ, ang, 0x6e4724);
    // Light wooden garden railing with vertical posts on top of the retaining wall terrace
    addBoxWorld(woodParts, 0.08, 0.08, wallLen - 0.6, faceX, yRoad + wallH + 1.05, faceZ, ang, 0x9e886e);
    addBoxWorld(woodParts, 0.08, 0.07, wallLen - 0.6, faceX, yRoad + wallH + 0.60, faceZ, ang, 0x9e886e);
    for (let pOff = -wallLen * 0.44; pOff <= wallLen * 0.44 + 0.01; pOff += 2.2) {
      addBoxWorld(woodParts, 0.10, 1.05, 0.10, faceX + sm.dir.x * pOff, yRoad + wallH + 0.56, faceZ + sm.dir.z * pOff, ang, 0x857159);
    }
  }

  // ------------------------------------------------------------------ 3. Village alpine spruces & larches
  // Populate the tiered village hillside around Villard-Reculas so it feels lush & alpine like chalet-2
  const fc = finishChalet || { x: track.pts[track.pts.length - 1].x, z: track.pts[track.pts.length - 1].z, rot: 0 };
  let s = 91827;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let treesPlaced = 0;

  // Valley-facing forward vector of finish chalet (keep an open sightline corridor in front of it!)
  const vFx = Math.sin(fc.rot || 0), vFz = Math.cos(fc.rot || 0);

  for (let attempt = 0; attempt < 360 && treesPlaced < 46; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = 28 + rand() * 165;
    const x = fc.x + Math.cos(ang) * rad;
    const z = fc.z + Math.sin(ang) * rad;

    // Never on or near the road
    if (terrain.distTo && terrain.distTo(x, z) < 7.5) continue;

    // Keep open sightline cone in front of finish chalet's valley facade (for aerial arrival camera!)
    const dx = x - fc.x, dz = z - fc.z;
    const fwdProj = dx * vFx + dz * vFz;
    const sideProj = Math.abs(dx * vFz - dz * vFx);
    if (fwdProj > -4 && fwdProj < 58 && sideProj < 22) continue;

    // Keep clear of all chalets
    let tooClose = false;
    for (const h of houses) {
      const hr = h.r || 11.5;
      if ((h.x - x) ** 2 + (h.z - z) ** 2 < hr * hr) { tooClose = true; break; }
    }
    if (tooClose) continue;

    const y = terrain.heightAt(x, z) - 0.3;
    const height = 9.5 + rand() * 8.5;
    const radius = 2.0 + rand() * 1.4;
    const isLarch = rand() < 0.28;
    addVillageTree(treeParts, x, y, z, height, radius, isLarch);
    treesPlaced++;
  }

  let drawCalls = 0;
  if (stoneParts.length) {
    const m = new THREE.Mesh(
      mergeGeometries(stoneParts, false),
      new THREE.MeshStandardMaterial({ map: makeDryStoneTex(), vertexColors: true, roughness: 0.94 })
    );
    m.receiveShadow = true;
    m.castShadow = true;
    scene.add(m);
    drawCalls++;
  }
  if (woodParts.length) {
    const m = new THREE.Mesh(
      mergeGeometries(woodParts, false),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
    );
    m.receiveShadow = true;
    m.castShadow = true;
    scene.add(m);
    drawCalls++;
  }
  if (treeParts.length) {
    const m = new THREE.Mesh(
      mergeGeometries(treeParts, false),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90 })
    );
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    drawCalls++;
  }

  console.log(`Villard arrival polish: ${garageDists.length} uphill walls/garages, downhill fence, ${treesPlaced} alpine trees (${drawCalls} draw calls)`);
  return { treesPlaced, drawCalls };
}
