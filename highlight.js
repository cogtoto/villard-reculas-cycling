// Ride highlight video (≤ 15 s): four real-speed clips (~3.6 s each) of the
// best moments, rendered OFFLINE at a fixed timestep so a slow iGPU never
// makes the video stutter. No accelerated flyover.
// Output: MP4/H.264 via WebCodecs when the browser can encode it, else WebM/VP9,
// else MediaRecorder (real-time pacing) as a last resort.
import * as THREE from 'three';
import { sampleTrack } from './gpx.js';
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';

export const HL_FORMATS = {
  landscape: { w: 1280, h: 720, label: 'Landscape 16:9 (1280×720)' },
  square: { w: 1080, h: 1080, label: 'Square 1:1 (1080×1080)' },
  vertical: { w: 1080, h: 1920, label: 'Vertical 9:16 (1080×1920)' },
};

const CLIP_S = 3.6; // seconds of real riding per moment
const MAX_CLIPS = 4;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

// --- Highlights picked from the 1 Hz ride samples ---------------------------------
export function pickHighlights(samples, track, { scenicAt = null, max = MAX_CLIPS } = {}) {
  if (!samples || samples.length < 2) return [];
  const n = samples.length, d0 = samples[0].dist, d1 = samples[n - 1].dist, span = Math.max(1, d1 - d0);
  const cands = [];

  let best = -1, bi = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s += samples[j].w || 0; c++; }
    if (s / c > best) { best = s / c; bi = i; }
  }
  if (best > 0) cands.push({ kind: 'power', d: samples[bi].dist, label: 'Max power', value: `${Math.round(best)} W`, prio: 3 });

  let aMax = -Infinity, aMin = Infinity, ai = 0;
  for (let i = 0; i < n; i++) { const a = samples[i].alt; if (a > aMax) { aMax = a; ai = i; } if (a < aMin) aMin = a; }
  if (aMax - aMin > 25) cands.push({ kind: 'summit', d: samples[ai].dist, label: 'Summit', value: `${Math.round(aMax)} m`, prio: 4 });
  else {
    let gMax = 0, gd = 0;
    for (let d = d0; d <= d1; d += 25) { const g = sampleTrack(track, d).gradePct; if (g > gMax) { gMax = g; gd = d; } }
    if (gMax > 1.5) cands.push({ kind: 'climb', d: gd, label: 'Steepest climb', value: `${gMax.toFixed(1)} %`, prio: 2.5 });
  }

  let vMax = 0, vi = 0;
  for (let i = 0; i < n; i++) { const v = samples[i].v || 0; if (v > vMax) { vMax = v; vi = i; } }
  if (vMax > 0) cands.push({ kind: 'speed', d: samples[vi].dist, label: 'Top speed', value: `${(vMax * 3.6).toFixed(1)} km/h`, prio: 2 });

  if (scenicAt) {
    let sBest = 0, sd = 0;
    for (let d = d0; d <= d1; d += 80) { const p = sampleTrack(track, d).pos; const s = scenicAt(p.x, p.z); if (s > sBest) { sBest = s; sd = d; } }
    if (sBest > 0.2) cands.push({ kind: 'scenic', d: sd, label: 'Sea view', value: `km ${(sd / 1000).toFixed(1)}`, prio: 5 });
  }

  cands.push({ kind: 'finish', d: d1, label: 'Finish', value: `${((d1 - d0) / 1000).toFixed(1)} km`, prio: 1.5 });
  cands.push({ kind: 'mid', d: (d0 + d1) / 2, label: 'On the road', value: `km ${(((d0 + d1) / 2) / 1000).toFixed(1)}`, prio: 0.5 });
  cands.push({ kind: 'start', d: d0, label: 'The start', value: `km ${(d0 / 1000).toFixed(1)}`, prio: 0 });

  // Favour the real moments first. Don't fill with The start while Finish
  // or Top speed are still available. First pass spreads clips (~8 % of the
  // ride). Second pass may still keep Finish a few hundred metres after the
  // climb (~600 m on Croisic), but 500 m is far enough that two moments on
  // the same stretch (top speed ~300 m from max power) don't both appear.
  const main = cands.filter((c) => c.prio >= 1.5);
  const filler = cands.filter((c) => c.prio < 1.5);
  const take = (pool, keep, gap) => {
    for (const h of [...pool].sort((a, b) => b.prio - a.prio)) {
      if (keep.length >= max) break;
      if (keep.some((k) => k.kind === h.kind)) continue;
      if (keep.every((k) => Math.abs(k.d - h.d) >= gap)) keep.push({ ...h });
    }
  };
  const keep = [];
  take(main, keep, Math.max(350, span * 0.08));
  take(main, keep, 500);
  take(filler, keep, Math.max(400, span * 0.1));
  return keep.sort((a, b) => a.d - b.d);
}

