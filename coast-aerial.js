// coast-aerial.js — Pornichet – Le Croisic only: automatic "Tour de France" helicopter shots.
// Intro flyby over Baguenaud & La Pierre Percée, then ten 15 s landmark-aimed helicopter views on the
// outbound and return halves (La Baule, Le Pouliguen, Côte Sauvage, Batz, salt pans, Le Croisic, Bonne Source). Camera-only: 0 draw calls.
import * as THREE from 'three';

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));            // smoothstep
const easeIO = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // cubic in-out

// Trigger windows (km along the GPX, checked against public/pornichet-croisic.gpx) and helicopter
// set-up. Each zone aims at a real landmark (lat/lon) or, for the salt pans, at the centroid of the
// œillet cells (terrain class 4) found beside the road. Every shot is capped at maxHold = 15 s.
export const AERIAL_ZONES = [
  { id: 'baule-out', label: 'Baie de La Baule', km: [7.2, 8.0], h: 70, back: 95, side: 40, mix: 0.55, maxHold: 15, poi: [47.2745, -2.3905] },
  { id: 'hermitage-out', label: "Hôtel Barrière L'Hermitage · La Baule", km: [9.07, 9.28], h: 22, back: 42, side: -30, mix: 0.74, lookY: 10, maxHold: 14, poi: [47.28033, -2.41029] },
  { id: 'pouliguen', label: 'Port du Pouliguen', km: [10.6, 11.3], h: 42, back: 60, side: 30, mix: 0.75, maxHold: 15, poi: [47.2723, -2.4310] },
  { id: 'cote-sauvage', label: 'Côte Sauvage', km: [15.8, 16.6], h: 48, back: 70, side: 35, mix: 0.5, maxHold: 15, poi: [47.2618, -2.4560] },
  { id: 'batz', label: 'Batz-sur-Mer · Saint-Guénolé', km: [18.3, 19.0], h: 55, back: 80, side: 35, mix: 0.85, maxHold: 15, poi: [47.2778, -2.4808] },
  { id: 'marais-out', label: 'Marais salants (Batz – Le Croisic)', km: [20.8, 21.4], h: 62, back: 70, side: 20, mix: 0.9, maxHold: 15, marsh: true },
  { id: 'croisic', label: 'Port du Croisic · Notre-Dame-de-Pitié', km: [22.1, 23.0], h: 45, back: 65, side: 30, mix: 0.75, maxHold: 15, poi: [47.2932, -2.5122] },
  { id: 'marais', label: 'Marais salants (retour)', km: [29.7, 30.3], h: 62, back: 70, side: 20, mix: 0.9, maxHold: 15, marsh: true },
  { id: 'pouliguen-ret', label: 'Baie du Pouliguen (retour)', km: [38.2, 38.9], h: 50, back: 70, side: 30, mix: 0.6, maxHold: 15, poi: [47.2700, -2.4290] },
  { id: 'hermitage-ret', label: "Hôtel Barrière L'Hermitage (retour)", km: [40.66, 40.87], h: 22, back: 42, side: 30, mix: 0.74, lookY: 10, maxHold: 14, poi: [47.28033, -2.41029] },
  { id: 'baule-ret', label: 'Baie de La Baule (retour)', km: [41.8, 42.6], h: 70, back: 95, side: 40, mix: 0.55, maxHold: 15, poi: [47.2745, -2.3960] },
  { id: 'bonne-source', label: 'Pornichet · Bonne Source → Baguenaud & La Pierre Percée', km: [48.2, 48.9], h: 60, back: 80, side: 30, mix: 0.45, maxHold: 15, poi: [47.2293, -2.3501] },
];
export const AERIAL_INTRO = { km: [0, 0.4], out: 3.0, hold: 2.2, back: 1.5, rise: 55, standoff: 1500, height: 150,
  bag: [47.234986, -2.355828], pp: [47.2236159, -2.3443661] };
const EASE_IN = 1.5, EASE_OUT = 1.5;

