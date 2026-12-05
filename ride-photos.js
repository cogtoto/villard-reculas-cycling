// Ride photos for Garmin Connect: three scenic stills taken during a ride
// (no HUD), then saved next to the TCX as <route>_<date>_photo1.jpg … _photo3.jpg.
// Capture happens on the live canvas at a frame boundary and JPEG encoding is
// asynchronous, so the Pavilion does not hitch. Moments prefer a nearby church,
// château, bridge, river, village sign or summit; otherwise 25 / 50 / 75 % of
// the distance.

export const PHOTO_COUNT = 3;
export const PHOTO_WIDTH = 1600;

const R = 6371000;
const KIND_SCORE = {
  church: 5.2,
  chateau: 5.0,
  bridge: 4.6,
  river: 4.1,
  scenic: 4.0,
  summit: 3.6,
  chalet: 3.4,
  sign: 3.1,
  mid: 0.5,
};

const KIND_LABEL = {
  church: 'Church',
  chateau: 'Château',
  bridge: 'Bridge',
  river: 'River',
  scenic: 'Scenic view',
  summit: 'Summit',
  chalet: 'Finish',
  sign: 'Village',
  mid: 'On the road',
};

export function lonLatToXZ(origin, lon, lat) {
  const k = Math.cos((origin.lat0 * Math.PI) / 180);
  return [
    ((lon - origin.lon0) * Math.PI / 180) * R * k,
    -((lat - origin.lat0) * Math.PI / 180) * R,
  ];
}

export function nearestAlong(track, x, z) {
  const pts = track?.pts, cum = track?.cum;
  if (!pts || pts.length < 2) return { d: Infinity, along: 0 };
  let best = Infinity, along = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i], B = pts[i + 1];
    const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / L2));
    const px = A.x + t * dx, pz = A.z + t * dz;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < best) {
      best = dist;
      along = cum[i] + t * (cum[i + 1] - cum[i]);
    }
  }
  return { d: best, along };
}

function pushSpot(spots, spot) {
  if (!spot || !Number.isFinite(spot.d)) return;
  spots.push({
    kind: spot.kind,
    d: spot.d,
    label: spot.label || KIND_LABEL[spot.kind] || 'Ride photo',
    x: spot.x, z: spot.z,
    bx: spot.bx, bz: spot.bz,
    score: spot.score ?? KIND_SCORE[spot.kind] ?? 1,
  });
}

