// Normandy route from real IGN data (BD TOPO V3, baked in public/normandy-ign.json):
// the Charentonne and the brooks (carved valley + toon water), lakes, bridges,
// side lanes. Buildings / landmarks / cars live in normandy-ign-build.js.
// Everything is merged per 600 m tile; nothing is fetched at ride time.
import * as THREE from 'three';
import { toonMat, makeOutline, setCentroidOutlineDir } from './normandy-toon.js';

const R = 6371000;
export function makeProj(origin) {
  const k = Math.cos((origin.lat0 * Math.PI) / 180);
  const toXZ = (lon, lat) => [((lon - origin.lon0) * Math.PI / 180) * R * k, -((lat - origin.lat0) * Math.PI / 180) * R];
  const toLL = (x, z) => [origin.lon0 + (x / (R * k)) * 180 / Math.PI, origin.lat0 - (z / R) * 180 / Math.PI];
  return { toXZ, toLL };
}

// ---------- small spatial hash of segments ----------
export class SegIndex {
  constructor(cell = 40) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return i * 73856093 ^ j * 19349663; }
  add(ax, az, bx, bz, data) {
    const c = this.cell, i0 = Math.floor(Math.min(ax, bx) / c), i1 = Math.floor(Math.max(ax, bx) / c), j0 = Math.floor(Math.min(az, bz) / c), j1 = Math.floor(Math.max(az, bz) / c);
    const s = { ax, az, bx, bz, data };
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = this.key(i, j); let l = this.map.get(k); if (!l) this.map.set(k, l = []); l.push(s); }
  }
  // calls fn(seg, dist, t) for every segment within r
  near(x, z, r, fn) {
    const c = this.cell, i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c);
    const seen = new Set();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.map.get(this.key(i, j)); if (!l) continue;
      for (const s of l) {
        if (seen.has(s)) continue; seen.add(s);
        const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2));
        const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
        if (d <= r) fn(s, d, t);
      }
    }
  }
}

// road (the ridden track) helper: distance, height and side of a point
export function makeRoadQuery(track) {
  const idx = new SegIndex(30), { pts, cum } = track;
  for (let i = 0; i < pts.length - 1; i++) idx.add(pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z, i);
  const q = (x, z, r = 60) => {
    let best = { d: Infinity, y: 0, i: 0, t: 0, s: 0 };
    idx.near(x, z, r, (s, d, t) => { if (d < best.d) best = { d, i: s.data, t }; });
    if (best.d === Infinity) return { d: Infinity, y: 0, along: 0 };
    const A = pts[best.i], B = pts[best.i + 1];
    best.y = A.y + (B.y - A.y) * best.t; best.along = cum[best.i] + (cum[best.i + 1] - cum[best.i]) * best.t;
    best.px = A.x + (B.x - A.x) * best.t; best.pz = A.z + (B.z - A.z) * best.t;
    return best;
  };
  // segment crossings of a polyline with the track
  const crossings = (line) => {
    const out = [];
    for (let k = 0; k < line.length - 1; k++) {
      const a = line[k], b = line[k + 1];
      idx.near((a.x + b.x) / 2, (a.z + b.z) / 2, Math.hypot(b.x - a.x, b.z - a.z) / 2 + 1, (s) => {
        const d1x = b.x - a.x, d1z = b.z - a.z, d2x = s.bx - s.ax, d2z = s.bz - s.az, den = d1x * d2z - d1z * d2x;
        if (Math.abs(den) < 1e-9) return;
        const u = ((s.ax - a.x) * d2z - (s.az - a.z) * d2x) / den, v = ((s.ax - a.x) * d1z - (s.az - a.z) * d1x) / den;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) out.push({ k, u, x: a.x + d1x * u, z: a.z + d1z * u, ti: s.data, tv: v });
      });
    }
    return out;
  };
  return { q, crossings, idx };
}

