// Route vs coast profile (dev tool): every 100 m, distance to the first sand / sea / rock pixel on each side.

import { readFileSync, writeFileSync } from 'fs';
import { parseGpx, buildTrack } from '../../gpx.js';
const meta = JSON.parse(readFileSync('public/coast-croisic.json'));
const CM = meta.cls;
const data = readFileSync('/tmp/cls.raw');
const ch = data.length / (CM.nx * CM.ny);
const cls = (lat, lon) => { const i = Math.round((lon - CM.lonW) / CM.step), j = Math.round((CM.latN - lat) / CM.step); return i < 0 || j < 0 || i >= CM.nx || j >= CM.ny ? 1 : data[(j * CM.nx + i) * ch]; };
const raw = parseGpx(readFileSync('public/pornichet-croisic.gpx', 'utf8'));
const track = buildTrack(raw, 4000, { snapDist: 20, preferSeaward: true });
const { pts, cum, origin } = track; const R = 6371000, k = Math.cos(origin.lat0 * Math.PI / 180);
const toLL = (x, z) => [origin.lat0 - (z / R) * 180 / Math.PI, origin.lon0 + (x / (R * k)) * 180 / Math.PI];
const out = [];
for (let d = 0; d < track.length; d += 100) {
  let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++;
  const A = pts[i], B = pts[i + 1], L = cum[i + 1] - cum[i] || 1, t = (d - cum[i]) / L;
  const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t, dx = (B.x - A.x) / L, dz = (B.z - A.z) / L;
  const side = (s) => { let built = 0; for (let r = 3; r < 400; r += 2) { const [la, lo] = toLL(x - dz * s * r, z + dx * s * r); const c = cls(la, lo); if (c === 7) built++; if (c === 1 || c === 2 || c === 3) return { r, c, built }; } return { r: 999, c: -1, built }; };
  const Lf = side(1), Rt = side(-1);
  const [la, lo] = toLL(x, z);
  out.push({ km: +(d / 1000).toFixed(1), lat: +la.toFixed(5), lon: +lo.toFixed(5), L: Lf.r, Lc: Lf.c, Lb: Lf.built, R: Rt.r, Rc: Rt.c, Rb: Rt.built });
}
writeFileSync('/tmp/route-coast.json', JSON.stringify({ length: track.length, out }));
for (const o of out) if (o.km * 10 % 5 === 0) console.log(o.km, o.lat, o.lon, 'L', o.L, o.Lc, o.Lb, 'R', o.R, o.Rc, o.Rb);