export function collectScenicSpots({
  track,
  signs = [],
  villages = [],
  ign = null,
  origin = null,
  wetDist = null,
  crossings = [],
  scenicAt = null,
  extras = [],
  d0 = 0,
  d1 = null,
} = {}) {
  const spots = [];
  if (!track) return spots;
  const end = d1 == null ? track.length : d1;
  const span = Math.max(1, end - d0);
  const orig = origin || track.origin;
  const alongOf = (x, z) => nearestAlong(track, x, z);

  // Village entry signs (placed, or from the village list). Skip the very start.
  const signSeen = new Set();
  for (const s of signs || []) {
    if (s.type && s.type !== 'entry') continue;
    const d = s.distanceM ?? s.d;
    if (!Number.isFinite(d) || d < d0 + 400 || d > end - 200) continue;
    const key = `${s.name || ''}|${Math.round(d / 40)}`;
    if (signSeen.has(key)) continue;
    signSeen.add(key);
    pushSpot(spots, {
      kind: 'sign',
      d,
      label: s.name ? `${s.name}` : 'Village',
      x: s.position?.x, z: s.position?.z,
      score: KIND_SCORE.sign,
    });
  }
  for (const v of villages || []) {
    const d = (v.entry_km != null ? v.entry_km * 1000 : v.entry_m);
    if (!Number.isFinite(d) || d < d0 + 400 || d > end - 200) continue;
    const key = `${v.name || ''}|${Math.round(d / 40)}`;
    if (signSeen.has(key)) continue;
    signSeen.add(key);
    pushSpot(spots, { kind: 'sign', d, label: v.name || 'Village', score: KIND_SCORE.sign });
  }

  if (ign && orig) {
    for (const l of ign.landmarks || []) {
      const kind = l.k === 'C' ? 'church' : l.k === 'K' ? 'chateau' : l.k === 'T' && l.name ? 'chateau' : null;
      if (!kind) continue;
      if (!l.name && kind === 'chateau') continue;
      const [x, z] = lonLatToXZ(orig, l.c[0], l.c[1]);
      const q = alongOf(x, z);
      if (q.d > 120) continue;
      if (q.along < d0 + 250 || q.along > end - 150) continue;
      let bx, bz;
      if (l.bell) { const b = lonLatToXZ(orig, l.bell[0], l.bell[1]); bx = b[0]; bz = b[1]; }
      pushSpot(spots, {
        kind,
        d: q.along,
        label: l.name || (kind === 'church' ? 'Church' : 'Château'),
        x, z, bx, bz,
        score: KIND_SCORE[kind] * (q.d < 40 ? 1 : q.d < 80 ? 0.92 : 0.8),
      });
    }
    for (const br of ign.bridges || []) {
      if (!br || !br.length) continue;
      const mid = br[Math.floor(br.length / 2)];
      const [x, z] = lonLatToXZ(orig, mid[0], mid[1]);
      const q = alongOf(x, z);
      if (q.d > 30) continue;
      if (q.along < d0 + 250 || q.along > end - 150) continue;
      pushSpot(spots, { kind: 'bridge', d: q.along, label: 'Bridge', x, z, score: KIND_SCORE.bridge });
    }
  }

  for (const c of crossings || []) {
    const d = c.at ?? c.d;
    if (!Number.isFinite(d) || d < d0 + 250 || d > end - 150) continue;
    pushSpot(spots, { kind: 'bridge', d, label: 'Bridge', x: c.x, z: c.z, score: KIND_SCORE.bridge + 0.1 });
  }

  if (typeof wetDist === 'function') {
    const riverCands = [];
    for (let d = d0 + 600; d < end - 400; d += 80) {
      const p = track.pts ? null : null;
      const i = (function find() {
        const cum = track.cum, pts = track.pts;
        if (!cum) return null;
        let lo = 0, hi = cum.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
        return pts[lo];
      })();
      if (!i) continue;
      const w = wetDist(i.x, i.z);
      if (!(w < 22)) continue;
      riverCands.push({ d, x: i.x, z: i.z, w });
    }
    riverCands.sort((a, b) => a.w - b.w);
    const keptR = [];
    for (const r of riverCands) {
      if (keptR.some((k) => Math.abs(k.d - r.d) < 700)) continue;
      keptR.push(r);
      if (keptR.length >= 4) break;
    }
    for (const r of keptR) {
      pushSpot(spots, {
        kind: 'river', d: r.d, label: 'The river', x: r.x, z: r.z,
        score: KIND_SCORE.river * (r.w < 8 ? 1 : 0.85),
      });
    }
  }

  if (typeof scenicAt === 'function') {
    let best = 0, bd = 0, bx = 0, bz = 0;
    const seconds = [];
    for (let d = d0 + 400; d <= end - 300; d += 80) {
      const cum = track.cum, pts = track.pts;
      if (!cum) break;
      let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
      const p = pts[lo];
      const s = scenicAt(p.x, p.z);
      if (s > 0.22) seconds.push({ d, x: p.x, z: p.z, s });
      if (s > best) { best = s; bd = d; bx = p.x; bz = p.z; }
    }
    seconds.sort((a, b) => b.s - a.s);
    const keptS = [];
    for (const s of seconds) {
      if (keptS.some((k) => Math.abs(k.d - s.d) < Math.max(800, span * 0.1))) continue;
      keptS.push(s);
      if (keptS.length >= 3) break;
    }
    for (const s of keptS) {
      pushSpot(spots, { kind: 'scenic', d: s.d, label: 'Sea view', x: s.x, z: s.z, score: KIND_SCORE.scenic + s.s });
    }
    if (!keptS.length && best > 0.2) {
      pushSpot(spots, { kind: 'scenic', d: bd, label: 'Sea view', x: bx, z: bz, score: KIND_SCORE.scenic + best });
    }
  }

  // Summit (or the high point of a rolling ride if the relief is worth it).
  if (track.pts && track.pts.length) {
    let aMax = -Infinity, aMin = Infinity, di = 0;
    for (let i = 0; i < track.pts.length; i++) {
      const d = track.cum[i];
      if (d < d0 || d > end) continue;
      const a = track.pts[i].y;
      if (a > aMax) { aMax = a; di = i; }
      if (a < aMin) aMin = a;
    }
    if (aMax - aMin > 25) {
      const p = track.pts[di];
      const d = track.cum[di];
      if (d > d0 + 400 && d < end + 50) {
        pushSpot(spots, {
          kind: 'summit', d, label: `Summit · ${Math.round(aMax)} m`,
          x: p.x, z: p.z, score: KIND_SCORE.summit,
        });
      }
    }
  }

  for (const e of extras || []) {
    let d = e.d, x = e.x, z = e.z;
    if (!Number.isFinite(d) && Number.isFinite(x) && Number.isFinite(z)) d = alongOf(x, z).along;
    if (!Number.isFinite(d) || d < d0 + 200 || d > end + 80) continue;
    pushSpot(spots, { ...e, d, score: e.score ?? KIND_SCORE[e.kind] ?? 3 });
  }

  return spots;
}

export function pickPhotoMoments(spots, { count = PHOTO_COUNT, d0 = 0, d1 = 1000, fallback = true } = {}) {
  const span = Math.max(1, d1 - d0);
  const gap = Math.max(700, span * 0.14);
  const pool = [...(spots || [])].filter((s) => s.d >= d0 && s.d <= d1 + 80)
    .sort((a, b) => (b.score - a.score) || (a.d - b.d));
  const keep = [];
  const same = (a, b) => a.kind === b.kind && a.label === b.label && Math.abs(a.d - b.d) < 30;
  const take = (minGap, uniqueKind) => {
    for (const s of pool) {
      if (keep.length >= count) break;
      if (keep.some((k) => same(k, s))) continue;
      if (keep.some((k) => Math.abs(k.d - s.d) < minGap)) continue;
      if (uniqueKind && s.kind !== 'sign' && keep.some((k) => k.kind === s.kind)) continue;
      keep.push({ ...s });
    }
  };
  take(gap, true);
  if (keep.length < count) take(gap, false);
  if (keep.length < count) take(Math.max(400, span * 0.08), false);

  if (fallback && keep.length < count) {
    const marks = [0.25, 0.5, 0.75].map((u) => ({
      kind: 'mid',
      d: d0 + span * u,
      label: `Km ${((d0 + span * u) / 1000).toFixed(1)}`,
      score: KIND_SCORE.mid,
    }));
    for (const m of marks) {
      if (keep.length >= count) break;
      if (keep.every((k) => Math.abs(k.d - m.d) >= Math.max(500, span * 0.1))) keep.push(m);
    }
  }
  return keep.sort((a, b) => a.d - b.d).slice(0, count);
}