const smooth01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function pointInPoly(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// ---------- water: river lines with a level profile, lakes, valley field ----------
// demMin(x,z,r): lowest DEM height in a disc (raw terrain, before road fitting)
export function prepareWater(ign, track, demAt) {
  const { toXZ } = makeProj(track.origin), road = makeRoadQuery(track);
  const lines = [], idx = new SegIndex(40), stats = { lines: 0, samples: 0, crossings: [], pushed: 0, lakes: 0 };
  const demMin = (x, z, r) => { let m = demAt(x, z); for (let a = 0; a < 8; a++) { const c = Math.cos(a * Math.PI / 4) * r, s = Math.sin(a * Math.PI / 4) * r; m = Math.min(m, demAt(x + c, z + s), demAt(x + c * 0.5, z + s * 0.5)); } return m; };
  for (const rv of ign.rivers) {
    const raw = rv.pts.map(([lon, lat]) => { const [x, z] = toXZ(lon, lat); return { x, z }; });
    // resample every 4 m
    const P = [];
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i], b = raw[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 5));
      for (let k = 0; k < n; k++) P.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
    }
    P.push(raw[raw.length - 1]);
    const w = rv.w, main = rv.w >= 6;
    // crossings with the ridden road -> bridges (main river) or culverts (brooks)
    const cr = road.crossings(P);
    
    // keep the water off the road: brooks stop short of it, the river is nudged sideways
    const cut = new Uint8Array(P.length), bridgeAt = new Float32Array(P.length).fill(1e9);
    let s = 0; const sAlong = P.map((p, i) => (i ? (s += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z)) : 0));
    for (const c of cr) { const ca = sAlong[c.k] + (sAlong[c.k + 1] - sAlong[c.k]) * c.u; c.s = ca; for (let i = 0; i < P.length; i++) bridgeAt[i] = Math.min(bridgeAt[i], Math.abs(sAlong[i] - ca)); }
    for (let i = 0; i < P.length; i++) {
      const p = P[i], r = road.q(p.x, p.z, 40);
      p.rd = r.d; p.ry = r.y;
      if (bridgeAt[i] < w / 2 + 3) continue;
      const need = w / 2 + 4.6;
      if (r.d < need) {
        if (!main) { cut[i] = 1; continue; }
        const dx = p.x - r.px, dz = p.z - r.pz, L = Math.hypot(dx, dz) || 1;
        p.x = r.px + dx / L * need; p.z = r.pz + dz / L * need; p.rd = need; stats.pushed++;
      }
    }
    // level: lowest raw terrain around, below the banks, below the road nearby
    const lev = P.map((p) => demMin(p.x, p.z, Math.max(14, w * 1.5)) - (main ? 0.6 : 0.4));
    // light smoothing then the water only runs downhill (lines are digitised in the flow direction)
    const sm = lev.map((_, i) => { let a = 0, n = 0; for (let j = Math.max(0, i - 6); j <= Math.min(lev.length - 1, i + 6); j++) { a += lev[j]; n++; } return a / n; });
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.rd < 45) sm[i] = Math.min(sm[i], p.ry - (bridgeAt[i] < 25 ? 2.4 : 1.1)); }
    for (let i = 1; i < sm.length; i++) sm[i] = Math.min(sm[i], sm[i - 1]);
    for (let i = sm.length - 2; i >= 0; i--) sm[i] = Math.min(sm[i], sm[i + 1] + 0.004 * 5 + (bridgeAt[i] < 30 ? 0 : 0.002));
    // split into runs (brooks are cut where they meet the road)
    let run = [];
    const flush = () => {
      if (run.length >= 4) {
        const L = { w, main, name: rv.name, pts: run, id: lines.length, crossings: cr.filter((c) => run.some((q) => Math.abs(q.s - c.s) < 6)) };
        lines.push(L);
        for (let i = 0; i < run.length - 1; i++) idx.add(run[i].x, run[i].z, run[i + 1].x, run[i + 1].z, { L, i });
      }
      run = [];
    };
    for (let i = 0; i < P.length; i++) {
      if (cut[i]) { flush(); continue; }
      run.push({ x: P[i].x, z: P[i].z, y: sm[i], s: sAlong[i], bridge: bridgeAt[i] < w / 2 + 9 });
    }
    flush();
    if (main) stats.crossings.push(...cr.map((c) => ({ at: Math.round(road.q(c.x, c.z, 5).along || 0), x: Math.round(c.x), z: Math.round(c.z) })));
  }
  stats.lines = lines.length; stats.samples = lines.reduce((a, l) => a + l.pts.length, 0);

  // lakes / ponds: flat water at the lowest shore height
  const lakes = [];
  for (const wa of ign.waters || []) {
    const poly = wa.poly.map(([lon, lat]) => toXZ(lon, lat));
    let minR = Infinity, lo = Infinity, cx = 0, cz = 0, ry = Infinity;
    for (const [x, z] of poly) { const r = road.q(x, z, 60); if (r.d < minR) { minR = r.d; ry = r.y; } lo = Math.min(lo, demAt(x, z)); cx += x; cz += z; }
    if (minR < 9) continue;
    let level = lo - 0.45; if (minR < 50) level = Math.min(level, ry - 1.2);
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    lakes.push({ poly, level, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], c: [cx / poly.length, cz / poly.length] });
  }
  stats.lakes = lakes.length;
  const lakeAt = (x, z, m = 0) => { for (const L of lakes) { const b = L.box; if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) continue; if (pointInPoly(L.poly, x, z)) return L; } return null; };

  // nearest water of every line around a point
  const around = (x, z, r, fn) => idx.near(x, z, r, (sg, d, t) => { const { L, i } = sg.data, A = L.pts[i], B = L.pts[i + 1]; fn(L, d, A.y + (B.y - A.y) * t, A.bridge || B.bridge, i + t); });
  // ideal valley surface: channel inside, banks rising 1:6.5 outside (min over all nearby water)
  const BANK = 0.42, RISE = 0.155;
  const valley = (x, z) => {
    let v = Infinity;
    around(x, z, 60, (L, d, y) => {
      const hw = L.w / 2;
      let h;
      if (d < hw) { const u = d / hw; h = y - (L.main ? 1.1 : 0.55) * (1 - u * u) - 0.12; }
      else if (d < hw + 1.2) h = y - 0.12 + (d - hw) / 1.2 * (BANK + 0.12);
      else h = y + BANK + (d - hw - 1.2) * RISE;
      if (h < v) v = h;
    });
    const lk = lakeAt(x, z); if (lk) v = Math.min(v, lk.level - 0.6);
    return v;
  };
  // grid carve target (well below the refined valley so the coarse grid never pokes through it)
  const carve = (x, z) => {
    let v = Infinity, bridge = false;
    around(x, z, 70, (L, d, y, br) => { const hw = L.w / 2, h = y - 1.25 + Math.max(0, d - hw - (L.main ? 15 : 8)) * 0.26; if (h < v) { v = h; } if (br && d < hw + 10) bridge = true; });
    return { v, bridge };
  };
  // distance to the nearest water edge (negative = in the water)
  const wetDist = (x, z) => {
    let best = Infinity; around(x, z, 30, (L, d) => { best = Math.min(best, d - L.w / 2); });
    if (best > 0 && lakeAt(x, z, 2)) best = -1;
    return best;
  };
  const levelAt = (x, z) => { let best = Infinity, y = null; around(x, z, 40, (L, d, yy) => { if (d < best) { best = d; y = yy; } }); return y; };
  return { lines, lakes, lakeAt, valley, carve, wetDist, levelAt, around, road, stats, toXZ };
}

