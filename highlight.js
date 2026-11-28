// Ride highlight video (≤ 15 s): replays the ridden part of the route with drone
// cameras, auto-picked highlights and a small overlay, rendered OFFLINE at a fixed
// timestep (each frame gets its own timestamp) so a slow iGPU never makes it stutter.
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

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

// --- Highlights picked from the 1 Hz ride samples ---------------------------------
export function pickHighlights(samples, track, { scenicAt = null, max = 3 } = {}) {
  if (!samples || samples.length < 2) return [];
  const n = samples.length, d0 = samples[0].dist, d1 = samples[n - 1].dist, span = Math.max(1, d1 - d0);
  const out = [];
  // 5 s rolling power
  let best = -1, bi = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s += samples[j].w || 0; c++; }
    if (s / c > best) { best = s / c; bi = i; }
  }
  if (best > 0) out.push({ kind: 'power', d: samples[bi].dist, label: 'Max power', value: `${Math.round(best)} W`, prio: 2 });
  // summit / steepest climb
  let aMax = -Infinity, aMin = Infinity, ai = 0;
  for (let i = 0; i < n; i++) { const a = samples[i].alt; if (a > aMax) { aMax = a; ai = i; } if (a < aMin) aMin = a; }
  if (aMax - aMin > 25) out.push({ kind: 'summit', d: samples[ai].dist, label: 'Summit', value: `${Math.round(aMax)} m`, prio: 3 });
  else {
    let gMax = 0, gd = 0;
    for (let d = d0; d <= d1; d += 25) { const g = sampleTrack(track, d).gradePct; if (g > gMax) { gMax = g; gd = d; } }
    if (gMax > 4) out.push({ kind: 'climb', d: gd, label: 'Steepest climb', value: `${gMax.toFixed(1)} %`, prio: 1 });
  }
  // top speed
  let vMax = 0, vi = 0, vSum = 0;
  for (let i = 0; i < n; i++) { const v = samples[i].v || 0; vSum += v; if (v > vMax) { vMax = v; vi = i; } }
  if (vMax > 1.25 * (vSum / n)) out.push({ kind: 'speed', d: samples[vi].dist, label: 'Top speed', value: `${(vMax * 3.6).toFixed(1)} km/h`, prio: 1 });
  // scenic (sea) spot
  if (scenicAt) {
    let sBest = 0, sd = 0;
    for (let d = d0; d <= d1; d += 80) { const p = sampleTrack(track, d).pos; const s = scenicAt(p.x, p.z); if (s > sBest) { sBest = s; sd = d; } }
    if (sBest > 0.2) out.push({ kind: 'scenic', d: sd, label: 'Sea view', value: `km ${(sd / 1000).toFixed(1)}`, prio: 4 });
  }
  // keep the best, spaced along the ride
  const gap = Math.max(200, span * 0.05), keep = [];
  for (const h of out.sort((a, b) => b.prio - a.prio)) {
    if (keep.length >= max) break;
    if (keep.every((k) => Math.abs(k.d - h.d) >= gap)) keep.push(h);
  }
  return keep.sort((a, b) => a.d - b.d);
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
  // mini map geometry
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
    // mini map
    pill(g, bx, by, box, box, 14 * s, 'rgba(10,14,28,.55)');
    g.lineCap = 'round'; g.lineJoin = 'round';
    pathTo(g, 0, track.length); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3 * s; g.stroke();
    pathTo(g, info.d0, st.d); g.strokeStyle = '#ff9f1a'; g.lineWidth = 4 * s; g.stroke();
    const [mx, my] = P(sampleTrack(track, st.d).pos);
    g.beginPath(); g.arc(mx, my, 6 * s, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3 * s; g.strokeStyle = '#ff9f1a'; g.stroke();
    // brand + live distance (top-left)
    const tl = Math.round(24 * s);
    g.font = font(15, 600); g.fillStyle = 'rgba(255,255,255,.9)';
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 6 * s;
    g.fillText('VÉLO VIRTUEL', tl, tl + 14 * s);
    g.font = font(26, 800); g.fillStyle = '#fff';
    g.fillText(`${((st.d - info.d0) / 1000).toFixed(1)} km`, tl, tl + 48 * s);
    g.shadowBlur = 0;
    // title card (intro)
    if (st.title > 0) {
      g.globalAlpha = st.title;
      const tw = Math.min(W - 48 * s, 760 * s), th = 108 * s, tx = (W - tw) / 2, ty = H * 0.66;
      pill(g, tx, ty, tw, th, 18 * s, 'rgba(10,14,28,.62)');
      g.textAlign = 'center'; g.fillStyle = '#fff';
      let size = 38; g.font = font(size, 800);
      while (g.measureText(info.routeName).width > tw - 40 * s && size > 18) { size -= 2; g.font = font(size, 800); }
      g.fillText(info.routeName, W / 2, ty + 50 * s);
      g.font = font(19, 500); g.fillStyle = 'rgba(255,255,255,.85)';
      g.fillText(info.subtitle, W / 2, ty + 86 * s);
      g.textAlign = 'left'; g.globalAlpha = 1;
    }
    // highlight label (bottom-left)
    if (st.label && st.labelA > 0) {
      g.globalAlpha = st.labelA;
      const lx = tl, ly = H - 120 * s;
      g.font = font(17, 700); const w1 = g.measureText(st.label.toUpperCase()).width;
      g.font = font(34, 800); const w2 = g.measureText(st.labelValue).width;
      const lw = Math.max(w1, w2) + 40 * s;
      pill(g, lx, ly, lw, 92 * s, 16 * s, 'rgba(10,14,28,.62)');
      g.fillStyle = '#ff9f1a'; g.fillRect(lx, ly + 14 * s, 5 * s, 64 * s);
      g.font = font(17, 700); g.fillStyle = '#ffcf7a'; g.fillText(st.label.toUpperCase(), lx + 22 * s, ly + 32 * s);
      g.font = font(34, 800); g.fillStyle = '#fff'; g.fillText(st.labelValue, lx + 22 * s, ly + 72 * s);
      g.globalAlpha = 1;
    }
    // final stats card
    if (st.card > 0) {
      g.globalAlpha = st.card;
      const items = info.cards, cols = W >= H ? items.length : 2, rows = Math.ceil(items.length / cols);
      const cw = Math.min(200 * s, (W - 48 * s) / cols - 12 * s), ch = 92 * s, gx = 12 * s;
      const totW = cols * cw + (cols - 1) * gx, x0 = (W - totW) / 2, y0 = H - (rows * (ch + gx)) - 56 * s;
      items.forEach((it, i) => {
        const cx = x0 + (i % cols) * (cw + gx), cy = y0 + Math.floor(i / cols) * (ch + gx);
        pill(g, cx, cy, cw, ch, 16 * s, 'rgba(10,14,28,.66)');
        g.textAlign = 'center';
        g.font = font(15, 600); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(it.l.toUpperCase(), cx + cw / 2, cy + 32 * s);
        g.font = font(30, 800); g.fillStyle = '#fff'; g.fillText(it.v, cx + cw / 2, cy + 72 * s);
      });
      g.textAlign = 'left'; g.globalAlpha = 1;
    }
    // shot cut dip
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

function buildTimeline(info, highlights, dur) {
  const shots = [];
  const intro = 2.6, outro = 2.2;
  const hlDur = highlights.length ? Math.min(1.8, (dur - intro - outro - 4.0) / highlights.length) : 0;
  const fly = dur - intro - outro - hlDur * highlights.length;
  let t = 0;
  shots.push({ kind: 'intro', t0: t, t1: (t += intro) });
  shots.push({ kind: 'fly', t0: t, t1: (t += fly) });
  for (const h of highlights) shots.push({ kind: 'hl', h, t0: t, t1: (t += hlDur) });
  shots.push({ kind: 'outro', t0: t, t1: dur });
  return shots;
}

// --- Main ----------------------------------------------------------------------------
export async function renderHighlight(ctx, { format = 'landscape', seconds = 15, fps = 30, onProgress = () => {} } = {}) {
  const { renderer, scene, camera, track, samples, groundAt, rider, riderModel, sun, sunDirection } = ctx;
  if (!samples || samples.length < 2) throw new Error('Ride a little longer first — not enough data yet.');
  const F = HL_FORMATS[format] || HL_FORMATS.landscape, W = F.w, H = F.h;
  const dur = Math.min(15, Math.max(6, seconds)), N = Math.round(dur * fps);
  const d0 = samples[0].dist, d1 = samples[samples.length - 1].dist;
  const highlights = pickHighlights(samples, track, { scenicAt: ctx.scenicAt });
  const shots = buildTimeline({}, highlights, dur);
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

  // terrain-safe camera
  const tmpLook = new THREE.Vector3();
  const place = (cx, cy, cz, lx, ly, lz, minClear = 2.5) => {
    if (groundAt) cy = Math.max(cy, groundAt(cx, cz) + minClear);
    camera.position.set(cx, cy, cz); tmpLook.set(lx, ly, lz); camera.lookAt(tmpLook);
  };
  const roadYAt = (pos, dir) => {
    if (!groundAt) return pos.y;
    const nx = -dir.z * 2, nz = dir.x * 2;
    return Math.max(pos.y, groundAt(pos.x, pos.z), groundAt(pos.x + nx, pos.z + nz), groundAt(pos.x - nx, pos.z - nz));
  };

  function stateAt(t) {
    const sh = shots.find((s) => t >= s.t0 && t < s.t1) || shots[shots.length - 1];
    const u = clamp01((t - sh.t0) / (sh.t1 - sh.t0));
    const st = { d: d0, title: 0, label: null, labelA: 0, card: 0, dip: 0, kind: sh.kind };
    // short dips at cuts
    const edge = Math.min(t - sh.t0, sh.t1 - t);
    if (sh !== shots[0] && t - sh.t0 < 0.12) st.dip = 0.6 * (1 - (t - sh.t0) / 0.12);
    if (sh !== shots[shots.length - 1] && sh.t1 - t < 0.08) st.dip = Math.max(st.dip, 0.6 * (1 - (sh.t1 - t) / 0.08));
    void edge;
    if (sh.kind === 'intro') {
      const f = frameAt(d0 + 30, track), c = f.pos, ang = Math.atan2(f.dir.x, f.dir.z) + Math.PI + lerp(-0.7, 0.35, ease(u));
      const R = lerp(170, 120, ease(u)), Hh = lerp(85, 60, ease(u));
      st.d = d0 + u * 10;
      st.cam = [c.x + Math.sin(ang) * R, c.y + Hh, c.z + Math.cos(ang) * R, c.x, c.y + 2, c.z, 20];
      st.title = clamp01(u * 4) * clamp01((1 - u) * 5);
    } else if (sh.kind === 'fly') {
      const k = ease(u);
      st.d = lerp(d0 + 10, d1, k);
      const f = frameAt(st.d, track), back = frameAt(st.d - 95, track), ahead = frameAt(st.d + 70, track);
      const side = seaSideAt(f.pos, f.nrm);
      st.cam = [back.pos.x - f.nrm.x * side * 30, Math.max(back.pos.y, f.pos.y) + 58, back.pos.z - f.nrm.z * side * 30,
        ahead.pos.x + f.nrm.x * side * 18, ahead.pos.y, ahead.pos.z + f.nrm.z * side * 18, 40]; // clears 4-storey sea-front blocks
    } else if (sh.kind === 'hl') {
      const h = sh.h; st.label = h.label; st.labelValue = h.value;
      st.labelA = clamp01(u * 6) * clamp01((1 - u) * 6);
      st.d = h.d - 12 + u * 24;
      const f = frameAt(st.d, track), p = f.pos;
      const side = seaSideAt(p, f.nrm);
      if (h.kind === 'scenic') {
        // high on the land side, looking over the rider to the sea
        // drone above the roofs, slightly on the land side, looking over the road to the sea
        const up = lerp(40, 32, ease(u));
        st.cam = [p.x - f.nrm.x * side * 18 - f.dir.x * 30, p.y + up, p.z - f.nrm.z * side * 18 - f.dir.z * 30,
          p.x + f.nrm.x * side * 70 + f.dir.x * 50, p.y - 6, p.z + f.nrm.z * side * 70 + f.dir.z * 50, 26];
      } else if (h.kind === 'summit' || h.kind === 'climb') {
        // low, in front, rider coming at the camera
        const a = frameAt(st.d + 13, track).pos;
        st.cam = [a.x + f.nrm.x * 0.7, a.y + lerp(1.7, 2.3, u), a.z + f.nrm.z * 0.7, p.x, p.y + 1.1, p.z, 1.5];
      } else if (h.kind === 'speed') {
        // side tracking shot
        st.cam = [p.x - f.nrm.x * side * 9 - f.dir.x * 2, p.y + 2.6, p.z - f.nrm.z * side * 9 - f.dir.z * 2, p.x + f.dir.x * 2, p.y + 1, p.z + f.dir.z * 2, 1.5];
      } else {
        // power: low chase, pushing in
        const back = lerp(10, 6, ease(u));
        st.cam = [p.x - f.dir.x * back + f.nrm.x * 2.2, p.y + lerp(2.2, 1.6, u), p.z - f.dir.z * back + f.nrm.z * 2.2,
          p.x + f.dir.x * 6, p.y + 1.1, p.z + f.dir.z * 6, 1.4];
      }
    } else {
      // outro: rise and orbit away from the finish
      st.d = d1;
      // pull back and up on the open (sea) side, behind the rider, away from the buildings
      const f = frameAt(d1, track), c = f.pos, side = seaSideAt(c, f.nrm), k = ease(u);
      const back = lerp(9, 34, k), lat = lerp(2.5, 22, k), up = lerp(2.6, 26, k);
      st.cam = [c.x - f.dir.x * back + f.nrm.x * side * lat, c.y + up, c.z - f.dir.z * back + f.nrm.z * side * lat, c.x + f.dir.x * 6, c.y + 1, c.z + f.dir.z * 6, 2.2];
      st.card = clamp01((u - 0.12) * 5);
    }
    return st;
  }

  // --- set up output size + offline render loop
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
    // last resort: MediaRecorder, paced in real time
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    mime = types.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || 'video/webm';
    ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
    stream = comp.captureStream(0); vtrack = stream.getVideoTracks()[0];
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(W * H * fps * 0.12) });
    recorder.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
    recorder.start();
  }

  let poster = null;
  const t0 = performance.now(), posterFrame = Math.round((shots[shots.length - 1].t0 + 1.6) * fps);
  const baseSea = ctx.seaMat ? ctx.seaMat.uniforms.uTime.value : 0;
  try {
    for (let i = 0; i < N; i++) {
      const t = i / fps, st = stateAt(t);
      // rider on the road at the ghost distance
      const s = sampleTrack(track, st.d);
      rider.position.set(s.pos.x, roadYAt(s.pos, s.dir) + 0.42, s.pos.z);
      rider.rotation.y = Math.atan2(s.dir.x, s.dir.z);
      riderModel.update(1 / fps, st.kind === 'outro' ? 0 : 88, st.kind === 'outro' ? 0 : 9);
      if (sun && sunDirection) { sun.position.set(s.pos.x + sunDirection.x * 100, s.pos.y + sunDirection.y * 100, s.pos.z + sunDirection.z * 100); sun.target.position.set(s.pos.x, s.pos.y, s.pos.z); }
      const c = st.cam; place(c[0], c[1], c[2], c[3], c[4], c[5], c[6]);
      if (window._skyDome) window._skyDome.position.copy(camera.position);
      if (window._skyClouds) for (const cl of window._skyClouds) if (cl.userData.offset) cl.position.set(camera.position.x + cl.userData.offset.x, camera.position.y + cl.userData.offset.y, camera.position.z + cl.userData.offset.z);
      if (ctx.seaMat) ctx.seaMat.uniforms.uTime.value = baseSea + t;
      if (window._coastUpdaters && (i % 3 === 0 || st.dip > 0)) for (const f of window._coastUpdaters) f(camera);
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
        const due = t0 + ((i + 1) * 1000) / fps; // real-time pacing for MediaRecorder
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