export function createCoastAerial({ camera, sampleTrack, getTrack, getTerrain, getGroundAt, isBusy = () => false }) {
  let ready = false, active = null, lastDist = -1, introDone = false;
  const done = new Set();
  const P = new THREE.Vector3(), L = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  const basePos = new THREE.Vector3(), baseQuat = new THREE.Quaternion();
  let intro = null;

  function init() {
    const T = getTerrain(), track = getTrack(); if (!T || !track) return false;
    for (const z of AERIAL_ZONES) {
      if (z.marsh) { // centroid of the salt-pan cells within 400 m of this stretch of road
        let sx = 0, sz = 0, n = 0;
        for (let d = z.km[0] * 1000; d <= z.km[1] * 1000; d += 50) { const s = sampleTrack(track, d);
          for (let dx = -400; dx <= 400; dx += 25) for (let dz = -400; dz <= 400; dz += 25)
            if (T.classAt(s.pos.x + dx, s.pos.z + dz) === 4) { sx += s.pos.x + dx; sz += s.pos.z + dz; n++; } }
        if (n) z.target = new THREE.Vector3(sx / n, T.SEA + 1, sz / n);
        z.cells = n;
      } else if (z.poi) { const [x, zz] = T.toXZ(z.poi[0], z.poi[1]); z.target = new THREE.Vector3(x, T.SEA + 1, zz); }
    }
    const [bx, bz] = T.toXZ(AERIAL_INTRO.bag[0], AERIAL_INTRO.bag[1]), [px, pz] = T.toXZ(AERIAL_INTRO.pp[0], AERIAL_INTRO.pp[1]);
    const mx = (bx + px) / 2, mz = (bz + pz) / 2, s0 = sampleTrack(track, 0).pos;
    let ux = s0.x - mx, uz = s0.z - mz; const ul = Math.hypot(ux, uz); ux /= ul; uz /= ul;
    intro = { look: new THREE.Vector3(mx, T.SEA + 2, mz),
      pos: new THREE.Vector3(mx + ux * AERIAL_INTRO.standoff, T.SEA + AERIAL_INTRO.height, mz + uz * AERIAL_INTRO.standoff),
      drift: new THREE.Vector3(-uz, 0, ux) };
    M.lookAt(intro.pos, intro.look, UP); intro.q = new THREE.Quaternion().setFromRotationMatrix(M);
    ready = true; return true;
  }

  function zonePose(z, s, rp, t) {
    const g = getGroundAt && getGroundAt();
    let tx = s.dir.x, tz = s.dir.z;                                          // fallback: look down the road
    if (z.target) { tx = z.target.x - rp.x; tz = z.target.z - rp.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; }
    const a = (t - 0.5) * 0.7;                                               // slow ±20° helicopter orbit over the 15 s
    const ca = Math.cos(a), sa = Math.sin(a);
    const bx = -tx * z.back + -tz * z.side, bz = -tz * z.back + tx * z.side;   // behind the rider, opposite the landmark
    P.set(rp.x + bx * ca - bz * sa, rp.y + z.h, rp.z + bx * sa + bz * ca);
    if (g) P.y = Math.max(P.y, g(P.x, P.z) + z.h * 0.6);
    if (z.target) L.set(rp.x + (z.target.x - rp.x) * z.mix, Math.max(z.lookY ? rp.y + z.lookY : z.target.y, rp.y * (1 - z.mix)), rp.z + (z.target.z - rp.z) * z.mix);
    else L.set(rp.x + tx * 40, rp.y, rp.z + tz * 40);
  }

  function blendTo(w) {
    basePos.copy(camera.position); baseQuat.copy(camera.quaternion);      // the normal ride camera of this frame
    M.lookAt(P, L, UP); Q.setFromRotationMatrix(M);
    camera.position.copy(basePos).lerp(P, w);
    camera.quaternion.copy(baseQuat).slerp(Q, w);
  }

  function start(kind, z) { active = { kind, z, t: 0, w: 0, out: false, outT: 0 }; }

  function update(dt, { distanceM, rider, live }) {
    if (!ready && !init()) return;
    const track = getTrack();
    if (lastDist >= 0 && distanceM < lastDist - 50) { done.clear(); if (distanceM < 400) introDone = false; } // new lap
    if (active && lastDist >= 0 && Math.abs(distanceM - lastDist) > 250) active = null;                 // teleport: drop the shot
    lastDist = distanceM;
    if (!live) { if (active) active.out = true; }
    else if (!active && !isBusy() && !window._cameraOverride) {
      const km = distanceM / 1000;
      if (!introDone && km >= AERIAL_INTRO.km[0] && km <= AERIAL_INTRO.km[1]) { introDone = true; start('intro', null); }
      else for (const z of AERIAL_ZONES) if (!done.has(z.id) && km >= z.km[0] && km <= z.km[1]) { done.add(z.id); start('zone', z); break; }
    }
    if (!active) return;
    const a = active; a.t += dt;
    const rp = rider.position;
    if (a.kind === 'intro') {
      const I = AERIAL_INTRO, tHold = I.out + I.hold, tEnd = tHold + I.back;
      if (a.out && a.t < tHold) a.t = tHold;                                   // cancelled / paused: swoop straight back
      let w;
      if (a.t < I.out) w = easeIO(a.t / I.out);
      else if (a.t < tHold) w = 1;
      else w = 1 - easeIO((a.t - tHold) / I.back);
      const drift = Math.min(1, Math.max(0, (a.t - I.out * 0.6) / (I.hold + I.out * 0.4))) * 30;     // slow helicopter slide while lingering
      P.copy(intro.pos).addScaledVector(intro.drift, drift);
      L.copy(intro.look);
      basePos.copy(camera.position); baseQuat.copy(camera.quaternion);
      M.lookAt(P, L, UP); Q.setFromRotationMatrix(M);
      camera.position.copy(basePos).lerp(P, w);
      camera.position.y += Math.sin(Math.PI * w) * I.rise;                    // helicopter arc over the bay
      camera.quaternion.copy(baseQuat).slerp(Q, easeIO(Math.min(1, w * 1.25)));
      if (a.t >= tEnd) active = null;
      return;
    }
    const z = a.z, span = (z.km[1] - z.km[0]) * 1000;
    const prog = Math.min(1, Math.max(0, (distanceM - z.km[0] * 1000) / span));
    if (distanceM > z.km[1] * 1000 || a.t > EASE_IN + z.maxHold) a.out = true;
    let w;
    if (a.out) { a.outT += dt; w = Math.min(a.w, 1 - ease(a.outT / EASE_OUT)); if (a.outT >= EASE_OUT) { active = null; return; } }
    else { w = ease(a.t / EASE_IN); a.w = w; }
    zonePose(z, sampleTrack(track, distanceM), rp, Math.max(prog, Math.min(1, a.t / (EASE_IN + z.maxHold))));
    blendTo(w);
  }

  const cancel = () => { if (active) active.out = true; };
  const reset = () => { active = null; introDone = false; done.clear(); lastDist = -1; };
  addEventListener('keydown', (e) => { if (active && /^[cCvV]$/.test(e.key)) cancel(); }); // camera keys: hand control back
  return {
    update, cancel, reset,
    isActive: () => !!active,
    state: () => (active ? { kind: active.kind, id: active.z?.id || 'intro', t: +active.t.toFixed(2), out: active.out } : null),
    play: (id) => { if (!ready) init(); done.add(id); if (id === 'intro') { introDone = true; start('intro', null); } else { const z = AERIAL_ZONES.find((q) => q.id === id); if (z) start('zone', z); } },
    _setT: (t) => { if (active) active.t = t; },
    zones: () => AERIAL_ZONES.map((z) => ({ id: z.id, label: z.label, km: z.km, h: z.h, maxHold: z.maxHold, cells: z.cells, target: z.target && [Math.round(z.target.x), Math.round(z.target.z)] })),
  };
}