function frameAt(sampleTrack, track, d) {
  const s = sampleTrack(track, d);
  const a = sampleTrack(track, Math.max(0, d - 20)).pos;
  const b = sampleTrack(track, d + 20).pos;
  let dx = b.x - a.x, dz = b.z - a.z;
  const L = Math.hypot(dx, dz) || 1;
  dx /= L; dz /= L;
  return { pos: s.pos, dir: { x: dx, z: dz }, nrm: { x: -dz, z: dx }, grade: s.gradePct };
}

// Sports-photo camera: the cyclist stays clearly in frame (rule of thirds,
// about 10–25 % of the frame height) with the landmark or vista behind or
// beside them. No top-down aerials — a shallow 3/4 view keeps the horizon.
const RIDER_CHEST = 1.15;
const RIDER_HELMET = 1.55;
const RIDER_WHEEL = 0.18;
const TARGET_FRAC = 0.17;

export function sideDrop(pos, nrm, groundAt, sign) {
  if (!groundAt) return 0;
  let drop = 0;
  for (const r of [12, 25, 50, 90, 140]) {
    const gy = groundAt(pos.x + nrm.x * sign * r, pos.z + nrm.z * sign * r);
    if (Number.isFinite(gy)) drop = Math.max(drop, pos.y - gy);
  }
  return drop;
}

export function opennessAt(pos, nrm, groundAt) {
  return Math.max(sideDrop(pos, nrm, groundAt, 1), sideDrop(pos, nrm, groundAt, -1));
}

function lookRayClear(cam, chest, groundAt) {
  if (!groundAt) return true;
  for (let t = 0.12; t < 0.95; t += 0.08) {
    const x = cam.x + (chest.x - cam.x) * t;
    const y = cam.y + (chest.y - cam.y) * t;
    const z = cam.z + (chest.z - cam.z) * t;
    const gy = groundAt(x, z);
    if (Number.isFinite(gy) && gy > y - 0.45) return false;
  }
  return true;
}

function preferredSide(f, moment, groundAt) {
  const n = f.nrm, p = f.pos;
  if (Number.isFinite(moment.x) && Number.isFinite(moment.z)) {
    const s = n.x * (moment.x - p.x) + n.z * (moment.z - p.z);
    if (Math.abs(s) > 1) return s >= 0 ? -1 : 1; // camera opposite the landmark
  }
  if (groundAt) {
    const dP = sideDrop(p, n, groundAt, 1);
    const dN = sideDrop(p, n, groundAt, -1);
    if (dP > dN + 2) return -1; // look toward the drop (valley)
    if (dN > dP + 2) return 1;
  }
  return (moment._i || 0) % 2 === 0 ? 1 : -1;
}

function photoRecipes(kind) {
  // back, lat, up — metres in the road frame. All are shallow 3/4 or side views.
  const low34 = { back: 4.2, lat: 6.2, up: 1.8, frac: 0.18, name: 'low34' };
  const side = { back: 3.2, lat: 8.2, up: 2.35, frac: 0.18, name: 'side' };
  const rear34 = { back: 5.4, lat: 6.8, up: 2.45, frac: 0.17, name: 'rear34' };
  const front34 = { back: -6.0, lat: 6.4, up: 2.25, frac: 0.17, name: 'front34' };
  const high34 = { back: 6.2, lat: 8.0, up: 4.0, frac: 0.15, name: 'high34' };
  const wide34 = { back: 7.2, lat: 9.2, up: 3.2, frac: 0.14, name: 'wide34' };
  if (kind === 'river' || kind === 'bridge') return [low34, side, rear34, front34, wide34];
  if (kind === 'summit' || kind === 'scenic') return [wide34, high34, rear34, side, front34];
  if (kind === 'church' || kind === 'chateau' || kind === 'chalet' || kind === 'sign') {
    return [rear34, wide34, side, front34, high34];
  }
  return [side, rear34, front34, high34, wide34, low34];
}

function camCandidate(f, chest, recipe, side, groundAt) {
  const lat = side * recipe.lat;
  const x = f.pos.x - f.dir.x * recipe.back + f.nrm.x * lat;
  const z = f.pos.z - f.dir.z * recipe.back + f.nrm.z * lat;
  let y = f.pos.y + recipe.up;
  if (groundAt) y = Math.max(y, groundAt(x, z) + 1.55);
  // Keep a shallow downward pitch: don't sit far above the rider.
  y = Math.min(y, chest.y + 3.6);
  if (!lookRayClear({ x, y, z }, chest, groundAt)) {
    y = Math.max(y, (groundAt ? groundAt(x, z) : y) + 2.4);
    if (!lookRayClear({ x, y, z }, chest, groundAt)) return null;
  }
  return { x, y, z, recipe, side, frac: recipe.frac };
}

