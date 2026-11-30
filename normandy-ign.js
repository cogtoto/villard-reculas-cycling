// Normandy route from real IGN data (BD TOPO V3, baked in public/normandy-ign.json):
// the Charentonne and the brooks (carved valley + toon water), lakes, bridges,
// side lanes. Buildings / landmarks / cars live in normandy-ign-build.js.
// Everything is merged per 600 m tile; nothing is fetched at ride time.
import * as THREE from 'three';
import { addRiverBeach } from './normandy-beach.js';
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
  const T = (x, z, kind) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; let t = tiles.get(k); if (!t) tiles.set(k, t = {}); return t[kind] || (t[kind] = { p: [], n: [], uv: [], f: [], e: [], idx: [] }); };
  const stats = { stripTris: 0, waterTris: 0, bridges: 0, lakes: 0 }, t0 = performance.now();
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
  // --- water ribbons. Painted in the shader (no vertex colours):
  //   aFlow = (metres along the line, metres across from the centre line)
  //   aEdge = (0 at the bank .. 1 mid-stream, metres to the bank, flow speed m/s)
  for (const L of water.lines) {
    const hw = L.w / 2, n = L.pts.length, R = hw + 0.35, spd = L.main ? 0.55 : L.w >= 6 ? 0.65 : 0.8;
    const across = [-1, -0.93, -0.8, -0.55, 0, 0.55, 0.8, 0.93, 1];
    for (let i0 = 0; i0 < n - 1; i0 += 24) {
      const i1 = Math.min(n - 1, i0 + 24), m = L.pts[(i0 + i1) >> 1], B = T(m.x, m.z, 'water'), base = B.p.length / 3;
      for (let i = i0; i <= i1; i++) {
        const a = L.pts[Math.max(0, i - 1)], b = L.pts[Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z; const Ln = Math.hypot(tx, tz) || 1; tx /= Ln; tz /= Ln;
        const p = L.pts[i], y = p.y + (L.main ? 0.02 : 0);
        for (const u of across) { const o = u * R; B.p.push(p.x - tz * o, y, p.z + tx * o); B.f.push(p.s, o); B.e.push(1 - Math.abs(u), (1 - Math.abs(u)) * R, spd); }
        if (i < i1) for (let c = 0; c < across.length - 1; c++) { const k = base + (i - i0) * across.length + c; B.idx.push(k, k + 1, k + across.length, k + 1, k + across.length + 1, k + across.length); }
      }
      stats.waterTris += (i1 - i0) * (across.length - 1) * 2;
    }
  }
  // --- lakes / ponds: a regular grid over the outline inflated by ~5 m (the shore is where the terrain meets the
  // water), so every vertex carries its distance to the IGN shore for the painted edge bands and foam
  const segD = (poly, x, z) => { let d = Infinity; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[j], [bx, bz] = poly[i]; const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)); d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t)); } return d; };
  // ponds are often smaller than the 30 m terrain grid, so they are draped on the rendered ground (exact
  // triangle height) inside the IGN outline: the shore is the outline itself, and the painted foam/rim sit on it
  const clipRect = (poly, x0, z0, x1, z1) => {
    let out = poly;
    for (const [ax, sgn, v] of [[0, 1, x0], [0, -1, x1], [1, 1, z0], [1, -1, z1]]) {
      const inp = out; out = []; if (!inp.length) break;
      for (let i = 0; i < inp.length; i++) {
        const P = inp[i], Q = inp[(i + 1) % inp.length], pin = (P[ax] - v) * sgn >= 0, qin = (Q[ax] - v) * sgn >= 0;
        if (pin) out.push(P);
        if (pin !== qin) { const t = (v - P[ax]) / (Q[ax] - P[ax]); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
      }
    }
    return out;
  };
  const yAt = grid.heightTri || grid.heightAt;
  const tL = performance.now();
  for (const lk of water.lakes) {
    const poly = lk.poly, xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const x0 = Math.min(...xs), z0 = Math.min(...zs), x1 = Math.max(...xs), z1 = Math.max(...zs);
    const S = (x1 - x0) * (z1 - z0) > 40000 ? 4 : 2.5;
    const nx = Math.ceil((x1 - x0) / S), nz = Math.ceil((z1 - z0) / S);
    const B = T(lk.c[0], lk.c[1], 'water');
    // signed distance to the shore on the grid nodes, computed once
    const NX = nx + 1, din = new Float32Array(NX * (nz + 1)); let dMax = 1;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * S, z = z0 + j * S, d = segD(poly, x, z) * (pointInPoly(poly, x, z) ? 1 : -1); din[j * NX + i] = d; if (d > dMax) dMax = d; }
    const vmap = new Map();
    const vert = (x, z, d) => {
      const key = `${x.toFixed(2)},${z.toFixed(2)}`; let v = vmap.get(key); if (v != null) return v;
      if (d == null) d = segD(poly, x, z);
      v = B.p.length / 3; vmap.set(key, v);
      B.p.push(x, yAt(x, z) + 0.1, z); B.f.push(x * 0.8 + z * 0.6, -x * 0.6 + z * 0.8);
      B.e.push(Math.min(1, d / Math.min(12, dMax * 0.75 + 0.5)), d, 0.12); return v;
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const cx0 = x0 + i * S, cz0 = z0 + j * S, cx1 = cx0 + S, cz1 = cz0 + S;
      const k00 = j * NX + i, k10 = k00 + 1, k01 = k00 + NX, k11 = k01 + 1, lim = S * 0.71;
      if (din[k00] > lim && din[k10] > lim && din[k01] > lim && din[k11] > lim) {
        const a = vert(cx0, cz0, din[k00]), b = vert(cx1, cz0, din[k10]), c = vert(cx0, cz1, din[k01]), d = vert(cx1, cz1, din[k11]);
        B.idx.push(a, c, b, b, c, d); stats.waterTris += 2; continue;
      }
      if (din[k00] < -S && din[k10] < -S && din[k01] < -S && din[k11] < -S) continue;   // well outside
      const cl = clipRect(poly, cx0, cz0, cx1, cz1); if (cl.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(cl.map(([x, z]) => new THREE.Vector2(x, z)), []);
      const ids = cl.map(([x, z]) => { const onCell = Math.abs(x - cx0) < 1e-6 || Math.abs(x - cx1) < 1e-6 || Math.abs(z - cz0) < 1e-6 || Math.abs(z - cz1) < 1e-6; return vert(x, z, onCell ? null : 0); });
      for (const [p, q, r] of tris) {
        const [ax, az] = cl[p], [bx, bz] = cl[q], [cx, cz] = cl[r];
        const cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);          // keep the faces pointing up
        if (Math.abs(cr) < 1e-6) continue;
        if (cr < 0) B.idx.push(ids[p], ids[q], ids[r]); else B.idx.push(ids[p], ids[r], ids[q]);
        stats.waterTris++;
      }
    }
    stats.lakes++;
  }
  stats.msLakes = Math.round(performance.now() - tL);
  // --- meshes: one painterly toon water material (flat bands, drifting foam slivers, bank + bridge foam)
  const uTime = { value: 0 }, MAXBR = 8, uBr = { value: Array.from({ length: MAXBR }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) }, uBrL = { value: new Array(MAXBR).fill(0) };
  const waterMat = toonMat({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  waterMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uBr = uBr; sh.uniforms.uBrL = uBrL;
    sh.vertexShader = 'attribute vec2 aFlow;\nattribute vec3 aEdge;\nvarying vec2 vFlow;\nvarying vec3 vEdge;\nvarying vec2 vWxz;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow; vEdge = aEdge; vWxz = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = `uniform float uTime;\nuniform vec4 uBr[${MAXBR}];\nuniform float uBrL[${MAXBR}];\nvarying vec2 vFlow;\nvarying vec3 vEdge;\nvarying vec2 vWxz;
float wH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wH(i), wH(i + vec2(1.0, 0.0)), f.x), mix(wH(i + vec2(0.0, 1.0)), wH(i + vec2(1.0, 1.0)), f.x), f.y); }
// one hand-drawn sliver per cell (cell = csz metres along x csz.y across): a tapered, slightly bent stroke
float wSliver(vec2 q, vec2 csz, float keep, float seed) {
  float row = floor(q.y / csz.y);
  q.x += wH(vec2(row, seed)) * csz.x;
  vec2 id = vec2(floor(q.x / csz.x), row), f = fract(q / csz);
  float r = wH(id + seed), r2 = wH(id + seed + 17.0), r3 = wH(id + seed + 41.0);
  if (r > keep) return 0.0;
  float len = 0.3 + 0.45 * r2, c0 = 0.5 - len * 0.5 + (r3 - 0.5) * (1.0 - len) * 0.9;
  float t = (f.x - c0) / len; if (t < 0.0 || t > 1.0) return 0.0;
  float y = f.y - 0.5 - (r3 - 0.5) * 0.35 - sin(t * 3.1416 + r2 * 6.0) * 0.18 * (r2 - 0.5);
  float th = (0.08 + 0.2 * r3) * pow(sin(t * 3.1416), 0.6) * (0.45 + 0.9 * wN(q * vec2(1.3, 5.0) + seed));
  return step(abs(y), th);
}
` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    float t = uTime, spd = vEdge.z, s = vFlow.x - t * spd, a = vFlow.y;
    vec3 cDeep = vec3(0.045, 0.300, 0.345), cMid = vec3(0.090, 0.440, 0.455), cLight = vec3(0.250, 0.640, 0.600);
    vec3 cFoam = vec3(0.900, 0.950, 0.920), cRim = vec3(0.040, 0.200, 0.230);
    // bridges: distance to the deck (across the road) and along it
    float brD = 1e3, brFoam = 0.0;
    for (int i = 0; i < ${MAXBR}; i++) {
      vec4 B = uBr[i]; vec2 d = vWxz - B.xy;
      float along = abs(dot(d, B.zw)), off = abs(dot(d, vec2(-B.w, B.z)));
      if (along < uBrL[i] * 0.5 + 1.0) brD = min(brD, off);
    }
    // flat painted bands, their borders wobbling slowly
    float wob = wN(vec2(s * 0.09, a * 0.35)) - 0.5, e = vEdge.x + wob * 0.16;
    vec3 col = e > 0.62 ? cDeep : e > 0.26 ? cMid : cLight;
    float fw = fwidth(e) * 1.2;
    float rimB = max(1.0 - smoothstep(0.0, fw, abs(e - 0.62)), 1.0 - smoothstep(0.0, fw, abs(e - 0.26)));
    col = mix(col, col * 0.86, rimB * 0.55);
    // highlight strokes (light turquoise) and white foam slivers drifting downstream
    float near = exp(-max(0.0, brD - 2.7) / 9.0);
    float hp = wN(vec2(s * 0.16, a * 0.75 + 5.0)) * 0.7 + wN(vec2(s * 0.5, a * 2.2)) * 0.3;
    col = mix(col, mix(col, cLight, 0.75), step(0.66, hp) * step(0.22, e));
    float lod = clamp(1.0 - (fwidth(vFlow.x) - 0.5) / 1.3, 0.0, 1.0);   // far away: no strokes (no shimmer), just the bands
    float hl = lod * wSliver(vec2(s, a + 0.3), vec2(9.0, 1.3), 0.3, 3.0) * step(0.18, e);
    col = mix(col, mix(cLight, cFoam, 0.3), hl);
    float fo = lod * wSliver(vec2(s, a), vec2(5.5, 1.2), 0.2 + 0.4 * near, 11.0) * step(0.12, e);
    col = mix(col, cFoam, fo);
    // bank: lacy irregular foam band, a dashed second fringe, and a thin dark toon rim at the shore
    float dm = vEdge.y, bn = wN(vec2(s * 0.55, a * 0.6 + 7.0)), bn2 = wN(vec2(s * 1.7, a * 1.3 + 3.0));
    float bw = 0.12 + 0.42 * bn * bn;
    col = mix(col, cFoam, step(dm, bw * (0.45 + 0.9 * bn2)));
    col = mix(col, cFoam, step(abs(dm - bw - 0.35 - 0.2 * bn2), 0.07) * step(0.55, bn2));
    col = mix(col, cRim, (1.0 - smoothstep(0.0, 0.12, dm)) * 0.75);
    // bridge: broken foam lines along both faces of the deck, where the stream meets the stones
    if (brD < 7.0) {
      float g = brD - 2.75, n1 = wN(vec2(vWxz.x + vWxz.y, t * 0.6) * 0.9);
      float n2 = wN(vec2(vWxz.x - vWxz.y, t * 0.4) * 2.3);
      col = mix(col, cFoam, step(g, 0.1 + 0.7 * n1 * n2 * 2.0) * step(-0.25, g) * step(0.3, n2));
      col = mix(col, cFoam, step(abs(g - 1.1 - 0.5 * n1), 0.08 + 0.06 * n1) * step(0.45, wN(vec2(vWxz.y * 1.3, vWxz.x * 1.3 - t))));
    }
    diffuseColor.rgb = col;
  }`);
  };
  waterMat.customProgramCacheKey = () => 'toonWaterAbeto';
  const chunks = [];
  for (const t of tiles.values()) for (const [kind, A] of Object.entries(t)) {
    if (!A.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3));
    if (kind === 'strip') g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2));
    else { g.setAttribute('aFlow', new THREE.Float32BufferAttribute(A.f, 2)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(A.e, 3)); }
    g.setIndex(A.idx);
    if (kind === 'water') g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(A.p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    else g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, kind === 'strip' ? grid.stripMat : waterMat);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    if (kind === 'water') { mesh.renderOrder = 1; mesh.onBeforeRender = () => { uTime.value = window._waterT ?? (performance.now() / 1000) % 3600; }; }
    scene.add(mesh);
    chunks.push({ mesh, far: kind === 'strip' ? 2600 : 2200, center: g.boundingSphere.center, radius: g.boundingSphere.radius });
  }
  (window._coastUpdaters = window._coastUpdaters || []).push((camera) => {
    const cp = camera.position;
    for (const ch of chunks) ch.mesh.visible = Math.max(0, Math.hypot(ch.center.x - cp.x, ch.center.z - cp.z) - ch.radius) < ch.far;
  });
  stats.meshes = chunks.length;
  const brs = addBridges(scene, water, terrain, grid);
  brs.slice(0, MAXBR).forEach((b, i) => { uBr.value[i].set(b.x, b.z, b.tx, b.tz); uBrL.value[i] = b.len; });
  stats.bridges = brs.length; window._waterBridges = brs;
  const beach = addRiverBeach(scene, water, terrain, grid, brs); stats.beachTris = beach ? Math.round(beach.tris) : 0;
  stats.ms = Math.round(performance.now() - t0);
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
  const out = [];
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
      out.push({ x: cx, z: cz, tx, tz, len });
    }
  }
  if (!P.length) return out;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('outlineDir', new THREE.Float32BufferAttribute(D, 3));
  const mesh = new THREE.Mesh(g, toonMat({ vertexColors: true })); mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh); scene.add(makeOutline(mesh));
  void setCentroidOutlineDir;
  return out;
}
