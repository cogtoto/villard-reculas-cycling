// Norman village churches — toon style (cel-shaded stone, slate spire, outlines).
// All churches are merged into 2 meshes (+2 outline meshes) to keep draw calls low.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PAL, toonMat, makeOutline, setCentroidOutlineDir } from './normandy-toon.js';

let seed = 913;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// one part = geometry in church-local space with its own outline direction
function part(geo, x, y, z, cy = 0, ry = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  setCentroidOutlineDir(g, 0, cy, 0);
  if (ry) { g.rotateY(ry); rotDir(g, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry)); }
  g.translate(x, y, z);
  return g;
}
// applyMatrix4/rotate do not touch custom attributes: rotate the outline directions too
function rotDir(g, q) {
  const a = g.attributes.outlineDir, v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyQuaternion(q); a.setXYZ(i, v.x, v.y, v.z); }
}
function prism(w, h, d) {
  // gable roof: ridge along Z
  const v = [-w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, 0, d / 2, -w / 2, 0, d / 2, 0, h, -d / 2, 0, h, d / 2];
  const tri = [0, 4, 1, 3, 2, 5, 0, 3, 5, 0, 5, 4, 1, 4, 5, 1, 5, 2];
  const pos = []; for (const i of tri) pos.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

// Church local frame: nave along Z, west tower at -Z. Footprint ~8 x 24 m, spire ~25 m.
function churchParts() {
  const stone = [
    part(new THREE.BoxGeometry(8, 7, 16), 0, 0, 1, 0).translate(0, 3.5, 0),          // nave
    part(new THREE.BoxGeometry(6, 5.5, 5), 0, 0, 11.4, 0).translate(0, 2.75, 0),      // choir
    part(new THREE.BoxGeometry(5, 14, 5), 0, 0, -9.5, 0).translate(0, 7, 0),         // tower
    part(new THREE.BoxGeometry(5.6, 0.6, 5.6), 0, 14, -9.5, 0),                      // cornice
  ];
  const slate = [
    part(prism(8.8, 4.6, 16.6), 0, 7, 1, 1.5),                                        // nave roof
    part(prism(6.6, 3.6, 5.4), 0, 5.5, 11.5, 1.2),                                    // choir roof
    part(new THREE.ConeGeometry(3.6, 10, 4, 1), 0, 19.3, -9.5, 0, Math.PI / 4),        // spire
    part(new THREE.BoxGeometry(0.25, 2.2, 0.25), 0, 25.4, -9.5, 0),                   // cross
    part(new THREE.BoxGeometry(1.2, 0.25, 0.25), 0, 25.8, -9.5, 0),
    part(new THREE.BoxGeometry(1.6, 2.8, 0.3), 0, 1.4, -12.05, 0),                    // door
    part(new THREE.BoxGeometry(1.0, 1.6, 0.3), 0, 10.5, -12.05, 0),                   // belfry openings
    part(new THREE.BoxGeometry(0.3, 1.6, 1.0), 2.55, 10.5, -9.5, 0),
    part(new THREE.BoxGeometry(0.3, 1.6, 1.0), -2.55, 10.5, -9.5, 0),
    ...[-4, 0, 4].flatMap((z) => [part(new THREE.BoxGeometry(0.3, 2.6, 1.1), 4.05, 4.2, z + 1, 0), part(new THREE.BoxGeometry(0.3, 2.6, 1.1), -4.05, 4.2, z + 1, 0)]), // nave windows
  ];
  return { stone, slate };
}

export function addNormandyChurches(scene, track, terrain, sites = null) {
  if (sites && sites.length) return placeChurches(scene, terrain, sites);
  if (!terrain.houses || terrain.houses.length === 0) { console.log('No villages found for churches'); return 0; }

  // Group houses into village clusters (100 m)
  const villages = [], visited = new Set();
  terrain.houses.forEach((house, i) => {
    if (visited.has(i)) return;
    const cluster = [house]; visited.add(i);
    terrain.houses.forEach((other, j) => {
      if (i === j || visited.has(j)) return;
      if (Math.hypot(house.x - other.x, house.z - other.z) < 100) { cluster.push(other); visited.add(j); }
    });
    if (cluster.length >= 2) villages.push(cluster);
  });
  // biggest villages first; at most one church per 900 m so they stay landmarks
  villages.sort((a, b) => b.length - a.length);

  const auto = [];
  for (const cluster of villages) {
    const cx = cluster.reduce((s, h) => s + h.x, 0) / cluster.length, cz = cluster.reduce((s, h) => s + h.z, 0) / cluster.length;
    if (auto.some((p) => Math.hypot(p.x - cx, p.z - cz) < 900)) continue;
    let best = null;
    for (let t = 0; t < 60 && !best; t++) {
      const a = rand() * Math.PI * 2, r = 10 + rand() * 70, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const dRoad = terrain.distTo(x, z);
      if (dRoad < 24 || dRoad > 90) continue;                                  // visible from the road, never on it
      if (cluster.some((h) => Math.hypot(h.x - x, h.z - z) < 17)) continue;
      if (terrain.houses.some((h) => Math.hypot(h.x - x, h.z - z) < 15)) continue;
      if (terrain.slopeAt(x, z) > 0.18) continue;
      best = { x, z, dRoad };
    }
    if (!best) continue;
    auto.push({ x: best.x, z: best.z, rot: rand() * Math.PI * 2 });
  }
  return placeChurches(scene, terrain, auto);
}

function placeChurches(scene, terrain, sites) {
  const stoneParts = [], slateParts = [], placed = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const best of sites) {
    // lowest ground under the footprint so nothing floats
    const c = Math.cos(best.rot), sn = Math.sin(best.rot);
    let y = Infinity; for (const [ox, oz] of [[0, 0], [4, 13], [-4, 13], [4, -12], [-4, -12]]) y = Math.min(y, terrain.heightAt(best.x + ox * c + oz * sn, best.z - ox * sn + oz * c));
    q.setFromAxisAngle(up, best.rot); m.compose(new THREE.Vector3(best.x, y - 0.3, best.z), q, new THREE.Vector3(1, 1, 1));
    const { stone, slate } = churchParts();
    for (const g of stone) { g.applyMatrix4(m); rotDir(g, q); stoneParts.push(g); }
    for (const g of slate) { g.applyMatrix4(m); rotDir(g, q); slateParts.push(g); }
    placed.push(best);
  }
  if (!placed.length) return 0;
  const mk = (parts, mat) => {
    const geo = mergeGeometries(parts);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh); scene.add(makeOutline(mesh));
    return mesh;
  };
  mk(stoneParts, toonMat({ color: PAL.stone }));
  mk(slateParts, toonMat({ color: PAL.slate }));
  if (localStorage.getItem('vv.debug') === '1') window._churches = placed;
  return placed.length;
}
