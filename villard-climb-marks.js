// Mid-climb landmarks on Villard-Reculas: dry-stone walls, poles, and hamlet signs.
// Placed beside the road so the chase camera reads a marker every few hundred metres.
import * as THREE from 'three';
import { sampleTrack } from './gpx.js';

function canvasStone() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#8d877c';
  g.fillRect(0, 0, 128, 128);
  let s = 91;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let y = 0; y < 128; y += 14) {
    let x = (y % 28 === 0) ? 0 : -8;
    while (x < 128) {
      const w = 16 + rnd() * 18;
      const v = 120 + rnd() * 50;
      g.fillStyle = `rgb(${v},${v * 0.96},${v * 0.88})`;
      g.fillRect(x + 1, y + 1, w - 2, 11);
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
}

function signTexture(name) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#fbf8f0';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#d8262e';
  g.lineWidth = 22;
  g.strokeRect(16, 16, 480, 224);
  g.fillStyle = '#24262c';
  g.font = '900 72px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 256, 128, 470);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function placeBeside(track, terrain, dist, side, offset) {
  const sm = sampleTrack(track, dist);
  const nx = -sm.dir.z * side, nz = sm.dir.x * side;
  const x = sm.pos.x + nx * offset, z = sm.pos.z + nz * offset;
  if (terrain.distTo && terrain.distTo(x, z) < 3.6) return null;
  if (terrain.waterAt && terrain.waterAt(x, z)) return null;
  const y = terrain.heightAt(x, z);
  return { x, y, z, dir: sm.dir, roadY: sm.pos.y };
}

function addWallRun(group, track, terrain, stone, from, to, side, offset) {
  let walls = 0;
  for (let d = from; d < to; d += 3.2) {
    const p = placeBeside(track, terrain, d, side, offset);
    if (!p) continue;
    const h = 1.05 + ((d / 3.2) % 3) * 0.06;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, h, 3.3), stone);
    mesh.position.set(p.x, p.y + h * 0.45, p.z);
    mesh.rotation.y = Math.atan2(p.dir.x, p.dir.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    walls++;
  }
  return walls;
}

function addPole(group, track, terrain, wood, dist, side) {
  const p = placeBeside(track, terrain, dist, side, 8.6);
  if (!p) return 0;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 6.2, 7), wood);
  pole.position.set(p.x, p.y + 3.1, p.z);
  pole.castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.16), wood);
  arm.position.set(p.x, p.y + 5.85, p.z);
  arm.rotation.y = Math.atan2(p.dir.x, p.dir.z) + Math.PI / 2;
  group.add(pole, arm);
  return 1;
}

function addHamletSign(group, track, terrain, wood, dist, side, name) {
  // Road-scale panel on the verge, close enough that the chase frame keeps the whole name.
  const sp = placeBeside(track, terrain, dist, side, 4.7);
  if (!sp) return false;
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.85, 0.12), wood);
  const postR = postL.clone();
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(3.35, 1.28),
    new THREE.MeshStandardMaterial({ map: signTexture(name), roughness: 0.7, side: THREE.DoubleSide }),
  );
  const yaw = Math.atan2(-sp.dir.x, -sp.dir.z);
  const px = Math.cos(yaw), pz = -Math.sin(yaw);
  postL.position.set(sp.x - px * 1.52, sp.y + 0.92, sp.z - pz * 1.52);
  postR.position.set(sp.x + px * 1.52, sp.y + 0.92, sp.z + pz * 1.52);
  panel.position.set(sp.x, sp.y + 2.15, sp.z);
  panel.rotation.y = yaw;
  postL.rotation.y = postR.rotation.y = yaw;
  group.add(postL, postR, panel);
  return true;
}

export function addVillardClimbMarks(scene, track, terrain) {
  const group = new THREE.Group();
  group.name = 'villard-climb-marks';
  const stone = new THREE.MeshStandardMaterial({ map: canvasStone(), roughness: 1, color: 0xcfc6b6 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6d4a30, roughness: 0.9 });
  const L = track.length;
  let walls = 0, poles = 0, signs = 0;

  // Readable stretches through the open climb, denser around 5.5–6.2 km.
  const runs = [
    [4520, 4620, -1], [4980, 5080, 1], [5420, 5520, -1],
    [5680, 5840, 1], [6120, 6220, -1], [6580, 6680, 1],
    [7040, 7140, -1], [7520, 7620, 1], [8080, 8180, -1],
    [8560, 8660, 1], [9080, 9180, -1], [9520, 9620, 1],
  ];
  for (const [a, b, side] of runs) {
    if (a > L - 900) continue;
    walls += addWallRun(group, track, terrain, stone, a, Math.min(b, L - 800), side, 5.0);
  }

  for (let d = 4300; d < Math.min(L - 700, 10000); d += 150) {
    const side = ((d / 150) | 0) % 2 === 0 ? 1 : -1;
    poles += addPole(group, track, terrain, wood, d, side);
  }
  poles += addPole(group, track, terrain, wood, 5560, -1);
  poles += addPole(group, track, terrain, wood, 5740, 1);
  poles += addPole(group, track, terrain, wood, 5920, -1);

  // Hamlet name on the approach to the 5.8 km stretch, far enough ahead to read before passing.
  if (addHamletSign(group, track, terrain, wood, Math.min(L - 200, 5724), -1, 'LE BOULANGEARD')) signs++;

  scene.add(group);
  const info = { walls, poles, signs };
  console.log('Villard climb marks:', JSON.stringify(info));
  if (typeof window !== 'undefined') window._villardClimbMarks = info;
  return info;
}
