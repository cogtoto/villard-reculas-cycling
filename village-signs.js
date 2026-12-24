// French village/hamlet road signs for both routes - using real OSM data
import * as THREE from 'three';
import { B } from './normandy-world.js';
import { toonGradient, makeOutline } from './normandy-toon.js';

// Village entry / exit signs in a chunky toon style (Abeto-inspired spirit, own design):
// the French white-and-red agglomeration panel with soft rounded proportions, an ink outline,
// two wooden posts, a little flower box at the foot and, now and then, a small bird on top.
// One canvas atlas per village (entry on top, exit with the red bar below), one merged
// vertex-coloured mesh for the wood / frame / flowers + its outline, one mesh for both faces.
const SIGN_RED = '#d8262e', INK = '#24262c';
const _atlas = new Map();
function splitName(name) {
  const up = name.toUpperCase();
  if (up.length <= 13) return [up];
  // split long names at the hyphen closest to the middle ("SAINT-QUENTIN-" / "DES-ISLES")
  let best = -1;
  for (let i = 0; i < up.length; i++) if (up[i] === '-' || up[i] === ' ') if (best < 0 || Math.abs(i - up.length / 2) < Math.abs(best - up.length / 2)) best = i;
  if (best < 0) return [up];
  return [up.slice(0, best + 1), up.slice(best + 1)];
}
function drawFace(ctx, oy, W, H, lines, isExit) {
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  ctx.save(); ctx.translate(0, oy);
  ctx.fillStyle = '#fbf8f0'; ctx.fillRect(0, 0, W, H);
  // red border band with a soft inner cream line (reads well at small size)
  ctx.lineJoin = 'round';
  ctx.strokeStyle = SIGN_RED; ctx.lineWidth = 46; rr(40, 40, W - 80, H - 80, 64); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 6; rr(28, 28, W - 56, H - 56, 74); ctx.stroke();
  // name, auto-fitted, uppercase, chunky
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const maxW = W - 190, n = lines.length;
  let fs = n === 1 ? 200 : 150;
  const font = (f) => `900 ${f}px "Arial Rounded MT Bold", "Nunito", "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  ctx.font = font(fs);
  const widest = () => Math.max(...lines.map((l) => ctx.measureText(l).width));
  while (widest() > maxW && fs > 50) { fs -= 6; ctx.font = font(fs); }
  const lh = fs * 1.02, y0 = H / 2 - (lh * (n - 1)) / 2 + fs * 0.04;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + i * lh));
  if (isExit) {
    ctx.strokeStyle = SIGN_RED; ctx.lineCap = 'round'; ctx.lineWidth = 40;
    ctx.beginPath(); ctx.moveTo(110, H - 110); ctx.lineTo(W - 110, 110); ctx.stroke();
  }
  ctx.restore();
}
function signAtlas(name) {
  if (_atlas.has(name)) return _atlas.get(name);
  const lines = splitName(name), W = 1024, H = lines.length > 1 ? 600 : 512;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  drawFace(ctx, 0, W, H, lines, false);
  drawFace(ctx, H, W, H, lines, true);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const mat = new THREE.MeshToonMaterial({ map: texture, gradientMap: toonGradient(), emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.32 });
  const out = { mat, aspect: H / W, lines: lines.length };
  _atlas.set(name, out);
  return out;
}
function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
const _frameMat = { m: null };
function frameMat() { return _frameMat.m || (_frameMat.m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() })); }
const _live = [];
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// v0.5.70: hide 'sortie d'agglomération' (crossed-out) signs on every route
const SHOW_EXIT_SIGNS = false;

function createSignPost(name, isEntry = true, key = '', scale = 1) {
  const group = new THREE.Group();
  const at = signAtlas(name);
  const SW = 2.9 * scale, SH = SW * at.aspect, PY = 1.55 * Math.min(1, scale + 0.15) + SH / 2, T = 0.14;
  let rnd = hash(name + key); const r = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 4294967296; };
  const b = new B();
  // chunky red-rimmed panel (rounded, bevelled extrusion)
  const panel = new THREE.ExtrudeGeometry(roundedShape(SW, SH, 0.2), { depth: T, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 4 });
  panel.translate(0, PY, -T / 2);
  b.geo(panel, 0xd8262e);
  // two wooden posts with little caps, a cross brace
  const wood = 0x8a5a3a, woodDark = 0x6b432c;
  // posts run up into the panel (hidden inside it) so neither face is masked
  for (const sx of [-1, 1]) {
    const px = sx * SW * 0.33;
    b.box(0.13, PY, 0.12, px, PY / 2, 0, wood);
  }
  b.box(SW * 0.66 + 0.13, 0.12, 0.1, 0, 0.95, 0, woodDark);
  // flower box at the foot
  const bw = SW * 0.78;
  b.box(bw, 0.42, 0.55, 0, 0.21, 0, 0x9a6a44); b.box(bw + 0.08, 0.07, 0.62, 0, 0.44, 0, 0x7a5236); b.box(bw - 0.1, 0.05, 0.45, 0, 0.45, 0, 0x5b3a26);
  const petals = [0xe8423a, 0xfaf6ee, 0xf2c94c, 0xc069c8, 0xf08fb0, 0x6f7fe0];
  for (let i = 0; i < 7; i++) {
    const fx = -bw / 2 + 0.2 + (i / 6) * (bw - 0.4);
    b.blob(0.2 + r() * 0.06, fx, 0.56, (r() - 0.5) * 0.18, 0x4f9a3e, 0.8);
    b.blob(0.07, fx + (r() - 0.5) * 0.12, 0.74 + r() * 0.05, 0.12 + (r() - 0.5) * 0.12, petals[Math.floor(r() * petals.length)]);
    b.blob(0.06, fx + (r() - 0.5) * 0.15, 0.7, -0.12 + (r() - 0.5) * 0.1, petals[Math.floor(r() * petals.length)]);
  }
  // a little bird on the top edge (about one sign in three)
  if (r() < 0.4) {
    const bx = (r() - 0.5) * SW * 0.6, by = PY + SH / 2 + 0.03 + 0.03, col = [0x3f7fd0, 0xd85a3a, 0x2e9e6e][Math.floor(r() * 3)];
    b.blob(0.13, bx, by + 0.13, 0, col, 0.85); b.blob(0.085, bx + 0.12, by + 0.25, 0, col);
    b.box(0.08, 0.04, 0.04, bx + 0.22, by + 0.25, 0, 0xf0a030); b.box(0.12, 0.03, 0.08, bx - 0.15, by + 0.15, 0, col, 0, 0, 0.5);
    b.box(0.02, 0.07, 0.02, bx, by + 0.03, 0.04, 0xf0a030); b.box(0.02, 0.07, 0.02, bx, by + 0.03, -0.04, 0xf0a030);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(b.d, 3));
  const frame = new THREE.Mesh(g, frameMat()); frame.castShadow = true; frame.receiveShadow = true;
  group.add(frame);
  const ol = makeOutline(frame); group.add(ol);
  // both faces in one geometry: front (+Z) = entry half of the atlas, back (-Z) = exit half
  const fw = SW - 0.1, fh = SH - 0.1, fp = [], fu = [], fi = [];
  // v0.5.70: entry signs only — back face repeats the entry half (no crossed-out name)
  for (const [side, v0] of [[1, 0.5], [-1, 0.5]]) {
    const base = fp.length / 3, z = side * (T / 2 + 0.035);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { fp.push(side * (u - 0.5) * fw, PY + (v - 0.5) * fh, z); fu.push(u, v0 + v * 0.5); }
    fi.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
  fg.setIndex(fi); fg.computeVertexNormals();
  const faces = new THREE.Mesh(fg, at.mat); faces.receiveShadow = true;
  group.add(faces);
  group.userData.signParts = { faces, ol };
  void isEntry;
  _live.push(group);
  if (!_live.registered) {
    _live.registered = true;
    // cheap at distance: no outline beyond 300 m, nothing beyond 700 m
    (window._coastUpdaters = window._coastUpdaters || []).push((cam) => {
      for (const s of _live) { if (!s.parent) continue; const d = Math.hypot(s.position.x - cam.position.x, s.position.z - cam.position.z); s.visible = d < 700; s.userData.signParts.ol.visible = d < 300; }
    });
  }
  return group;
}

// Place village signs along the track using OSM data with entry/exit km
export function placeVillageSigns(scene, track, villagesData, groundHeightFn, opts = {}) {
  const compact = !!opts.compact;
  const signScale = compact ? 0.96 : 1;
  const sideM = compact ? 6.3 : 4.5;
  const leadM = compact ? 14 : 0;
  const signs = [];
  
  // Use track.pts for the actual track points
  const samples = track.pts || track.samples || [];
  if (samples.length === 0) {
    console.error('No track points available for village signs');
    return signs;
  }
  
  // Calculate cumulative distances
  const cumDist = [0];
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const dx = curr.x - prev.x;
    const dz = curr.z - prev.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    cumDist.push(cumDist[i - 1] + dist);
  }
  
  const totalDist = cumDist[cumDist.length - 1];
  
  console.log(`Placing village signs from ${villagesData.length} OSM entries`);
  
  for (const village of villagesData) {
    const entryDistM = village.entry_km * 1000;
    const exitDistM = village.exit_km * 1000;
    
    // Find track indices for entry and exit
    let entryIdx = cumDist.findIndex(d => d >= entryDistM);
    let exitIdx = cumDist.findIndex(d => d >= exitDistM);
    
    if (entryIdx === -1) entryIdx = 0;
    if (exitIdx === -1) exitIdx = samples.length - 1;
    
    const passInfo = village.pass ? ` (pass ${village.pass})` : '';
    console.log(`  ${village.name}${passInfo}: entry ${village.entry_km} km (idx ${entryIdx}), exit ${village.exit_km} km (idx ${exitIdx})`);
    
    // Place entry sign
    // Special handling for km 0: place sign 35m ahead of spawn so it's visible
    if (entryIdx === 0 && entryDistM === 0) {
      // Find a point ~35m ahead on the track
      let aheadIdx = 0;
      let aheadDist = 0;
      for (let i = 1; i < cumDist.length; i++) {
        if (cumDist[i] >= 35) {
          aheadIdx = i;
          aheadDist = cumDist[i];
          break;
        }
      }
      
      if (aheadIdx > 0) {
        const signPt = samples[aheadIdx];
        const prevPt = samples[Math.max(0, aheadIdx - 5)];
        
        // Calculate direction vector (approach direction from spawn)
        const dx = signPt.x - prevPt.x;
        const dz = signPt.z - prevPt.z;
        const len = Math.sqrt(dx * dx + dz * dz);
        
        if (len > 0) {
          // Perpendicular offset: RIGHT side of road (positive perpendicular)
          const perpX = dz / len;   // Perpendicular right
          const perpZ = -dx / len;
          
          const signX = signPt.x + perpX * sideM;
          const signZ = signPt.z + perpZ * sideM;
          const signY = groundHeightFn(signX, signZ) + 0.1;
          
          const entrySign = createSignPost(village.name, false, 'e' + village.entry_km, signScale);
          entrySign.position.set(signX, signY, signZ);
          
          // Orient sign to face approaching rider (perpendicular to road, facing back toward spawn)
          // The sign should face toward the prevPt (spawn direction)
          const toRiderX = prevPt.x - signX;
          const toRiderZ = prevPt.z - signZ;
          const angle = Math.atan2(toRiderX, toRiderZ);
          entrySign.rotation.y = angle;
          
          // Debug: check if sign faces rider
          const signNormalX = Math.sin(angle);
          const signNormalZ = Math.cos(angle);
          const toRiderLen = Math.sqrt(toRiderX * toRiderX + toRiderZ * toRiderZ);
          const dotProduct = (signNormalX * toRiderX + signNormalZ * toRiderZ) / toRiderLen;
          console.log(`  → Start sign dot product (should be >0.5): ${dotProduct.toFixed(2)}`);
          
          scene.add(entrySign);
          (window._signGroups = window._signGroups || []).push(entrySign);
          console.log(`  → Start sign placed at ${aheadDist.toFixed(0)}m ahead, world pos: (${signX.toFixed(1)}, ${signY.toFixed(1)}, ${signZ.toFixed(1)})`);
          signs.push({
            name: village.name,
            type: 'entry',
            position: { x: signPt.x, z: signPt.z },
            distanceM: aheadDist,
            announced: false,
            pass: village.pass
          });
        }
      }
    } else if (entryIdx > 0) {
      // Normal entry sign placement (not at spawn). Compact routes set the panel ahead
      // of the entry and farther from the centreline so the chase camera keeps it in frame.
      let placeIdx = entryIdx;
      if (leadM > 0) {
        const want = Math.min(totalDist - 1, entryDistM + leadM);
        const found = cumDist.findIndex((d) => d >= want);
        if (found > 0) placeIdx = found;
      }
      const entryPt = samples[placeIdx];
      const prevPt = samples[Math.max(0, placeIdx - 5)];
      
      // Calculate direction vector (approach direction)
      const dx = entryPt.x - prevPt.x;
      const dz = entryPt.z - prevPt.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      
      if (len > 0) {
        // Perpendicular offset: RIGHT side of road
        const perpX = dz / len;
        const perpZ = -dx / len;
        
        const signX = entryPt.x + perpX * sideM;
        const signZ = entryPt.z + perpZ * sideM;
        const signY = groundHeightFn(signX, signZ) + 0.1;
        
        const entrySign = createSignPost(village.name, false, 'e' + village.entry_km, signScale);
        entrySign.position.set(signX, signY, signZ);
        
        // Orient sign to face approaching rider (toward prevPt direction)
        const toRiderX = prevPt.x - signX;
        const toRiderZ = prevPt.z - signZ;
        const angle = Math.atan2(toRiderX, toRiderZ);
        entrySign.rotation.y = angle;
        
        scene.add(entrySign);
        (window._signGroups = window._signGroups || []).push(entrySign);
        console.log(`  → Entry sign at ${village.entry_km} km, world pos: (${signX.toFixed(1)}, ${signY.toFixed(1)}, ${signZ.toFixed(1)})`);
        signs.push({
          name: village.name,
          type: 'entry',
          position: { x: entryPt.x, z: entryPt.z },
          distanceM: entryDistM,
          announced: false,
          pass: village.pass
        });
      }
    }
    
    // Place exit sign — disabled in v0.5.70: only village entry signs are shown
    if (SHOW_EXIT_SIGNS && exitIdx < samples.length - 1) {
      const exitPt = samples[exitIdx];
      const nextPt = samples[Math.min(samples.length - 1, exitIdx + 5)];
      
      // Calculate direction vector (departure direction)
      const dx = nextPt.x - exitPt.x;
      const dz = nextPt.z - exitPt.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      
      if (len > 0) {
        // Perpendicular offset: RIGHT side of road
        const perpX = dz / len;
        const perpZ = -dx / len;
        
        const signX = exitPt.x + perpX * sideM;
        const signZ = exitPt.z + perpZ * sideM;
        const signY = groundHeightFn(signX, signZ) + 0.1;
        
        const exitSign = createSignPost(village.name, true, 'x' + village.exit_km, signScale);
        exitSign.position.set(signX, signY, signZ);
        
        // Orient sign to face departing rider (toward nextPt direction, rider's leaving direction)
        const toRiderX = nextPt.x - signX;
        const toRiderZ = nextPt.z - signZ;
        const angle = Math.atan2(toRiderX, toRiderZ);
        exitSign.rotation.y = angle;
        
        scene.add(exitSign);
        (window._signGroups = window._signGroups || []).push(exitSign);
        console.log(`  → Exit sign at ${village.exit_km} km, world pos: (${signX.toFixed(1)}, ${signY.toFixed(1)}, ${signZ.toFixed(1)})`);
        signs.push({
          name: village.name,
          type: 'exit',
          position: { x: exitPt.x, z: exitPt.z },
          distanceM: exitDistM,
          announced: false,
          pass: village.pass
        });
      }
    }
  }
  
  console.log(`✓ Placed ${signs.length} village signs total`);
  
  // Debug summary: show sign positions vs nearest road point
  console.log('\n=== Village Signs Summary ===');
  signs.forEach((s, i) => {
    const roadPt = samples.find(pt => 
      Math.abs(pt.x - s.position.x) < 10 && Math.abs(pt.z - s.position.z) < 10
    ) || samples[0];
    const distToRoad = Math.sqrt(
      (s.position.x - roadPt.x) ** 2 + (s.position.z - roadPt.z) ** 2
    );
    console.log(`${i + 1}. ${s.name} (${s.type}) at ${(s.distanceM / 1000).toFixed(2)} km`);
    console.log(`   Sign world pos: (${s.position.x.toFixed(1)}, ?, ${s.position.z.toFixed(1)})`);
    console.log(`   Nearest road: (${roadPt.x.toFixed(1)}, ?, ${roadPt.z.toFixed(1)}), dist: ${distToRoad.toFixed(1)}m`);
  });
  console.log('=========================\n');
  
  return signs;
}

// Check if rider is near any sign (for toast notifications)
export function checkSignProximity(riderPos, signs, distanceAlongTrack) {
  const ANNOUNCE_DISTANCE = 50; // meters
  const announcements = [];
  
  for (const sign of signs) {
    if (!sign.announced && sign.type === 'entry') {
      const dx = riderPos.x - sign.position.x;
      const dz = riderPos.z - sign.position.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      
      if (dist < ANNOUNCE_DISTANCE) {
        sign.announced = true;
        const passInfo = sign.pass ? ` (${sign.pass}${sign.pass === 1 ? 'st' : sign.pass === 2 ? 'nd' : sign.pass === 3 ? 'rd' : 'th'} time)` : '';
        announcements.push(`Entering ${sign.name}${passInfo}`);
      }
    }
  }
  
  return announcements;
}

// Reset announcement flags (e.g., when starting a new ride)
export function resetSignAnnouncements(signs) {
  for (const sign of signs) {
    sign.announced = false;
  }
}