function landmarkCandidates(f, chest, moment, groundAt) {
  if (!Number.isFinite(moment.x) || !Number.isFinite(moment.z)) return [];
  if (!['church', 'chateau', 'chalet', 'sign'].includes(moment.kind)) return [];
  const tx = Number.isFinite(moment.bx) ? moment.bx : moment.x;
  const tz = Number.isFinite(moment.bz) ? moment.bz : moment.z;
  const church = moment.kind === 'church';
  const midX = chest.x * 0.45 + tx * 0.55;
  const midZ = chest.z * 0.45 + tz * 0.55;
  const midY = chest.y + (church ? 5.5 : 3.2);
  const dist = church ? 22 : moment.kind === 'sign' ? 14 : 18;
  const ux = tx - chest.x, uz = tz - chest.z;
  const uL = Math.hypot(ux, uz) || 1;
  const dirs = [
    { x: -f.dir.x * 0.75 - (ux / uL) * 0.6, z: -f.dir.z * 0.75 - (uz / uL) * 0.6, up: church ? 6.8 : 4.8 },
    { x: -f.dir.x * 0.35 + (ux / uL) * 0.9, z: -f.dir.z * 0.35 + (uz / uL) * 0.9, up: church ? 6.2 : 4.4 },
    { x: f.dir.x * 0.25 - (ux / uL) * 0.85, z: f.dir.z * 0.25 - (uz / uL) * 0.85, up: 5.6 },
    { x: -f.dir.x * 0.9, z: -f.dir.z * 0.9, up: 5.2 },
    { x: f.nrm.x, z: f.nrm.z, up: church ? 6.4 : 4.6 },
    { x: -f.nrm.x, z: -f.nrm.z, up: church ? 6.4 : 4.6 },
  ];
  const out = [];
  for (const d of dirs) {
    const L = Math.hypot(d.x, d.z) || 1;
    const x = midX + d.x / L * dist;
    const z = midZ + d.z / L * dist;
    let y = chest.y + d.up;
    if (groundAt) y = Math.max(y, groundAt(x, z) + 2.0);
    const cam = { x, y, z };
    if (!lookRayClear(cam, chest, groundAt) && !lookRayClear(cam, { x: tx, y: midY, z: tz }, groundAt)) continue;
    out.push({
      x, y, z,
      recipe: { name: 'landmark', back: 0, lat: 0, up: d.up },
      side: 1,
      frac: church ? 0.13 : 0.15,
      look: { x: midX, y: midY, z: midZ },
    });
  }
  return out;
}

function landmarkBonus(camera, moment, riderY, W, H) {
  if (!Number.isFinite(moment?.x) || !Number.isFinite(moment?.z)) return 0;
  const roadY = riderY - RIDER_CHEST;
  const heights = moment.kind === 'church' ? [3, 7, 11, 15] : moment.kind === 'sign' ? [0.8, 2.2, 3.4] : [2, 5, 8];
  let vis = 0;
  for (const h of heights) {
    const n = projectWorld(camera, moment.x, roadY + h, moment.z);
    if (!n || n.z > 0) continue;
    const sx = (n.x * 0.5 + 0.5) * W, sy = (-n.y * 0.5 + 0.5) * H;
    if (sx > W * 0.06 && sx < W * 0.94 && sy > H * 0.04 && sy < H * 0.90) vis++;
  }
  if (moment.kind === 'church') {
    const spx = Number.isFinite(moment.bx) ? moment.bx : moment.x;
    const spz = Number.isFinite(moment.bz) ? moment.bz : moment.z;
    const spire = projectWorld(camera, spx, roadY + 16, spz);
    if (!spire || spire.z > 0) return -2.6;
    const sx = (spire.x * 0.5 + 0.5) * W, sy = (-spire.y * 0.5 + 0.5) * H;
    // The spire must sit clearly in the frame, not cropped at the top or in a corner.
    if (sx < W * 0.14 || sx > W * 0.86 || sy < H * 0.10 || sy > H * 0.52) return -2.5;
    return 2.0;
  }
  if (moment.kind === 'chateau') {
    if (vis === 0) return -2.3;
    return 0.7 + vis * 0.45;
  }
  if (moment.kind === 'sign') return vis ? 0.6 : -0.9;
  return vis ? 0.35 : 0;
}

function setPhotoCamera(camera, cam, chest, ndcX, ndcY) {
  const dx = chest.x - cam.x, dy = chest.y - cam.y, dz = chest.z - cam.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const fx = dx / dist, fy = dy / dist, fz = dz / dist;
  let rx = fy * 0 - fz * 1, ry = fz * 0 - fx * 0, rz = fx * 1 - fy * 0;
  const rL = Math.hypot(rx, ry, rz) || 1;
  rx /= rL; ry /= rL; rz /= rL;
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  const fovY = (camera.fov || 55) * Math.PI / 180;
  const aspect = camera.aspect || 16 / 9;
  const fovX = 2 * Math.atan(Math.tan(fovY / 2) * aspect);
  const offR = ndcX * dist * Math.tan(fovX / 2);
  const offU = ndcY * dist * Math.tan(fovY / 2);
  camera.position.set(cam.x, cam.y, cam.z);
  camera.lookAt(
    chest.x - rx * offR - ux * offU,
    chest.y - ry * offR - uy * offU,
    chest.z - rz * offR - uz * offU,
  );
  camera.updateMatrixWorld(true);
}

