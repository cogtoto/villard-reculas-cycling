// Occasional cinematic camera variations during a live ride.
// Recipes follow the highlight-video cameras (high side / aerial, front
// three-quarter orbit, low side tracking, plus a fixed roadside pass-by)
// but run in the gameplay loop and always ease back to the chase camera.

import * as THREE from 'three';

export const RIDE_CAM_PREF = 'vv.rideCameras';
export const SHOT_KINDS = ['side', 'aerial', 'front34', 'low', 'roadside'];

export function loadRideCameraPref() {
  const v = localStorage.getItem(RIDE_CAM_PREF);
  if (v === 'off' || v === '0' || v === 'false') return false;
  return true; // default ON
}

export function saveRideCameraPref(on) {
  localStorage.setItem(RIDE_CAM_PREF, on ? 'on' : 'off');
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);

// Still / cinematic pose used by the live ride cameras and by ride photos.
export function shotPose(kind, f, u, side, extra = {}) {
  const p = f.pos, dir = f.dir, n = f.nrm;
  const put = (back, lat, up, lookFwd, lookLat, lookY, clear, avoid = 'raise') => ({
    x: p.x - dir.x * back + n.x * lat,
    y: p.y + up,
    z: p.z - dir.z * back + n.z * lat,
    lx: p.x + dir.x * lookFwd + n.x * lookLat,
    ly: p.y + lookY,
    lz: p.z + dir.z * lookFwd + n.z * lookLat,
    clear, avoid,
  });
  const e = ease(u);
  switch (kind) {
    case 'aerial':
      return put(
        lerp(8, 6, e), -side * lerp(12, 16, e), lerp(11, 16.5, e),
        lerp(8, 14, e), side * 2, lerp(-0.4, -1.2, e),
        6, 'raise',
      );
    case 'side':
      return put(
        lerp(3.6, 2.4, e), -side * lerp(7.6, 8.6, e), lerp(2.35, 2.65, e),
        3.6, 0, 1.15,
        2.0, 'raise',
      );
    case 'front34': {
      const ang = lerp(40, 78, e) * Math.PI / 180;
      const R = lerp(6.8, 7.4, e);
      return put(
        -R * Math.cos(ang), side * R * Math.sin(ang), lerp(2.2, 2.55, e),
        0.4, 0, 1.1,
        1.6, 'pull',
      );
    }
    case 'low':
      return put(
        lerp(4.2, 3.6, e), -side * lerp(5.2, 5.6, e), lerp(1.55, 1.75, e),
        5.5, 0, 1.2,
        1.25, 'pull',
      );
    case 'roadside': {
      const a = extra.anchor;
      return {
        x: a.x, y: a.y, z: a.z,
        lx: f.pos.x, ly: f.pos.y + 1.12, lz: f.pos.z,
        clear: a.clear ?? 1.6, avoid: 'raise',
      };
    }
    default:
      return put(9, 0, 4, 15, 0, 1, 2.5, 'raise');
  }
}