function lerpSample(samples, t) {
  const n = samples.length;
  if (t <= samples[0].t) return samples[0];
  if (t >= samples[n - 1].t) return samples[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid].t <= t) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi], u = (t - a.t) / Math.max(1, b.t - a.t);
  return { dist: lerp(a.dist, b.dist, u), v: lerp(a.v || 0, b.v || 0, u), cad: lerp(a.cad || 0, b.cad || 0, u), w: lerp(a.w || 0, b.w || 0, u) };
}

function windowFor(samples, dCenter, durMs, kind) {
  let i = 0;
  while (i < samples.length - 1 && samples[i].dist < dCenter) i++;
  const tC = samples[i].t, tMin = samples[0].t, tMax = samples[samples.length - 1].t;
  const pre = kind === 'finish' ? 0.88 : kind === 'start' ? 0.08 : 0.4;
  let t0 = tC - durMs * pre, t1 = t0 + durMs;
  if (t1 > tMax) { t1 = tMax; t0 = Math.max(tMin, t1 - durMs); }
  if (t0 < tMin) { t0 = tMin; t1 = Math.min(tMax, t0 + durMs); }
  return { t0, t1 };
}

// --- Encoder: WebCodecs H.264 → MP4, VP9 → WebM ------------------------------------
async function pickEncoder(w, h, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  const bitrate = Math.round(w * h * fps * 0.12); // ~3.3 Mb/s @720p, ~7.5 Mb/s @1080x1920
  const tries = [
    { codec: 'avc1.640028', mux: 'mp4', mcodec: 'avc' },
    { codec: 'avc1.4d0028', mux: 'mp4', mcodec: 'avc' },
    { codec: 'avc1.42e028', mux: 'mp4', mcodec: 'avc' },
    { codec: 'vp09.00.40.08', mux: 'webm', mcodec: 'V_VP9' },
    { codec: 'vp8', mux: 'webm', mcodec: 'V_VP8' },
  ];
  for (const t of tries) {
    const config = { codec: t.codec, width: w, height: h, bitrate, framerate: fps, latencyMode: 'quality', ...(t.mux === 'mp4' ? { avc: { format: 'avc' } } : {}) };
    try { const s = await VideoEncoder.isConfigSupported(config); if (s.supported) return { ...t, config }; } catch {}
  }
  return null;
}