function pullToFrac(cam, chest, camera, frac) {
  const fovY = (camera.fov || 55) * Math.PI / 180;
  const want = 1.85 / (Math.max(0.1, frac) * 2 * Math.tan(fovY / 2));
  const dx = cam.x - chest.x, dy = cam.y - chest.y, dz = cam.z - chest.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const s = want / dist;
  return { x: chest.x + dx * s, y: chest.y + dy * s, z: chest.z + dz * s, recipe: cam.recipe, side: cam.side, frac };
}

function projectWorld(camera, x, y, z) {
  camera.updateMatrixWorld(true);
  const e = camera.matrixWorldInverse.elements;
  const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
  const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
  const cz = e[2] * x + e[6] * y + e[10] * z + e[14];
  const p = camera.projectionMatrix.elements;
  const clipx = p[0] * cx + p[4] * cy + p[8] * cz + p[12];
  const clipy = p[1] * cx + p[5] * cy + p[9] * cz + p[13];
  const clipw = p[3] * cx + p[7] * cy + p[11] * cz + p[15];
  if (Math.abs(clipw) < 1e-6) return null;
  return { x: clipx / clipw, y: clipy / clipw, z: cz };
}

function riderScreenBox(camera, rider, W, H) {
  if (!rider) return null;
  rider.updateWorldMatrix(true, true);
  const locals = [
    [0, RIDER_WHEEL, 0.5], [0, RIDER_WHEEL, -0.5],
    [0, RIDER_CHEST, 0.05], [0, RIDER_HELMET, 0.25],
    [0.12, 1.05, 0], [-0.12, 1.05, 0], [0, 0.55, 0],
  ];
  const m = rider.matrixWorld.elements;
  const xf = (x, y, z) => ([
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]);
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, vis = 0;
  for (const l of locals) {
    const [wx, wy, wz] = xf(l[0], l[1], l[2]);
    const n = projectWorld(camera, wx, wy, wz);
    if (!n || n.z > 0) continue; // behind the camera (Three.js camera looks down -Z)
    const sx = (n.x * 0.5 + 0.5) * W;
    const sy = (-n.y * 0.5 + 0.5) * H;
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
    minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
    vis++;
  }
  if (vis < 3) return null;
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY), vis };
}

function scoreFrame(camera, canvas, box, moment, riderY) {
  if (!canvas) return -10;
  const W = canvas.width, H = canvas.height;
  if (!box) return -8;
  const frac = box.h / H;
  const cx = (box.x + box.w / 2) / W, cy = (box.y + box.h / 2) / H;
  if (frac < 0.095 || frac > 0.38) return -5;
  if (cx < 0.05 || cx > 0.95 || cy < 0.12 || cy > 0.92) return -4;
  let score = 0;
  score += 1.6 * (1 - Math.min(1, Math.abs(frac - TARGET_FRAC) / 0.11));
  const third = Math.min(Math.abs(cx - 0.33), Math.abs(cx - 0.67));
  score += 1.1 * (1 - Math.min(1, third / 0.30));
  score += 0.8 * (1 - Math.min(1, Math.abs(cy - 0.62) / 0.28));
  const g = canvas.getContext('2d');
  let data;
  try { data = g.getImageData(0, 0, W, H).data; } catch { return score; }
  const step = 8;
  let sky = 0, green = 0, n = 0, skyTop = 0, nTop = 0;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const i = (y * W + x) * 4;
      const r = data[i], gv = data[i + 1], b = data[i + 2];
      n++;
      const isSky = b > 115 && b > r + 22 && b >= gv - 12;
      const isGreen = gv > r + 16 && gv > b + 16 && gv > 65;
      if (isSky) sky++;
      if (isGreen) green++;
      if (y < H * 0.42) { nTop++; if (isSky) skyTop++; }
    }
  }
  const skyF = sky / n, greenF = green / n, skyTopF = nTop ? skyTop / nTop : 0;
  if (skyF < 0.035 && skyTopF < 0.07) score -= 1.8; // no horizon
  else score += Math.min(1.3, skyF * 3.2 + skyTopF * 0.6);
  if (greenF > 0.70 && skyF < 0.08) score -= 2.4; // grassy wall
  if (frac >= 0.10 && frac <= 0.25) score += 0.6;
  if (camera && moment && Number.isFinite(riderY)) {
    score += landmarkBonus(camera, moment, riderY, W, H);
  }
  return score;
}

function followSky(camera) {
  if (window._skyDome) window._skyDome.position.copy(camera.position);
  if (window._skyClouds) {
    for (const cl of window._skyClouds) {
      if (cl.userData.offset) {
        cl.position.set(
          camera.position.x + cl.userData.offset.x,
          camera.position.y + cl.userData.offset.y,
          camera.position.z + cl.userData.offset.z,
        );
      }
    }
  }
  if (window._coastUpdaters) for (const fn of window._coastUpdaters) fn(camera);
}