export function createRideCameras({
  camera,
  scene,
  sampleTrack,
  getTrack,
  getGroundAt,
  getRider,
  getRiderModel,
  isRideLive,
}) {
  let enabled = loadRideCameraPref();
  let phase = 'chase'; // chase | in | hold | out
  let shot = null;
  let phaseT = 0;
  let timeToNext = 0;
  let lastKind = '';
  let lastSide = 0;
  let lastDist = 0;
  let frame = 0;

  const cfg = {
    gapMin: 45,
    gapMax: 75,
    firstMin: 25,
    firstMax: 50,
    durMin: 6,
    durMax: 10,
    blend: 1.2,
    steepGrade: 12,
    preferHighGrade: 8,
    sequence: null,
  };
  let seqI = 0;

  const chasePos = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const cinePos = new THREE.Vector3();
  const cineLook = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const tmpFrom = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  let occluders = [];
  let occludersAt = 0;

  function scheduleNext(isFirst) {
    timeToNext = isFirst ? rand(cfg.firstMin, cfg.firstMax) : rand(cfg.gapMin, cfg.gapMax);
  }

  function abort() {
    phase = 'chase';
    shot = null;
    phaseT = 0;
  }

  function pickSide() {
    let s = Math.random() < 0.5 ? -1 : 1;
    if (s === lastSide && Math.random() < 0.65) s = -s;
    return s;
  }

  function pickKind(grade) {
    if (cfg.sequence && cfg.sequence.length) {
      const k = cfg.sequence[seqI % cfg.sequence.length];
      seqI += 1;
      return k;
    }
    const ag = Math.abs(grade);
    let pool;
    if (ag >= cfg.steepGrade) pool = ['aerial', 'side'];
    else if (ag >= cfg.preferHighGrade) pool = ['aerial', 'side', 'front34'];
    else pool = SHOT_KINDS.slice();
    const filtered = pool.filter((k) => k !== lastKind);
    if (filtered.length) pool = filtered;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function frameAt(d) {
    const track = getTrack();
    const s = sampleTrack(track, d);
    const a = sampleTrack(track, Math.max(0, d - 20)).pos;
    const b = sampleTrack(track, d + 20).pos;
    let dx = b.x - a.x, dz = b.z - a.z;
    const L = Math.hypot(dx, dz) || 1;
    dx /= L; dz /= L;
    return { pos: s.pos, dir: { x: dx, z: dz }, nrm: { x: -dz, z: dx }, grade: s.gradePct };
  }

  function makeAnchor(d, side, speed) {
    // Place the camera a few seconds ahead, close to the verge, so the rider
    // actually fills the frame as they pass (not a distant garden view).
    const ahead = Math.max(12, Math.min(22, (speed || 8) * 3.0));
    const f = frameAt(d + ahead);
    const lat = side * 5.1;
    const x = f.pos.x + f.nrm.x * lat - f.dir.x * 0.4;
    const z = f.pos.z + f.nrm.z * lat - f.dir.z * 0.4;
    let y = f.pos.y + 1.7;
    const groundAt = getGroundAt();
    if (groundAt) y = Math.max(y, groundAt(x, z) + 1.45);
    return { x, y, z, d: d + ahead, clear: 1.45 };
  }

  function camFor(kind, f, u, side, extra) {
    return shotPose(kind, f, u, side, extra);
  }

  function isIgnored(obj, rider, riderModel) {
    for (let o = obj; o; o = o.parent) {
      if (o === rider || o === riderModel || o === riderModel?.group) return true;
    }
    if (obj.isSprite || obj.isPoints || obj.isLine || obj.isSkinnedMesh) return true;
    if (obj === window._skyDome) return true;
    if (window._skyClouds && window._skyClouds.includes?.(obj)) return true;
    const n = obj.name || '';
    if (/sky|cloud|sea|water|foam/i.test(n)) return true;
    return false;
  }

  function refreshOccluders(force) {
    const now = performance.now();
    if (!force && now - occludersAt < 2000) return;
    occludersAt = now;
    occluders = [];
    const rider = getRider();
    const riderModel = getRiderModel();
    const cx = camera.position.x, cz = camera.position.z;
    const maxR2 = 90 * 90;
    scene.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.matrixWorld) return;
      if (isIgnored(o, rider, riderModel)) return;
      const wp = o.getWorldPosition(tmpFrom);
      const dx = wp.x - cx, dz = wp.z - cz;
      if (dx * dx + dz * dz > maxR2) return;
      occluders.push(o);
    });
  }

  function hitsToward(fx, fy, fz, cx, cy, cz, slack = 0.55) {
    tmpDir.set(cx - fx, cy - fy, cz - fz);
    const dist = tmpDir.length();
    if (dist < 1 || !occluders.length) return [];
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
  }

  function deocclude(cx, cy, cz, avoid) {
    const rider = getRider();
    if (!rider) return [cx, cy, cz];
    const fx = rider.position.x, fy = rider.position.y + 1.05, fz = rider.position.z;
    const hits = hitsToward(fx, fy, fz, cx, cy, cz);
    if (!hits.length) return [cx, cy, cz];
    if (avoid !== 'pull') {
      for (const extra of [1.5, 3, 5, 8, 12]) {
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
      for (const extra of [1.2, 2.5, 4, 6]) {
        if (!hitsToward(fx, fy, fz, nx, ny + extra, nz).length) return [nx, ny + extra, nz];
      }
    }
    return [nx, ny, nz];
  }

  function keepClearOfRider(x, y, z) {
    const rider = getRider();
    if (!rider) return [x, y, z];
    const fx = rider.position.x, fy = rider.position.y + 1.05, fz = rider.position.z;
    const dx = x - fx, dy = y - fy, dz = z - fz;
    const d = Math.hypot(dx, dy, dz);
    if (d < 3.4 && d > 0.05) {
      const s = 3.4 / d;
      return [fx + dx * s, fy + dy * s, fz + dz * s];
    }
    return [x, y, z];
  }

  function placeCinematic(c) {
    let { x, y, z, lx, ly, lz, clear, avoid } = c;
    const groundAt = getGroundAt();
    if (groundAt) y = Math.max(y, groundAt(x, z) + (clear || 1.6));
    if (groundAt) {
      const rider = getRider();
      const tx = rider ? rider.position.x : lx;
      const ty = rider ? rider.position.y + 1.1 : ly;
      const tz = rider ? rider.position.z : lz;
      let minY = y;
      for (const t of [0.25, 0.5, 0.75]) {
        const hx = x + (tx - x) * t, hz = z + (tz - z) * t;
        const gy = groundAt(hx, hz) + 1.2;
        minY = Math.max(minY, (gy - ty * t) / (1 - t));
      }
      const cap = (rider ? rider.position.y : ly) + 28;
      y = Math.max(y, Math.min(minY, cap));
    }
    [x, y, z] = deocclude(x, y, z, avoid || 'raise');
    [x, y, z] = keepClearOfRider(x, y, z);
    if (groundAt) y = Math.max(y, groundAt(x, z) + Math.min(clear || 1.6, 1.2));
    cinePos.set(x, y, z);
    cineLook.set(lx, ly, lz);
  }

  function beginShot(distanceM, grade, speed) {
    const kind = pickKind(grade);
    const side = pickSide();
    lastKind = kind;
    lastSide = side;
    shot = {
      kind,
      side,
      dur: rand(cfg.durMin, cfg.durMax),
      blend: cfg.blend,
      anchor: kind === 'roadside' ? makeAnchor(distanceM, side, speed) : null,
      t: 0,
    };
    phase = 'in';
    phaseT = 0;
    refreshOccluders(true);
  }

  function applyBlend(u) {
    const k = ease(u);
    tmpPos.lerpVectors(chasePos, cinePos, k);
    tmpLook.lerpVectors(chaseLook, cineLook, k);
    camera.position.copy(tmpPos);
    camera.lookAt(tmpLook);
  }

  function update(dt, info) {
    const { distanceM, gradePct, speed, chaseP, chaseL } = info;
    chasePos.copy(chaseP);
    chaseLook.copy(chaseL);

    if (!enabled || !isRideLive() || window._cameraOverride) {
      if (phase !== 'chase') {
        abort();
        scheduleNext(false);
      }
      return false;
    }

    if (lastDist && Math.abs(distanceM - lastDist) > 80) {
      if (phase !== 'chase') abort();
      scheduleNext(false);
    }
    lastDist = distanceM;

    if (phase === 'chase') {
      timeToNext -= dt;
      if (timeToNext <= 0) {
        if (Math.abs(gradePct) > cfg.steepGrade + 2) {
          timeToNext = rand(8, 16);
          return false;
        }
        if (!getTrack()) return false;
        beginShot(distanceM, gradePct, speed);
      } else {
        return false;
      }
    }

    if (!shot || !getTrack()) {
      abort();
      return false;
    }

    frame += 1;
    if (frame % 3 === 0) refreshOccluders(false);

    const uShot = clamp01(shot.t / Math.max(0.001, shot.dur));
    const f = frameAt(distanceM);
    placeCinematic(camFor(shot.kind, f, uShot, shot.side, shot));

    if (phase === 'in') {
      phaseT += dt;
      shot.t += dt;
      const uIn = clamp01(phaseT / shot.blend);
      applyBlend(uIn);
      if (uIn >= 1) { phase = 'hold'; phaseT = 0; }
      return true;
    }
    if (phase === 'hold') {
      shot.t += dt;
      phaseT += dt;
      applyBlend(1);
      // End the hold so in + hold + out lasts about `dur` seconds.
      let done = shot.t >= shot.dur - shot.blend;
      if (shot.kind === 'roadside' && shot.anchor && distanceM > shot.anchor.d + 14) done = true;
      if (done) { phase = 'out'; phaseT = 0; }
      return true;
    }
    if (phase === 'out') {
      phaseT += dt;
      shot.t += dt;
      const uOut = clamp01(phaseT / shot.blend);
      applyBlend(1 - uOut);
      if (uOut >= 1) {
        abort();
        scheduleNext(false);
      }
      return true;
    }
    return false;
  }

  function setEnabled(on) {
    enabled = !!on;
    saveRideCameraPref(enabled);
    if (!enabled && phase !== 'chase') {
      abort();
      scheduleNext(false);
    }
    return enabled;
  }

  scheduleNext(true);

  return {
    update,
    isEnabled: () => enabled,
    setEnabled,
    toggle() { return setEnabled(!enabled); },
    reset() {
      abort();
      lastKind = '';
      lastDist = 0;
      seqI = 0;
      scheduleNext(true);
    },
    setTiming(partial) {
      Object.assign(cfg, partial || {});
    },
    // Start a named shot on the next update (used by the demo recorder).
    queueShot(kind, side) {
      if (kind) {
        lastKind = '';
        cfg.sequence = [kind];
        seqI = 0;
      }
      if (side === -1 || side === 1) lastSide = -side; // pickSide will often flip toward `side`
      timeToNext = 0;
    },
    getState: () => ({
      enabled,
      phase,
      kind: shot?.kind || null,
      side: shot?.side || null,
      timeToNext,
      t: shot?.t || 0,
      dur: shot?.dur || 0,
    }),
    kinds: SHOT_KINDS,
  };
}