// --- Overlay -----------------------------------------------------------------------
function makeOverlay(track, info, W, H) {
  const s = Math.min(W, H) / 720;
  const xs = track.pts.map((p) => p.x), zs = track.pts.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const box = Math.round(170 * s), pad = Math.round(12 * s);
  const bx = W - box - Math.round(24 * s), by = Math.round(24 * s);
  const sc = (box - 2 * pad) / Math.max(maxX - minX, maxZ - minZ, 1);
  const ox = bx + pad + ((box - 2 * pad) - (maxX - minX) * sc) / 2, oz = by + pad + ((box - 2 * pad) - (maxZ - minZ) * sc) / 2;
  const P = (p) => [ox + (p.x - minX) * sc, oz + (p.z - minZ) * sc];
  const font = (px, wgt = 700) => `${wgt} ${Math.round(px * s)}px system-ui, "Segoe UI", Roboto, sans-serif`;
  const pill = (g, x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  const pathTo = (g, dA, dB) => {
    const { pts, cum } = track; let started = false;
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (cum[i] < dA || cum[i] > dB) continue;
      const [x, y] = P(pts[i]); if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
    }
    const [ex, ey] = P(sampleTrack(track, dB).pos); if (started) g.lineTo(ex, ey);
  };
  return function draw(g, t, st) {
    g.save();
    g.textBaseline = 'alphabetic';
    pill(g, bx, by, box, box, 14 * s, 'rgba(10,14,28,.55)');
    g.lineCap = 'round'; g.lineJoin = 'round';
    pathTo(g, 0, track.length); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3 * s; g.stroke();
    pathTo(g, info.d0, st.d); g.strokeStyle = '#ff9f1a'; g.lineWidth = 4 * s; g.stroke();
    const [mx, my] = P(sampleTrack(track, st.d).pos);
    g.beginPath(); g.arc(mx, my, 6 * s, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3 * s; g.strokeStyle = '#ff9f1a'; g.stroke();
    const tl = Math.round(24 * s);
    g.font = font(15, 600); g.fillStyle = 'rgba(255,255,255,.9)';
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 6 * s;
    g.fillText('VÉLO VIRTUEL', tl, tl + 14 * s);
    g.font = font(13, 500); g.fillStyle = 'rgba(255,255,255,.8)';
    g.fillText(info.routeName, tl, tl + 32 * s);
    g.font = font(26, 800); g.fillStyle = '#fff';
    g.fillText(`${((st.d - info.d0) / 1000).toFixed(1)} km`, tl, tl + 64 * s);
    g.shadowBlur = 0;
    if (st.label && st.labelA > 0) {
      g.globalAlpha = st.labelA;
      const lx = tl, ly = H - (st.card > 0.15 ? 230 * s : 120 * s);
      g.font = font(17, 700); const w1 = g.measureText(st.label.toUpperCase()).width;
      g.font = font(34, 800); const w2 = g.measureText(st.labelValue).width;
      const lw = Math.max(w1, w2) + 40 * s;
      pill(g, lx, ly, lw, 92 * s, 16 * s, 'rgba(10,14,28,.62)');
      g.fillStyle = '#ff9f1a'; g.fillRect(lx, ly + 14 * s, 5 * s, 64 * s);
      g.font = font(17, 700); g.fillStyle = '#ffcf7a'; g.fillText(st.label.toUpperCase(), lx + 22 * s, ly + 32 * s);
      g.font = font(34, 800); g.fillStyle = '#fff'; g.fillText(st.labelValue, lx + 22 * s, ly + 72 * s);
      g.globalAlpha = 1;
    }
    if (st.card > 0) {
      g.globalAlpha = st.card;
      const items = info.cards, cols = W >= H ? items.length : 2, rows = Math.ceil(items.length / cols);
      const cw = Math.min(200 * s, (W - 48 * s) / cols - 12 * s), ch = 92 * s, gx = 12 * s;
      const totW = cols * cw + (cols - 1) * gx, x0 = (W - totW) / 2, y0 = H - (rows * (ch + gx)) - 28 * s;
      items.forEach((it, i) => {
        const cx = x0 + (i % cols) * (cw + gx), cy = y0 + Math.floor(i / cols) * (ch + gx);
        pill(g, cx, cy, cw, ch, 16 * s, 'rgba(10,14,28,.66)');
        g.textAlign = 'center';
        g.font = font(15, 600); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(it.l.toUpperCase(), cx + cw / 2, cy + 32 * s);
        g.font = font(30, 800); g.fillStyle = '#fff'; g.fillText(it.v, cx + cw / 2, cy + 72 * s);
      });
      g.textAlign = 'left'; g.globalAlpha = 1;
    }
    if (st.dip > 0) { g.fillStyle = `rgba(0,0,0,${st.dip})`; g.fillRect(0, 0, W, H); }
    g.restore();
  };
}

// --- Cameras -------------------------------------------------------------------------
function frameAt(d, track) {
  const s = sampleTrack(track, d), a = sampleTrack(track, d - 25).pos, b = sampleTrack(track, d + 25).pos;
  let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  return { pos: s.pos, dir: { x: dx, z: dz }, nrm: { x: -dz, z: dx }, grade: s.gradePct };
}

// Four visibly different cameras. Positions stay near the road corridor in
// town (modest lateral offset, or rise above rooftops before pulling back).
// `clear` is the minimum height above terrain; `avoid` is 'raise' or 'pull'
// when a building sits between the camera and the rider.
function camFor(kind, f, u, side) {
  const p = f.pos, dir = f.dir, n = f.nrm;
  const put = (back, lat, up, lookFwd, lookLat, lookY, clear, avoid = 'raise') => ([
    p.x - dir.x * back + n.x * lat, p.y + up, p.z - dir.z * back + n.z * lat,
    p.x + dir.x * lookFwd + n.x * lookLat, p.y + lookY, p.z + dir.z * lookFwd + n.z * lookLat,
    clear, avoid,
  ]);
  switch (kind) {
    case 'scenic': { // wide high side / aerial, land side, looking over the sea
      const e = ease(u);
      return put(lerp(7.0, 5.5, e), -side * lerp(14.5, 16.5, e), lerp(10.8, 9.6, e),
        6, side * lerp(18, 21, e), 0.35, 6, 'raise');
    }
    case 'power': case 'mid': { // slow orbit / arc, front three-quarter
      const ang = lerp(36, 75, ease(u)) * Math.PI / 180;
      const R = 6.4;
      return put(-R * Math.cos(ang), side * R * Math.sin(ang), lerp(2.25, 2.45, u),
        0.8, 0, 1.08, 1.5, 'pull');
    }
    case 'climb': case 'summit': case 'speed': // low side track, near road level, slope ahead
      // A little further and higher than a wheel-level shot so the helmet
      // and front wheel stay in frame, while still reading as a low side.
      return put(lerp(4.4, 4.0, u), -side * lerp(5.0, 5.2, u), lerp(1.58, 1.72, u),
        6.2, 0, 1.28, 1.2, 'pull');
    case 'finish': { // rising crane: start behind the rider, pull up and back
      const ub = ease(u);
      const uh = 1 - (1 - u) * (1 - u); // height leads so we clear rooftops first
      return put(lerp(8.0, 17.5, ub), side * lerp(1.8, 3.4, ub), lerp(2.6, 13.2, uh),
        lerp(4.0, 2.2, ub), 0, 1.05, lerp(1.8, 5.0, uh), 'raise');
    }
    default: // start and anything else: simple chase
      return put(8.5, 2.0, 2.0, 5, 0, 1.05, 1.4, 'pull');
  }
}

// --- Main ----------------------------------------------------------------------------
export async function renderHighlight(ctx, { format = 'landscape', seconds = 15, fps = 30, onProgress = () => {} } = {}) {
  const { renderer, scene, camera, track, samples, groundAt, rider, riderModel, sun, sunDirection } = ctx;
  if (!samples || samples.length < 2) throw new Error('Ride a little longer first — not enough data yet.');
  const F = HL_FORMATS[format] || HL_FORMATS.landscape, W = F.w, H = F.h;
  const d0 = samples[0].dist, d1 = samples[samples.length - 1].dist;
  const highlights = pickHighlights(samples, track, { scenicAt: ctx.scenicAt, max: MAX_CLIPS });
  if (!highlights.length) throw new Error('Ride a little longer first — not enough data yet.');
  const clipS = Math.min(CLIP_S, Math.max(3, seconds / highlights.length));
  const dur = Math.min(15, highlights.length * clipS);
  const N = Math.round(dur * fps);
  const shots = [];
  let tAcc = 0;
  for (let i = 0; i < highlights.length; i++) {
    const h = highlights[i], t0 = tAcc, t1 = Math.min(dur, tAcc + clipS);
    shots.push({ kind: 'hl', h, t0, t1, win: windowFor(samples, h.d, (t1 - t0) * 1000, h.kind), last: i === highlights.length - 1 });
    tAcc = t1;
  }
  const info = {
    d0, routeName: ctx.routeName,
    subtitle: `${new Date(samples[0].t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} · ${((d1 - d0) / 1000).toFixed(1)} km`,
    cards: ctx.cards,
  };
  const overlay = makeOverlay(track, info, W, H);
  const seaSideAt = (p, nrm) => {
    if (!ctx.scenicAt) return 1;
    let s = 0;
    for (const r of [60, 140, 260]) {
      s += ctx.scenicAt(p.x + nrm.x * r, p.z + nrm.z * r, true) - ctx.scenicAt(p.x - nrm.x * r, p.z - nrm.z * r, true);
    }
    return s >= 0 ? 1 : -1;
  };

  const tmpLook = new THREE.Vector3();
  const tmpFrom = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const isRiderPart = (obj) => {
    for (let o = obj; o; o = o.parent) {
      if (o === rider || o === riderModel || o === riderModel?.group) return true;
    }
    return false;
  };
  const ignoreHit = (obj) => {
    if (!obj || isRiderPart(obj)) return true;
    if (obj.isSprite || obj.isPoints || obj.isLine || obj.isSkinnedMesh) return true;
    if (obj === window._skyDome) return true;
    if (window._skyClouds && window._skyClouds.includes?.(obj)) return true;
    const n = obj.name || '';
    if (/sky|cloud|sea|water|foam/i.test(n)) return true;
    return false;
  };
  // Pre-collect solid meshes so we never recurse into objects with a missing
  // matrixWorld (some props in the scene graph throw inside Raycaster).
  const occluders = [];
  scene.traverse((o) => {
    if (o.isMesh && o.geometry && o.matrixWorld && !ignoreHit(o)) occluders.push(o);
  });
  const hitsToward = (fx, fy, fz, cx, cy, cz, slack = 0.55) => {
    tmpDir.set(cx - fx, cy - fy, cz - fz);
    const dist = tmpDir.length();
    if (dist < 1) return [];
    tmpDir.multiplyScalar(1 / dist);
    tmpFrom.set(fx, fy, fz);
    ray.set(tmpFrom, tmpDir);
    ray.near = 0.7;
    ray.far = Math.max(0.8, dist - slack);
    try {
      return ray.intersectObjects(occluders, false).filter((h) => h.distance > 0.7);
    } catch {
      return [];
    }
  };
  // If something stands between the rider and the camera, either raise above
  // it or pull in along the same line so we don't fly through a house.
  const deocclude = (cx, cy, cz, lx, ly, lz, avoid) => {
    const fx = rider.position.x, fy = rider.position.y + 1.05, fz = rider.position.z;
    const hits = hitsToward(fx, fy, fz, cx, cy, cz);
    if (!hits.length) return [cx, cy, cz];
    if (avoid !== 'pull') {
      for (const extra of [1.5, 3, 5, 8, 11]) {
        if (!hitsToward(fx, fy, fz, cx, cy + extra, cz).length) return [cx, cy + extra, cz];
      }
    }
    const h = hits[0];
    tmpDir.set(cx - fx, cy - fy, cz - fz);
    const dist = tmpDir.length() || 1;
    tmpDir.multiplyScalar(1 / dist);
    const d = Math.max(3.2, Math.min(dist, h.distance - 0.7));
    let nx = fx + tmpDir.x * d, ny = fy + tmpDir.y * d, nz = fz + tmpDir.z * d;
    if (avoid === 'pull' && hitsToward(fx, fy, fz, nx, ny, nz).length) {
      for (const extra of [1.2, 2.5, 4]) {
        if (!hitsToward(fx, fy, fz, nx, ny + extra, nz).length) return [nx, ny + extra, nz];
      }
    }
    return [nx, ny, nz];
  };
  const place = (cx, cy, cz, lx, ly, lz, minClear = 2.5, avoid = 'raise') => {
    if (groundAt) cy = Math.max(cy, groundAt(cx, cz) + minClear);
    [cx, cy, cz] = deocclude(cx, cy, cz, lx, ly, lz, avoid);
    if (groundAt) cy = Math.max(cy, groundAt(cx, cz) + Math.min(minClear, 1.15));
    camera.position.set(cx, cy, cz); tmpLook.set(lx, ly, lz); camera.lookAt(tmpLook);
  };
  const roadYAt = (pos, dir) => {
    if (!groundAt) return pos.y;
    const nx = -dir.z * 2, nz = dir.x * 2;
    return Math.max(pos.y, groundAt(pos.x, pos.z), groundAt(pos.x + nx, pos.z + nz), groundAt(pos.x - nx, pos.z - nz));
  };

  function stateAt(t) {
    const sh = shots.find((s) => t >= s.t0 && t < s.t1) || shots[shots.length - 1];
    const u = clamp01((t - sh.t0) / Math.max(1e-3, sh.t1 - sh.t0));
    const ride = lerpSample(samples, lerp(sh.win.t0, sh.win.t1, u));
    const st = { d: ride.dist, v: ride.v, cad: ride.cad, title: 0, label: sh.h.label, labelValue: sh.h.value, labelA: 0, card: 0, dip: 0, kind: sh.h.kind };
    if (sh !== shots[0] && t - sh.t0 < 0.12) st.dip = 0.55 * (1 - (t - sh.t0) / 0.12);
    if (!sh.last && sh.t1 - t < 0.10) st.dip = Math.max(st.dip, 0.55 * (1 - (sh.t1 - t) / 0.10));
    st.labelA = clamp01(u * 8) * (sh.last ? clamp01((0.55 - u) * 8) : clamp01((1 - u) * 10));
    if (sh.last) st.card = clamp01((u - 0.42) * 5);
    const f = frameAt(st.d, track);
    const side = seaSideAt(f.pos, f.nrm);
    st.cam = camFor(sh.h.kind, f, u, side);
    st.ride = ride;
    return st;
  }

  const oldPR = renderer.getPixelRatio(), oldSize = renderer.getSize(new THREE.Vector2());
  const oldAspect = camera.aspect, oldFov = camera.fov;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.fov = W >= H ? 55 : 70; camera.updateProjectionMatrix();
  const comp = document.createElement('canvas'); comp.width = W; comp.height = H;
  const g = comp.getContext('2d');

  const enc = await pickEncoder(W, H, fps);
  let muxer = null, encoder = null, recorder = null, recChunks = [], mime = '', ext = '', stream = null, vtrack = null;
  if (enc) {
    if (enc.mux === 'mp4') {
      muxer = new Mp4Muxer({ target: new Mp4Target(), video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
      mime = 'video/mp4'; ext = 'mp4';
    } else {
      muxer = new WebmMuxer({ target: new WebmTarget(), video: { codec: enc.mcodec, width: W, height: H, frameRate: fps }, firstTimestampBehavior: 'offset' });
      mime = 'video/webm'; ext = 'webm';
    }
    let encErr = null;
    encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { encErr = e; } });
    encoder.configure(enc.config);
    encoder._err = () => encErr;
  } else {
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    mime = types.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || 'video/webm';
    ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
    stream = comp.captureStream(0); vtrack = stream.getVideoTracks()[0];
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(W * H * fps * 0.12) });
    recorder.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
    recorder.start();
  }

  let poster = null;
  const t0 = performance.now();
  const last = shots[shots.length - 1];
  const posterFrame = Math.round((last.t0 + (last.t1 - last.t0) * 0.72) * fps);
  const baseSea = ctx.seaMat ? ctx.seaMat.uniforms.uTime.value : 0;
  try {
    for (let i = 0; i < N; i++) {
      const t = i / fps, st = stateAt(t);
      const s = sampleTrack(track, st.d);
      rider.position.set(s.pos.x, roadYAt(s.pos, s.dir) + 0.42, s.pos.z);
      rider.rotation.y = Math.atan2(s.dir.x, s.dir.z);
      riderModel.update(1 / fps, st.cad || 80, st.v || 8);
      if (sun && sunDirection) { sun.position.set(s.pos.x + sunDirection.x * 100, s.pos.y + sunDirection.y * 100, s.pos.z + sunDirection.z * 100); sun.target.position.set(s.pos.x, s.pos.y, s.pos.z); }
      const c = st.cam; place(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7] || 'raise');
      const wantFov = st.kind === 'scenic' ? 60 : 55;
      if (camera.fov !== wantFov) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
      if (window._skyDome) window._skyDome.position.copy(camera.position);
      if (window._skyClouds) for (const cl of window._skyClouds) if (cl.userData.offset) cl.position.set(camera.position.x + cl.userData.offset.x, camera.position.y + cl.userData.offset.y, camera.position.z + cl.userData.offset.z);
      if (ctx.seaMat) ctx.seaMat.uniforms.uTime.value = baseSea + t;
      if (window._coastUpdaters && (i % 2 === 0 || st.dip > 0)) for (const fn of window._coastUpdaters) fn(camera);
      renderer.render(scene, camera);
      g.drawImage(renderer.domElement, 0, 0, W, H);
      overlay(g, t, st);
      if (i === posterFrame) poster = await new Promise((r) => comp.toBlob(r, 'image/jpeg', 0.9));
      if (encoder) {
        if (encoder._err()) throw encoder._err();
        const frame = new VideoFrame(comp, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        frame.close();
        while (encoder.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 1));
      } else {
        vtrack.requestFrame();
        const due = t0 + ((i + 1) * 1000) / fps;
        const wait = due - performance.now(); await new Promise((r) => setTimeout(r, Math.max(0, wait)));
      }
      if (i % 6 === 0) { onProgress(i / N); await new Promise((r) => setTimeout(r, 0)); }
    }
    let blob;
    if (encoder) {
      await encoder.flush(); if (encoder._err()) throw encoder._err();
      encoder.close(); muxer.finalize();
      blob = new Blob([muxer.target.buffer], { type: mime });
    } else {
      await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
      blob = new Blob(recChunks, { type: mime.split(';')[0] });
    }
    onProgress(1);
    return { blob, mime, ext, poster, width: W, height: H, fps, seconds: dur, frames: N, codec: enc ? enc.codec : mime,
      renderMs: Math.round(performance.now() - t0), highlights };
  } finally {
    if (ctx.seaMat) ctx.seaMat.uniforms.uTime.value = baseSea;
    renderer.setPixelRatio(oldPR); renderer.setSize(oldSize.x, oldSize.y, false);
    camera.aspect = oldAspect; camera.fov = oldFov; camera.updateProjectionMatrix();
    if (encoder && encoder.state !== 'closed') try { encoder.close(); } catch {}
  }
}
