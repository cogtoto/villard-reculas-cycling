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
      pushSpot(spots, {
        kind,
        d: q.along,
        label: l.name || (kind === 'church' ? 'Church' : 'Château'),
        x, z,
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

function cameraKindFor(moment, index) {
  const k = moment.kind;
  if (k === 'church' || k === 'chateau' || k === 'chalet') return 'landmark';
  if (k === 'bridge' || k === 'river' || k === 'scenic') {
    return index % 2 === 0 ? 'aerial' : 'side';
  }
  if (k === 'summit') return 'aerial';
  if (k === 'sign') return 'side';
  return 'side';
}

// Pull back and up, looking at a church / château so it is not hidden by a nearby wall.
function landmarkPose(f, moment, groundAt) {
  const tx = moment.x, tz = moment.z;
  const px = f.pos.x, pz = f.pos.z, py = f.pos.y;
  const vx = tx - px, vz = tz - pz;
  const dist = Math.hypot(vx, vz) || 20;
  const ux = vx / dist, uz = vz / dist;
  const church = moment.kind === 'church';
  const back = church ? 26 : 20;
  const along = church ? 14 : 10;
  const cx = tx - ux * back - f.dir.x * along;
  const cz = tz - uz * back - f.dir.z * along;
  let cy = py + (church ? 11 : 8);
  if (groundAt) cy = Math.max(cy, groundAt(cx, cz) + (church ? 8 : 6));
  return { x: cx, y: cy, z: cz, lx: tx, ly: py + (church ? 8 : 5), lz: tz, clear: church ? 8 : 5 };
}

function sideToward(f, moment) {
  if (!f || !Number.isFinite(moment.x) || !Number.isFinite(moment.z)) {
    return indexSide(moment._i || 0);
  }
  const s = f.nrm.x * (moment.x - f.pos.x) + f.nrm.z * (moment.z - f.pos.z);
  if (Math.abs(s) < 0.4) return indexSide(moment._i || 0);
  return s >= 0 ? 1 : -1;
}

function indexSide(i) { return i % 2 === 0 ? 1 : -1; }

function frameAt(sampleTrack, track, d) {
  const s = sampleTrack(track, d);
  const a = sampleTrack(track, Math.max(0, d - 20)).pos;
  const b = sampleTrack(track, d + 20).pos;
  let dx = b.x - a.x, dz = b.z - a.z;
  const L = Math.hypot(dx, dz) || 1;
  dx /= L; dz /= L;
  return { pos: s.pos, dir: { x: dx, z: dz }, nrm: { x: -dz, z: dx }, grade: s.gradePct };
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
  shotPose,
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

  function plan(src) {
    const track = src.track || getTrack?.();
    if (!track) return moments;
    if (photos.some((p) => p.status === 'ready' || p.status === 'shot')) return moments;
    const d0 = src.d0 ?? 0;
    const d1 = src.d1 ?? track.length;
    const spots = collectScenicSpots({ ...src, track, d0, d1 });
    moments = pickPhotoMoments(spots, { count: PHOTO_COUNT, d0, d1, fallback: true });
    moments.forEach((m, i) => { m._i = i; });
    planned = true;
    resetCaptures();
    return moments;
  }

  function applyPose(moment) {
    const track = getTrack?.();
    if (!track || !shotPose || !camera) return false;
    const d = moment.d;
    const f = frameAt(sampleTrack, track, d);
    const kind = cameraKindFor(moment, moment._i ?? 0);
    const groundAt = getGroundAt?.();
    const side = sideToward(f, moment);
    const pose = (kind === 'landmark' && Number.isFinite(moment.x) && Number.isFinite(moment.z))
      ? landmarkPose(f, moment, groundAt)
      : shotPose(kind === 'landmark' ? 'side' : kind, f, 0.45, side, {});
    if (!pose) return false;
    let { x, y, z, lx, ly, lz, clear } = pose;
    if (groundAt) y = Math.max(y, groundAt(x, z) + (clear || 1.6));
    camera.position.set(x, y, z);
    camera.lookAt(lx, ly, lz);
    if ((kind === 'aerial' || kind === 'landmark') && camera.fov < 58) {
      camera.fov = 58;
      camera.updateProjectionMatrix();
    }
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
    return true;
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

  function capture(moment) {
    const slot = photos[moment._i];
    if (!slot || slot.status === 'ready' || slot.status === 'shot' || capturing) return false;
    if (!renderer || !scene || !camera) return false;
    capturing = true;
    const cam = camera;
    const oldPos = cam.position.clone();
    const oldQuat = cam.quaternion.clone();
    const oldFov = cam.fov;
    hideHud(true);
    try {
      if (!applyPose(moment)) throw new Error('no pose');
      renderer.render(scene, camera);
      const canvas = snapshotCanvas();
      cam.position.copy(oldPos);
      cam.quaternion.copy(oldQuat);
      if (cam.fov !== oldFov) { cam.fov = oldFov; cam.updateProjectionMatrix(); }
      if (window._skyDome) window._skyDome.position.copy(cam.position);
      renderer.render(scene, camera);
      if (!canvas) throw new Error('empty canvas');
      slot.status = 'shot';
      encode(canvas, slot);
      return true;
    } catch (e) {
      console.warn('ride photo', e);
      slot.status = 'failed';
      cam.position.copy(oldPos);
      cam.quaternion.copy(oldQuat);
      if (cam.fov !== oldFov) { cam.fov = oldFov; cam.updateProjectionMatrix(); }
      try { renderer.render(scene, camera); } catch {}
      onChange(photos);
      return false;
    } finally {
      hideHud(false);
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

  // Test / debug: teleport-level capture at a planned moment (after a few settle ticks).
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
    ? 'These download with your TCX file. Add them to the activity on Garmin Connect after import.'
    : 'Scenic photos are taken automatically during the ride.';
  el.innerHTML = `<div class="st-sec">Ride photos</div><div class="rp-grid">${cards}</div><div class="rp-note">${note}</div>`;
}