// ---------- terrain refinement along the water + toon water + bridges ----------
// grid: { heightAt(x,z) (post-carve), uv(x,z) -> [u,v], landMat }
export function addWater(scene, water, terrain, grid, opts = {}) {
  const TILE = 600, tiles = new Map();
  const T = (x, z, kind) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; let t = tiles.get(k); if (!t) tiles.set(k, t = {}); return t[kind] || (t[kind] = { p: [], n: [], uv: [], c: [], f: [], idx: [] }); };
  const stats = { stripTris: 0, waterTris: 0, bridges: 0, lakes: 0 };
  // --- valley strips (land refinement, same field texture as the terrain)
  for (const L of water.lines) {
    const hw = L.w / 2, W = L.main ? hw + 40 : L.w >= 6 ? hw + 30 : hw + 16;
    const offs = L.main ? [0, 0.6 * hw, hw, hw + 1.15, hw + 3, hw + 6, hw + 11, hw + 18, hw + 27, hw + 40]
      : L.w >= 6 ? [0, 0.6 * hw, hw, hw + 1.15, hw + 3, hw + 7, hw + 13, hw + 21, hw + 30]
      : [0, hw, hw + 1.15, hw + 3.5, hw + 8, hw + 16];
    const off = [...new Set(offs.map((o) => Math.min(o, W)))].sort((a, b) => a - b);
    const full = [...off.slice(1).reverse().map((o) => -o), ...off];
    const n = L.pts.length;
    for (let i0 = 0; i0 < n - 1; i0 += 24) {
      const i1 = Math.min(n - 1, i0 + 24), mid = L.pts[(i0 + i1) >> 1], B = T(mid.x, mid.z, 'strip');
      const base = B.p.length / 3, cols = full.length;
      for (let i = i0; i <= i1; i++) {
        const a = L.pts[Math.max(0, i - 1)], b = L.pts[Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z; const Ln = Math.hypot(tx, tz) || 1; tx /= Ln; tz /= Ln;
        const nx = -tz, nz = tx, p = L.pts[i];
        // per side: stop before the road (except under bridges)
        const lim = [W, W];
        for (const [si, sd] of [[0, -1], [1, 1]]) {
          for (let o = 2; o <= W; o += 2) { const x = p.x + nx * sd * o, z = p.z + nz * sd * o, r = water.road.q(x, z, 8); if (r.d < 4.4 && !p.bridge) { lim[si] = Math.max(hw + 1.5, o - 2); break; } }
        }
        for (const o of full) {
          const side = o < 0 ? 0 : 1, oo = Math.min(Math.abs(o), lim[side]) * Math.sign(o || 1);
          const x = p.x + nx * oo, z = p.z + nz * oo;
          const g = grid.heightAt(x, z), ao = Math.abs(oo);
          let y;
          if (ao >= lim[side] - 0.01 && ao > hw + 1.4) y = g + 0.03;                                   // seam onto the grid
          else if (ao <= hw + 1.1) y = water.valley(x, z);                                               // channel + bank lip
          else y = Math.max(g + 0.03, Math.min(water.valley(x, z), grid.natural(x, z) + 0.03), p.y + 0.42 - (ao - hw - 1.1) * 0.22); // banks meet the land (low levee if the land is lower)
          B.p.push(x, y, z); const [u, v] = grid.uv(x, z); B.uv.push(u, v);
        }
        if (i < i1) for (let c = 0; c < cols - 1; c++) { const k = base + (i - i0) * cols + c; B.idx.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols); }
      }
      stats.stripTris += (i1 - i0) * (cols - 1) * 2;
    }
  }
  // --- water ribbons (vertex colour: deep middle, light edges, foam line; aFlow for the animated streaks)
  const deep = new THREE.Color(0x3d93c9), mid = new THREE.Color(0x5db3dc), edge = new THREE.Color(0x9ad6ea), foam = new THREE.Color(0xeefaff);
  for (const L of water.lines) {
    const hw = L.w / 2, n = L.pts.length;
    const across = [-1, -0.93, -0.55, 0, 0.55, 0.93, 1], ac = [foam, edge, mid, deep, mid, edge, foam];
    for (let i0 = 0; i0 < n - 1; i0 += 24) {
      const i1 = Math.min(n - 1, i0 + 24), m = L.pts[(i0 + i1) >> 1], B = T(m.x, m.z, 'water'), base = B.p.length / 3;
      for (let i = i0; i <= i1; i++) {
        const a = L.pts[Math.max(0, i - 1)], b = L.pts[Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z; const Ln = Math.hypot(tx, tz) || 1; tx /= Ln; tz /= Ln;
        const p = L.pts[i], y = p.y + (L.main ? 0.02 : 0);
        across.forEach((u, j) => { const o = u * (hw + 0.35); B.p.push(p.x - tz * o, y, p.z + tx * o); B.c.push(ac[j].r, ac[j].g, ac[j].b); B.f.push(p.s, u); });
        if (i < i1) for (let c = 0; c < across.length - 1; c++) { const k = base + (i - i0) * across.length + c; B.idx.push(k, k + 1, k + across.length, k + 1, k + across.length + 1, k + across.length); }
      }
      stats.waterTris += (i1 - i0) * (across.length - 1) * 2;
    }
  }
  // --- lakes: flat polygons, a bit wider than the IGN outline (the shore is where the terrain meets the water)
  for (const lk of water.lakes) {
    const sh = new THREE.Shape(lk.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(sh, 2); const pos = g.attributes.position;
    // inflate from the centroid by ~5 m
    const B = T(lk.c[0], lk.c[1], 'water'), base = B.p.length / 3;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = -pos.getY(i), dx = x - lk.c[0], dz = z - lk.c[1], L = Math.hypot(dx, dz) || 1;
      B.p.push(x + dx / L * 5, lk.level, z + dz / L * 5); const c = L > 25 ? deep : mid; B.c.push(c.r, c.g, c.b); B.f.push(x * 0.7, z * 0.05);
    }
    const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) B.idx.push(base + ix[i], base + ix[i + 2], base + ix[i + 1]);
    stats.lakes++;
  }
  // --- meshes
  const uTime = { value: 0 };
  const waterMat = toonMat({ vertexColors: true });
  waterMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute vec2 aFlow;\nvarying vec2 vFlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;');
    sh.fragmentShader = 'uniform float uTime;\nvarying vec2 vFlow;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float lf = vFlow.y * 3.0 + 3.0, lane = floor(lf), lp = fract(lf);
  float ph = fract(sin(lane * 12.9898 + 3.7) * 43758.5453);
  float st = fract(vFlow.x * (0.022 + ph * 0.012) - uTime * (0.12 + ph * 0.07) + ph * 7.0);
  float k = smoothstep(0.3, 0.42, lp) * (1.0 - smoothstep(0.58, 0.7, lp)) * smoothstep(0.0, 0.06, st) * (1.0 - smoothstep(0.22, 0.34, st)) * step(abs(vFlow.y), 0.75) * step(0.4, ph);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.97, 1.0), k * 0.6);`);
  };
  waterMat.customProgramCacheKey = () => 'toonWater';
  const chunks = [];
  for (const t of tiles.values()) for (const [kind, A] of Object.entries(t)) {
    if (!A.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3));
    if (kind === 'strip') g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2));
    else { g.setAttribute('color', new THREE.Float32BufferAttribute(A.c, 3)); g.setAttribute('aFlow', new THREE.Float32BufferAttribute(A.f, 2)); }
    g.setIndex(A.idx); g.computeVertexNormals();
    if (kind === 'water') { const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); }
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, kind === 'strip' ? grid.stripMat : waterMat);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    if (kind === 'water') { mesh.renderOrder = 1; mesh.onBeforeRender = () => { uTime.value = performance.now() / 1000; }; }
    scene.add(mesh);
    chunks.push({ mesh, far: kind === 'strip' ? 2600 : 2200, center: g.boundingSphere.center, radius: g.boundingSphere.radius });
  }
  (window._coastUpdaters = window._coastUpdaters || []).push((camera) => {
    const cp = camera.position;
    for (const ch of chunks) ch.mesh.visible = Math.max(0, Math.hypot(ch.center.x - cp.x, ch.center.z - cp.z) - ch.radius) < ch.far;
  });
  stats.meshes = chunks.length;
  stats.bridges = addBridges(scene, water, terrain, grid);
  return stats;
}

// ---------- stone bridges where the road crosses the Charentonne ----------
function addBridges(scene, water, terrain, grid) {
  const parts = [], stone = new THREE.Color(0xe2d6bd), stoneDark = new THREE.Color(0xc9b999), cap = new THREE.Color(0xf1ead8);
  const P = [], N = [], C = [], D = [];
  const addGeo = (g, col, m) => {
    const gg = g.index ? g.toNonIndexed() : g; gg.applyMatrix4(m); gg.computeVertexNormals(); gg.computeBoundingBox();
    const ctr = gg.boundingBox.getCenter(new THREE.Vector3()), p = gg.attributes.position, n = gg.attributes.normal;
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(col.r, col.g, col.b); const dx = p.getX(i) - ctr.x, dy = p.getY(i) - ctr.y, dz = p.getZ(i) - ctr.z, L = Math.hypot(dx, dy, dz) || 1; D.push(dx / L, dy / L, dz / L); }
  };
  const done = [];
  let count = 0;
  for (const L of water.lines) {
    if (!L.main) continue;
    for (const c of L.crossings) {
      if (done.some((q) => Math.hypot(q[0] - c.x, q[1] - c.z) < 20)) continue; done.push([c.x, c.z]);
      const r = water.road.q(c.x, c.z, 6); if (!(r.d < 6)) continue;
      const tr = water.road; const { pts } = terrain._track;
      const A = pts[r.i], B = pts[r.i + 1]; let tx = B.x - A.x, tz = B.z - A.z; const Ln = Math.hypot(tx, tz) || 1; tx /= Ln; tz /= Ln;
      const lev = water.levelAt(c.x, c.z) ?? (r.y - 2.4);
      // span: walk along the road until the refined ground is back near road level
      const span = [0, 0];
      for (const [si, sd] of [[0, -1], [1, 1]]) {
        let o = L.w / 2 + 1;
        for (; o < L.w / 2 + 12; o += 1) { const x = c.x + tx * sd * o, z = c.z + tz * sd * o, q = tr.q(x, z, 6), v = Math.min(water.valley(x, z), terrain.heightAt(x, z) + 10); if (v > q.y - 0.75) break; }
        span[si] = o;
      }
      const len = span[0] + span[1], cx = c.x + tx * (span[1] - span[0]) / 2, cz = c.z + tz * (span[1] - span[0]) / 2;
      const q = tr.q(cx, cz, 6), deck = q.y + 0.04, H = Math.max(1.6, deck - lev + 0.6);
      const rot = Math.atan2(tx, tz); // local Z = along the road
      const M = (lx, ly, lz) => new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz));
      // side elevations with arch(es): a shape in the (along-road, height) plane, extruded across the road
      const archW = Math.min(L.w + 2, len - 2), rise = Math.min(H - 0.5, archW / 2);
      // top edge follows the road profile (a few cm under the tarmac, so the road stays on top)
      const top = []; for (let k = 0; k <= 8; k++) { const lz = -len / 2 + (k / 8) * len; top.push([lz, tr.q(cx + tx * lz, cz + tz * lz, 6).y - 0.07]); }
      const foot = lev - 1.2;
      const sh = new THREE.Shape(); sh.moveTo(-len / 2, foot); sh.lineTo(len / 2, foot);
      for (let k = 8; k >= 0; k--) sh.lineTo(top[k][0], top[k][1]);
      sh.lineTo(-len / 2, foot);
      const hole = new THREE.Path(), by = lev - 0.9, spring = Math.max(by + 0.6, deck - H + (H - rise) * 0.7);
      hole.moveTo(-archW / 2, by); hole.lineTo(archW / 2, by); hole.lineTo(archW / 2, spring);
      for (let k = 1; k < 12; k++) { const a = (k / 12) * Math.PI; hole.lineTo(Math.cos(a) * archW / 2, spring + Math.sin(a) * Math.min(rise, deck - 0.9 - spring)); }
      hole.lineTo(-archW / 2, spring); hole.lineTo(-archW / 2, by); sh.holes.push(hole);
      const ex = new THREE.ExtrudeGeometry(sh, { depth: 5.4, bevelEnabled: false, curveSegments: 4 });
      ex.rotateY(-Math.PI / 2); ex.translate(2.7, 0, 0); // shape x -> along road (local z), extruded across (local x)
      addGeo(ex, stone, M(0, 0, 0));
      // parapets with a light coping, following the road, and end posts
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 8; k++) {
          const [z0, y0] = top[k], [z1, y1] = top[k + 1], lz = (z0 + z1) / 2, yy = (y0 + y1) / 2 + 0.07, seg = z1 - z0 + 0.04, pitch = Math.atan2(y1 - y0, z1 - z0);
          const m = M(sx * 2.95, 0, lz).multiply(new THREE.Matrix4().makeTranslation(0, yy, 0)).multiply(new THREE.Matrix4().makeRotationX(-pitch));
          addGeo(new THREE.BoxGeometry(0.45, 0.85, seg), stoneDark, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.4, 0)));
          addGeo(new THREE.BoxGeometry(0.6, 0.14, seg), cap, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.88, 0)));
        }
        for (const k of [0, 8]) addGeo(new THREE.BoxGeometry(0.72, 1.3, 0.72), cap, M(sx * 2.95, top[k][1] + 0.62, top[k][0]));
      }
      count++;
    }
  }
  if (!P.length) return 0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(D, 3));
  const mesh = new THREE.Mesh(g, toonMat({ vertexColors: true })); mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh); scene.add(makeOutline(mesh));
  void setCentroidOutlineDir;
  return count;
}