function hideHud(on) {
  const ids = ['hud', 'hint', 'stop-btn', 'shift-pad', 'coaching-message', 'workout-hud', 'minimap'];
  const prev = hideHud._prev || (hideHud._prev = {});
  if (on) {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (!(id in prev)) prev[id] = el.style.visibility;
      el.style.visibility = 'hidden';
    }
  } else {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el || !(id in prev)) continue;
      el.style.visibility = prev[id] || '';
    }
    hideHud._prev = {};
  }
}

export function createRidePhotos({
  renderer,
  scene,
  camera,
  sampleTrack,
  getTrack,
  getGroundAt,
  getRider,
  getRiderModel,
  onChange = () => {},
} = {}) {
  let moments = [];
  let photos = [];
  let pending = null;
  let settle = 0;
  let capturing = false;
  let planned = false;

  function resetCaptures() {
    photos = moments.map((m, i) => ({
      i,
      kind: m.kind,
      d: m.d,
      label: m.label,
      blob: null,
      url: null,
      status: 'armed',
    }));
    pending = null;
    settle = 0;
    capturing = false;
    onChange(photos);
  }

  function refineMids(list, track, d0, d1) {
    const groundAt = getGroundAt?.();
    if (!groundAt || !track) return list;
    const taken = list.filter((m) => m.kind !== 'mid').map((m) => m.d);
    return list.map((m) => {
      if (m.kind !== 'mid') return m;
      const span = Math.max(1, d1 - d0);
      const lo = Math.max(d0 + 600, m.d - Math.min(900, span * 0.12));
      const hi = Math.min(d1 - 400, m.d + Math.min(900, span * 0.12));
      let best = m, bestOpen = -1;
      for (let d = lo; d <= hi; d += 40) {
        if (taken.some((t) => Math.abs(t - d) < 700)) continue;
        const f = frameAt(sampleTrack, track, d);
        const open = opennessAt(f.pos, f.nrm, groundAt);
        if (open > bestOpen) { bestOpen = open; best = { ...m, d, x: f.pos.x, z: f.pos.z, label: `Km ${(d / 1000).toFixed(1)}` }; }
      }
      return best;
    });
  }

  function plan(src) {
    const track = src.track || getTrack?.();
    if (!track) return moments;
    if (photos.some((p) => p.status === 'ready' || p.status === 'shot')) return moments;
    const d0 = src.d0 ?? 0;
    const d1 = src.d1 ?? track.length;
    const spots = collectScenicSpots({ ...src, track, d0, d1 });
    moments = pickPhotoMoments(spots, { count: PHOTO_COUNT, d0, d1, fallback: true });
    moments = refineMids(moments, track, d0, d1);
    moments.forEach((m, i) => { m._i = i; });
    planned = true;
    resetCaptures();
    return moments;
  }

  function chestOf(rider, f) {
    if (rider) return { x: rider.position.x, y: rider.position.y + RIDER_CHEST, z: rider.position.z };
    return { x: f.pos.x, y: f.pos.y + 1.5, z: f.pos.z };
  }

  function ndcFor(moment, side) {
    // Put the rider on a third, leaving the other side for the landmark or the vista.
    if (Number.isFinite(moment.x) && Number.isFinite(moment.z) && getTrack) {
      // landmark in world: if it will fall to the right, put the rider on the left
      return { x: -0.30 * Math.sign(side || 1), y: -0.12 };
    }
    return { x: -0.28 * Math.sign(side || 1), y: -0.12 };
  }

  function revealRider() {
    const rider = getRider?.();
    const model = getRiderModel?.();
    const roots = [rider, model?.group, model].filter(Boolean);
    const restored = [];
    const seen = new Set();
    for (const root of roots) {
      if (seen.has(root)) continue;
      const stack = [root];
      while (stack.length) {
        const o = stack.pop();
        if (!o || seen.has(o)) continue;
        seen.add(o);
        restored.push({ o, vis: o.visible, cull: o.frustumCulled });
        o.visible = true;
        if ('frustumCulled' in o) o.frustumCulled = false;
        if (o.children) for (const c of o.children) stack.push(c);
      }
    }
    return () => {
      for (const r of restored) {
        r.o.visible = r.vis;
        if ('frustumCulled' in r.o) r.o.frustumCulled = r.cull;
      }
    };
  }

  function placeRiderAt(d) {
    const track = getTrack?.();
    const rider = getRider?.();
    if (!track || !rider) return null;
    const f = frameAt(sampleTrack, track, d);
    const groundAt = getGroundAt?.();
    let roadY = f.pos.y;
    if (groundAt) {
      const nx = -f.dir.z * 2, nz = f.dir.x * 2;
      roadY = Math.max(f.pos.y, groundAt(f.pos.x, f.pos.z), groundAt(f.pos.x + nx, f.pos.z + nz), groundAt(f.pos.x - nx, f.pos.z - nz));
    }
    const prev = { x: rider.position.x, y: rider.position.y, z: rider.position.z, rotY: rider.rotation.y };
    rider.position.set(f.pos.x, roadY + 0.42, f.pos.z);
    rider.rotation.y = Math.atan2(f.dir.x, f.dir.z);
    rider.updateWorldMatrix(true, true);
    const model = getRiderModel?.();
    if (model?.update) model.update(1 / 24, 85, 8);
    return { f, prev };
  }

  function restoreRider(prev) {
    const rider = getRider?.();
    if (!rider || !prev) return;
    rider.position.set(prev.x, prev.y, prev.z);
    rider.rotation.y = prev.rotY;
    rider.updateWorldMatrix(true, true);
  }

  function applyCandidate(cand, chest, ndc) {
    if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
    const groundAt = getGroundAt?.();
    let pulled = cand;
    if (!cand.look) pulled = pullToFrac(cand, chest, camera, cand.frac || TARGET_FRAC);
    if (groundAt) pulled = { ...pulled, y: Math.max(pulled.y, groundAt(pulled.x, pulled.z) + 1.5) };
    if (cand.look) {
      camera.position.set(pulled.x, pulled.y, pulled.z);
      camera.lookAt(cand.look.x, cand.look.y, cand.look.z);
      camera.updateMatrixWorld(true);
    } else {
      setPhotoCamera(camera, pulled, chest, ndc.x, ndc.y);
    }
    followSky(camera);
    return pulled;
  }

  function snapshotCanvas() {
    const src = renderer.domElement;
    const srcW = src.width || src.clientWidth, srcH = src.height || src.clientHeight;
    if (!srcW || !srcH) return null;
    const w = Math.min(PHOTO_WIDTH, Math.max(srcW, 1));
    const h = Math.round(w * srcH / srcW);
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    off.getContext('2d').drawImage(src, 0, 0, w, h);
    return off;
  }

  function encode(canvas, slot) {
    const done = (blob) => {
      if (!blob || slot.status === 'reset') return;
      if (slot.url) URL.revokeObjectURL(slot.url);
      slot.blob = blob;
      slot.url = URL.createObjectURL(blob);
      slot.status = 'ready';
      slot.width = canvas.width;
      slot.height = canvas.height;
      onChange(photos);
    };
    try {
      canvas.toBlob((b) => done(b), 'image/jpeg', 0.9);
    } catch (e) {
      console.warn('ride photo encode', e);
      slot.status = 'failed';
      onChange(photos);
    }
  }

  function candidatesAt(moment, f, chest) {
    const groundAt = getGroundAt?.();
    const pref = preferredSide(f, moment, groundAt);
    const out = [];
    for (const c of landmarkCandidates(f, chest, moment, groundAt)) out.push(c);
    for (const side of [pref, -pref]) {
      for (const rec of photoRecipes(moment.kind)) {
        const c = camCandidate(f, chest, rec, side, groundAt);
        if (c) out.push(c);
      }
    }
    return out;
  }

  function tryPoses(moment, f, chest) {
    const ndcBase = ndcFor(moment, 1);
    const cands = candidatesAt(moment, f, chest);
    let best = null;
    for (const c of cands) {
      const ndc = { x: ndcBase.x * Math.sign(c.side || 1) * Math.sign(ndcBase.x || 1) || -0.28 * Math.sign(c.side || 1), y: ndcBase.y };
      // simpler: rider on the third opposite the camera side, so the vista/landmark has room
      ndc.x = -0.30 * Math.sign(c.side || 1);
      applyCandidate(c, chest, ndc);
      renderer.render(scene, camera);
      const canvas = snapshotCanvas();
      if (!canvas) continue;
      const box = riderScreenBox(camera, getRider?.(), canvas.width, canvas.height);
      const score = scoreFrame(camera, canvas, box, moment, chest.y);
      if (!best || score > best.score) best = { canvas, score, box, recipe: c.recipe?.name, side: c.side };
      const fracOk = box && box.h / canvas.height >= 0.10 && box.h / canvas.height <= 0.25;
      const landmarkKind = ['church', 'chateau', 'chalet'].includes(moment.kind);
      if (fracOk && score >= (landmarkKind ? 3.8 : 2.6)) break;
    }
    return best;
  }

  function capture(moment) {
    const slot = photos[moment._i];
    if (!slot || slot.status === 'ready' || slot.status === 'shot' || capturing) return false;
    if (!renderer || !scene || !camera) return false;
    capturing = true;
    const cam = camera;
    const oldPos = cam.position.clone();
    const oldQuat = cam.quaternion.clone();
    const oldFov = cam.fov;
    const hideRestore = revealRider();
    hideHud(true);
    const placed = placeRiderAt(moment.d);
    try {
      if (!placed) throw new Error('no rider');
      const chest = chestOf(getRider?.(), placed.f);
      let best = tryPoses(moment, placed.f, chest);
      // Churches: a few metres along the road often reveals the spire instead of a side wall.
      if (['church', 'chateau'].includes(moment.kind) && (!best || best.score < 3.8)) {
        const track = getTrack?.();
        const length = track?.length || moment.d;
        for (const dd of [-18, 18, -36, 36, -55, 55]) {
          const d2 = moment.d + dd;
          if (d2 < 200 || d2 > length - 80) continue;
          restoreRider(placed.prev);
          const alt = placeRiderAt(d2);
          if (!alt) continue;
          const ch = chestOf(getRider?.(), alt.f);
          const trial = tryPoses({ ...moment, d: d2, x: moment.x, z: moment.z }, alt.f, ch);
          if (trial && (!best || trial.score > best.score)) {
            best = trial;
            moment = { ...moment, d: d2 };
          }
          restoreRider(alt.prev);
          if (best && best.score >= 3.8 && best.box && best.box.h / best.canvas.height >= 0.10) break;
        }
        placeRiderAt(moment.d);
      }
      // If the view is a grassy wall or the rider is missing, try a more open nearby stretch.
      if (!best || best.score < 1.2) {
        const track = getTrack?.();
        const length = track?.length || moment.d;
        for (const dd of [-220, 220, -420, 420, -650, 650]) {
          const d2 = moment.d + dd;
          if (d2 < 400 || d2 > length - 150) continue;
          restoreRider(placed.prev);
          const alt = placeRiderAt(d2);
          if (!alt) continue;
          const ch = chestOf(getRider?.(), alt.f);
          const trial = tryPoses({ ...moment, d: d2, x: alt.f.pos.x, z: alt.f.pos.z }, alt.f, ch);
          if (trial && (!best || trial.score > best.score)) {
            best = trial;
            moment = { ...moment, d: d2 };
          }
          restoreRider(alt.prev);
          placeRiderAt(moment.d); // keep the winning distance for the encoded frame (already on canvas)
          if (best && best.score >= 2.4) break;
        }
      }
      // Re-apply the winning canvas: it is already the last best snapshot we kept.
      restoreRider(placed.prev);
      cam.position.copy(oldPos);
      cam.quaternion.copy(oldQuat);
      if (cam.fov !== oldFov) { cam.fov = oldFov; cam.updateProjectionMatrix(); }
      followSky(cam);
      renderer.render(scene, camera);
      if (!best || !best.canvas) throw new Error('empty canvas');
      if (best.score < 0 && !(best.box && best.box.h / best.canvas.height >= 0.08)) {
        throw new Error('rider not in frame');
      }
      console.log('ride photo', slot.kind, 'score', (best.score).toFixed(2), best.recipe, 'side', best.side, 'frac', best.box ? (best.box.h / best.canvas.height).toFixed(3) : 'no-box');
      slot.status = 'shot';
      slot.label = moment.label || slot.label;
      slot.d = moment.d;
      encode(best.canvas, slot);
      return true;
    } catch (e) {
      console.warn('ride photo', e);
      slot.status = 'failed';
      restoreRider(placed && placed.prev);
      cam.position.copy(oldPos);
      cam.quaternion.copy(oldQuat);
      if (cam.fov !== oldFov) { cam.fov = oldFov; cam.updateProjectionMatrix(); }
      try { renderer.render(scene, camera); } catch {}
      onChange(photos);
      return false;
    } finally {
      hideHud(false);
      hideRestore();
      capturing = false;
    }
  }

  function afterRender({ distanceM, live } = {}) {
    if (!planned || !live || capturing) return;
    if (pending) {
      settle -= 1;
      if (settle <= 0) {
        const m = pending;
        pending = null;
        capture(m);
      }
      return;
    }
    for (const m of moments) {
      const slot = photos[m._i];
      if (!slot || slot.status !== 'armed') continue;
      if (distanceM >= m.d) {
        if (distanceM - m.d < 160) {
          pending = m;
          settle = 5;
        } else {
          slot.status = 'skipped';
        }
        onChange(photos);
        break;
      }
    }
  }

  function captureNow(index) {
    const m = moments[index];
    if (!m) return false;
    return capture(m);
  }

  function getPhotos() { return photos.slice(); }
  function getMoments() { return moments.map((m) => ({ ...m })); }
  function readyPhotos() { return photos.filter((p) => p.blob); }

  return {
    plan,
    resetCaptures,
    afterRender,
    captureNow,
    getPhotos,
    getMoments,
    readyPhotos,
    isPlanned: () => planned,
  };
}

export function renderPhotoThumbs(el, photos) {
  if (!el) return;
  const list = photos || [];
  const ready = list.filter((p) => p.url);
  if (!list.length) {
    el.style.display = 'none';
    el.innerHTML = '';
    return;
  }
  el.style.display = 'block';
  const cards = list.map((p, i) => {
    if (p.url) {
      return `<figure class="rp-card"><img src="${p.url}" alt="${p.label || 'Ride photo'}"><figcaption>Photo ${i + 1} · ${p.label || ''}</figcaption></figure>`;
    }
    const st = p.status === 'skipped' ? 'missed' : p.status === 'failed' ? 'failed' : 'taking…';
    return `<figure class="rp-card rp-empty"><div class="rp-ph">${st}</div><figcaption>Photo ${i + 1} · ${p.label || ''}</figcaption></figure>`;
  }).join('');
  const note = ready.length
    ? 'The first photo downloads automatically with Download for Garmin (as <ride>_photo1.jpg). Add it to the activity on Garmin Connect after import.'
    : 'Scenic photos are taken automatically during the ride.';
  el.innerHTML = `<div class="st-sec">Ride photos</div><div class="rp-grid">${cards}</div><div class="rp-note">${note}</div>`;
}
