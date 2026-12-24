// v2 mockup — "corniche": on selected wild coastal stretches the riding line is eased toward the sea
// (in memory only, the GPX file is untouched) so the water sits ~25 m from the road like a seaside corniche.
// Shift = (distance to open water − TARGET), capped before towns, eroded (min filter) then Gaussian-smoothed
// along the route so there are no kinks; 300 m smoothstep ramps at both ends of each stretch.
const RANGES = [[14.9, 20.7, -1]]; // raw route km (outbound) + sea side (-1 = left): dunes after Le Pouliguen, Côte Sauvage
const TARGET = 16, RAMP = 300, MAXSHIFT = 190;

export function pullRoadToSea(track, dem, assets) {
  const pts = track.pts, n = pts.length, cum = track.cum, o = track.origin, R = 6371000, kLat = Math.cos((o.lat0 * Math.PI) / 180);
  const CM = dem.meta.cls, CD = assets.cls.data;
  const cls = (x, z) => { const lat = o.lat0 - (z / R) * 180 / Math.PI, lon = o.lon0 + (x / (R * kLat)) * 180 / Math.PI;
    const i = Math.round((lon - CM.lonW) / CM.step), j = Math.round((CM.latN - lat) / CM.step);
    return i < 0 || j < 0 || i >= CM.nx || j >= CM.ny ? 1 : CD[j * CM.nx + i]; };
  const M = dem.meta, SEA = M.sea ?? 0.2, HD = dem.data;
  const demAt = (x, z) => { const lat = o.lat0 - (z / R) * 180 / Math.PI, lon = o.lon0 + (x / (R * kLat)) * 180 / Math.PI;
    const i = Math.round((lon - M.lonW) / M.step), j = Math.round((M.latN - lat) / M.step);
    return i < 0 || j < 0 || i >= M.nx || j >= M.ny ? -10 : HD[j * M.nx + i] / 10; };
  const seaK = (k) => k === 1 || k === 8;
  // "wet" = open water, or foreshore (sand / rock) whose ground is below SEA + 1.4 m; dry rocky tops and dunes are rideable
  const wetAt = (x, z) => { const k = cls(x, z); return seaK(k) || ((k === 2 || k === 3) && demAt(x, z) < SEA + 1.4); };
  // Gaussian-smoothed route tangents (sigma = 140 m, ±420 m) so local chicanes/roundabouts never whip the offset normal
  const rawTx = new Float32Array(n), rawTz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    rawTx[i] = dx / L; rawTz[i] = dz / L;
  }
  const nrm = new Array(n);
  for (let i = 0; i < n; i++) {
    let sx = 0, sz = 0;
    for (let j = i; j >= 0 && cum[i] - cum[j] < 420; j--) { const g = Math.exp(-((cum[i] - cum[j]) ** 2) / (2 * 140 * 140)); sx += rawTx[j] * g; sz += rawTz[j] * g; }
    for (let j = i + 1; j < n && cum[j] - cum[i] < 420; j++) { const g = Math.exp(-((cum[j] - cum[i]) ** 2) / (2 * 140 * 140)); sx += rawTx[j] * g; sz += rawTz[j] * g; }
    const L = Math.hypot(sx, sz) || 1;
    nrm[i] = [-sz / L, sx / L];
  }
  let townHit = 0; const cap = new Float32Array(n), before = [], wt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const km = cum[i] / 1000; let w = 0, side = 0;
    for (const [k0, k1, sd] of RANGES) if (km > k0 && km < k1) { side = sd; const e = Math.min(km - k0, k1 - km) * 1000 / RAMP; const t = Math.min(1, e); w = Math.max(w, t * t * (3 - 2 * t)); }
    wt[i] = w; if (!w) continue;
    const p = pts[i]; let best = 1e9, sg = 0;
    for (const s of [side]) for (let t = 2; t < 320; t += 2) if (wetAt(p.x + nrm[i][0] * s * t, p.z + nrm[i][1] * s * t)) { if (t < best) { best = t; sg = s; } break; }
    if (!sg) { cap[i] = side * MAXSHIFT; continue; } // open water farther than 320 m: free to move up to MAXSHIFT
    let c = Math.min(MAXSHIFT, best - TARGET);
    // (no town veto: town houses already drop any footprint within 4 m of the riding line)
    cap[i] = Math.max(0, c) * sg; before.push([km, best]);
  }
  // signed caps: erosion toward 0 over ±150 m (keeps the shift ≤ cap), then Gaussian σ 110 m; then verify the
  // shifted line stays ≥ 14 m from any water (also across bays) and never folds back on itself.
  const sh = new Float32Array(n), ero = new Float32Array(n);
  const solve = () => {
    for (let i = 0; i < n; i++) { let m = cap[i]; for (let j = i - 1; j >= 0 && cum[i] - cum[j] < 150; j--) m = Math.sign(m) === Math.sign(cap[j]) ? (Math.abs(cap[j]) < Math.abs(m) ? cap[j] : m) : 0;
      for (let j = i + 1; j < n && cum[j] - cum[i] < 150; j++) m = Math.sign(m) === Math.sign(cap[j]) ? (Math.abs(cap[j]) < Math.abs(m) ? cap[j] : m) : 0; ero[i] = m * wt[i]; }
    for (let i = 0; i < n; i++) { let s = 0, ws = 0; for (let j = i; j >= 0 && cum[i] - cum[j] < 330; j--) { const g = Math.exp(-((cum[i] - cum[j]) ** 2) / (2 * 110 * 110)); s += ero[j] * g; ws += g; }
      for (let j = i + 1; j < n && cum[j] - cum[i] < 330; j++) { const g = Math.exp(-((cum[j] - cum[i]) ** 2) / (2 * 110 * 110)); s += ero[j] * g; ws += g; } sh[i] = s / ws; }
  };
  const P = (i) => [pts[i].x + nrm[i][0] * sh[i], pts[i].z + nrm[i][1] * sh[i]];
  const wet = (x, z) => { for (let a = 0; a < 8; a++) for (const r of [0, 6, 11]) if (wetAt(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return true; return false; };
  let iter = 0, bad = 0;
  for (; iter < 14; iter++) {
    solve(); bad = 0; const hit = new Uint8Array(n);
    for (let i = 0; i < n - 1; i++) {
      if (Math.abs(sh[i]) < 1 && Math.abs(sh[i + 1]) < 1) continue;
      const [x0, z0] = P(i), [x1, z1] = P(i + 1), dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
      const odx = pts[i + 1].x - pts[i].x, odz = pts[i + 1].z - pts[i].z, oL = Math.hypot(odx, odz) || 1;
      // Anti-fold guard: reject any segment that reverses or compresses excessively
      if (L < 0.25 * oL || (dx * odx + dz * odz) / ((L || 1) * oL) < 0.35) { hit[i] = hit[i + 1] = 1; bad++; continue; }
      const k = Math.max(1, Math.ceil(L / 4));
      for (let s = 0; s <= k; s++) if (wet(x0 + dx * s / k, z0 + dz * s / k)) { hit[i] = hit[i + 1] = 1; bad++; break; }
    }
    if (!bad) break;
    for (let i = 0; i < n; i++) if (hit[i]) for (let j = i; j >= 0 && cum[i] - cum[j] < 200; j--) cap[j] *= 0.6;
    for (let i = n - 1; i >= 0; i--) if (hit[i]) for (let j = i; j < n && cum[j] - cum[i] < 200; j++) cap[j] *= 0.6;
  }
  console.log('Corniche dry-check iterations', iter, 'wet segments left', bad);
  let maxS = 0; const moved = [];
  for (let i = 0; i < n; i++) { if (Math.abs(sh[i]) < 0.05) continue; pts[i].x += nrm[i][0] * sh[i]; pts[i].z += nrm[i][1] * sh[i]; maxS = Math.max(maxS, Math.abs(sh[i])); moved.push(cum[i] / 1000); }
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  track.length = cum[n - 1];
  const info = { moved: moved.length, km: moved.length ? [+moved[0].toFixed(2), +moved[moved.length - 1].toFixed(2)] : null, maxShift: +maxS.toFixed(1), length: Math.round(track.length) };
  if (typeof localStorage !== 'undefined' && localStorage.getItem('vv.debug') === '1') { const dbg = []; for (let i = 0; i < n; i += 6) if (wt[i]) dbg.push((cum[i] / 1000).toFixed(2) + ':' + Math.round(cap[i]) + '/' + Math.round(sh[i])); console.log('Corniche caps:', dbg.join(' ')); }
  console.log('Corniche:', JSON.stringify(info));
  return info;
}
