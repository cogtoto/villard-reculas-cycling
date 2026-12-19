// Small peloton (v0.5.58; breakaway / dropped gaps v0.5.64): up to 2 bot riders who share the player's physics, ride an endurance
// pace, stay together with the player (elastic group), take turns on the front and give a draft.
// Own code. Bots reuse the manga rider model (rider.js) with their own jersey colours.
import * as THREE from 'three';
import { BIKE, resistance, stepSpeed } from './physics.js';
import { createRider } from './rider.js';

// ---------- settings (persisted) ----------
export const PACES = {                    // fraction of the player's FTP: [flat/low, climbing/high]
  easy: [0.55, 0.65],
  endurance: [0.65, 0.75],
  tempo: [0.76, 0.87],
};
const LS_COUNT = 'vv.bots', LS_PACE = 'vv.botPace';
export function loadPelotonSettings() {
  let count = 2, pace = 'endurance';
  try {
    const c = localStorage.getItem(LS_COUNT); if (c !== null && /^[012]$/.test(c)) count = Number(c);
    const p = localStorage.getItem(LS_PACE); if (p && PACES[p]) pace = p;
  } catch { /* private mode */ }
  return { count, pace };
}
export function savePelotonSettings({ count, pace }) {
  try { localStorage.setItem(LS_COUNT, String(count)); localStorage.setItem(LS_PACE, pace); } catch { /* private mode */ }
}

// ---------- drafting ----------
export const BIKE_LEN = 1.7;   // wheel to wheel, metres
const SPACING = BIKE_LEN + 0.6; // centre-to-centre in a paceline (0.6 m wheel gap)
const DRAFT_MAX = 0.36;         // CdA reduction right on the wheel (≈ −27 % effort on the flat at 30 km/h)
/** CdA reduction (0..DRAFT_MAX) for a wheel gap (m) and a lateral offset (m) to the rider ahead. */
export function draftReduction(gap, lateral = 0) {
  if (!(gap > -0.3) || gap > 4) return 0;
  const g = Math.max(0.2, gap);
  let r = g <= 1 ? DRAFT_MAX : g <= 3 ? DRAFT_MAX - (g - 1) * 0.12 : 0.12 * (4 - g);
  r *= Math.max(0, 1 - (lateral * lateral) / 0.9); // on the wheel: full; half a metre off: ~70 %; a metre off: none
  return Math.max(0, r);
}
/** Power saving (0..1) at speed v thanks to a CdA reduction, everything else equal. */
export function draftSaving(red, v, gradePct, altM = 0) {
  if (red <= 0 || v < 1) return 0;
  const full = resistance(v, gradePct, altM), drafted = resistance(v, gradePct, altM, { ...BIKE, cda: BIKE.cda * (1 - red) });
  return full > 0 ? Math.max(0, 1 - drafted / full) : 0;
}
/** Grade (%) equivalent of the aero force saved: lets a smart trainer in sim mode feel the draft. */
export function draftGradeEquivalent(red, v, altM = 0) {
  if (red <= 0) return 0;
  const rho = 1.225 * Math.exp(-altM / 8500);
  return (0.5 * rho * BIKE.cda * red * v * v) / (BIKE.mass * BIKE.g) * 100;
}

// ---------- bots ----------
const LOOKS = [
  { name: 'Red', colors: { jersey: 0xd8392f, jerseyGrey: 0xa92a24, jerseyFold: 0xc4322a, navy: 0xf4f4f2, helmet: 0xd8392f, hair: 0x2a1a12, sock: 0xf2f2f0 } },
  { name: 'Blue', colors: { jersey: 0x2c6bd3, jerseyGrey: 0x1f4f9e, jerseyFold: 0x2860bd, navy: 0xf4f4f2, helmet: 0x1d2b48, hair: 0x8a5a2b, skin: 0xd9a27c, skinShade: 0xc98e6a } },
];
const RIGHT = new THREE.Vector3();
// bots behind the player ride in echelon (~0.9 m aside) so they stay out of the chase camera's view of him
const LAT_AHEAD = 0.15, LAT_BEHIND = 1.25, LAT_PASS = 0.95, LAT_MAX = 1.35; // + = right side of the road
const W_RATE = 70;      // W/s: bots change power smoothly
const CAM_CORRIDOR_BACK = 9, CORRIDOR_SIN = 0.2; // a bot up to 9 m behind, within ~11 deg of the line camera -> player, hides the player
const START_HOLD = 10, RELAY_HOLD = 14; // s during which the player cannot retake a place a bot is taking
const PASS_LEAD = 1.5; // the player is ahead of a bot by this much (m) before he takes the place on the line
const KP = 16, KV = 55; // elastic: W per metre off the slot, W per m/s off the slot speed
// Breakaway / dropped (v0.5.64): the group is anchored at an offset `gap` from the player (m, + = group ahead).
// The anchor rides the group's own pace speed, so a player above / below the group's power opens a gap,
// held at most GAP_MAX for GAP_HOLD s, then the group bridges back into his draft / eases off to wait for him.
export const ELASTIC = {
  GAP_SOFT: 8,     // m: inside this the group stays together (normal elastic group)
  GAP_MAX: 50,     // m: farthest the group trails / leads
  GAP_HOLD: 30,    // s: time held at the max gap before regrouping
  PULL_IN: 0.35,   // m/s: in the together state the anchor eases back to 0 at this rate
  REGROUP_V: 1.6,  // m/s: closing speed when bridging back / waiting
  COOLDOWN: 25,    // s after a regroup before a new split can start
  EASE_T: 5,       // s: the gap has been shrinking this long before the max -> regroup early
};

function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

export function createPeloton({ scene, sampleTrack, groundAt, getFtp, settings }) {
  const bots = [];
  let launch = 0; // 1 right after the start, fades to 0 over ~12 s: bots roll off at the player's speed
  let wasLive = false;
  let track = null, loop = true, laps = 0, lastPlayerD = 0, holdT = 0, relayT = 0, relayDur = 90, playerFrontT = 0, relaySeed = 1;
  // line order, front to back: bot indices and 'P' (the player)
  let order = [];
  let pace = settings.pace;
  const player = { u: 0, v: 0, lat: 0, red: 0, saving: 0, gradeEq: 0 };
  // elastic group state: 'together' | 'trail' (player attacked) | 'ahead' (player dropped) | 'regroup'
  const group = { state: 'together', gap: 0, rate: 0, v: 0, holdT: 0, cool: 0, from: '' };

  for (let i = 0; i < settings.count; i++) {
    const m = createRider({ colors: LOOKS[i].colors });
    m.group.name = 'bot-' + LOOKS[i].name.toLowerCase();
    scene.add(m.group);
    bots.push({ i, model: m, u: 0, v: 0, w: 0, lat: 0, red: 0, cad: 86 + i * 3, name: LOOKS[i].name });
  }

  const L = () => (track ? track.length : 1);
  const relayLen = () => 60 + 60 * hash(relaySeed++); // 1–2 min on the front

  function place(u0) {
    // start in the default line: first bot leads, the player second, the other bot third (already in their slots, echelon behind)
    order = bots.length === 2 ? [bots[0].i, 'P', bots[1].i] : bots.map((b) => b.i).concat(['P']);
    bots.forEach((b, k) => {
      const pi = order.indexOf('P'), j = order.indexOf(b.i);
      b.u = u0 + (pi - j) * SPACING; b.v = 0; b.w = 0; b.red = 0;
      b.lat = j < pi ? LAT_AHEAD : LAT_BEHIND * (j % 2 ? 1 : -1);
    });
    relayT = 0; relayDur = relayLen(); playerFrontT = 0;
    holdT = START_HOLD; // the bots roll off first; the player can take the front after a few seconds
    for (const b of bots) b.w = 0.7 * getFtp() * 0.9;
    group.state = 'together'; group.gap = 0; group.rate = 0; group.v = 0; group.holdT = 0; group.cool = 0; group.from = '';
  }

  function reset(trackIn, playerD, isLoop = true) {
    track = trackIn; loop = isLoop; laps = 0; lastPlayerD = playerD;
    player.u = playerD; player.v = 0;
    place(playerD);
  }

  function slotOf(id) { // longitudinal slot relative to the player (metres), shifted by the group's gap
    const pi = order.indexOf('P'), k = order.indexOf(id);
    return (pi - k) * SPACING + group.gap;
  }
  function wheelAhead(u, lat, self) { // nearest rider ahead on (about) the same line: gap and lateral offset
    let best = null;
    const consider = (ou, olat) => {
      const d = ou - u; if (d <= 0.05) return;
      const dl = olat - lat; if (Math.abs(dl) > 0.8) return;
      if (!best || d < best.d) best = { d, dl };
    };
    for (const b of bots) if (b !== self) consider(b.u, b.lat);
    if (self) consider(player.u, player.lat);
    return best ? { gap: best.d - BIKE_LEN, lat: best.dl } : null;
  }
  function pacePower(gradePct) {
    const [lo, hi] = PACES[pace], ftp = getFtp(), mid = (lo + hi) / 2, half = (hi - lo) / 2;
    let f = mid + half * Math.max(-1, Math.min(1, gradePct / 4));   // more on climbs, less on false flats down
    if (gradePct < -3) f = Math.max(0.3, lo - (-3 - gradePct) * 0.07); // descents: soft pedalling
    return f * ftp;
  }

  // natural speed of the group at its pace (front rider's power, the others drafting: ~15 % less drag on average)
  const GROUP_BIKE = { ...BIKE, cda: BIKE.cda * 0.85 };
  function updateGroup(dt, playerV, s) {
    const E = ELASTIC;
    if (launch > 0 || playerV < 0.3) { // rolling off together / player stopped: the group waits on him
      group.v = playerV; group.rate = 0;
      return;
    }
    group.v = stepSpeed(group.v || playerV, pacePower(s.gradePct), s.gradePct, dt, s.pos.y, GROUP_BIKE);
    group.cool = Math.max(0, group.cool - dt);
    let rate = group.v - playerV; // m/s the group gains on the player at its own pace
    const g = group.gap;
    if (group.state === 'together') {
      if (group.cool > 0) rate = 0; // just regrouped: stick together for a while
      rate -= Math.sign(g) * Math.min(Math.abs(g) / dt, E.PULL_IN); // elastic pull towards 0
      if (g < -E.GAP_SOFT) { group.state = 'trail'; group.holdT = 0; }
      else if (g > E.GAP_SOFT) { group.state = 'ahead'; group.holdT = 0; }
    } else if (group.state === 'trail' || group.state === 'ahead') {
      const sgn = group.state === 'ahead' ? 1 : -1;
      if (sgn * g >= E.GAP_MAX - 0.5) group.holdT += dt;
      if (sgn * (g + rate * dt) > E.GAP_MAX) rate = (sgn * E.GAP_MAX - g) / dt;   // hold at the max gap
      group.easeT = sgn * rate < 0 ? (group.easeT || 0) + dt : 0; // the player stopped widening the gap (eased up / dug in)
      if (group.holdT >= E.GAP_HOLD || group.easeT > E.EASE_T) { group.from = group.state; group.state = 'regroup'; group.easeT = 0; }
      else if (sgn * g < 2 && sgn * rate <= 0) { group.state = 'together'; group.holdT = 0; } // player eased up / caught back early
    }
    if (group.state === 'regroup') {
      const sgn = Math.sign(g) || 1;
      rate = -sgn * Math.min(E.REGROUP_V, 0.2 + 0.12 * Math.abs(g), Math.abs(g) / dt); // eases in over the last ~12 m: no overshoot
      if (sgn > 0) rate = Math.max(rate, -playerV); // waiting: the group never rides backwards
      if (Math.abs(g + rate * dt) < 0.5) { group.state = 'together'; group.from = ''; group.holdT = 0; group.cool = E.COOLDOWN; rate = -g / dt; }
    }
    group.rate = rate;
    group.gap = g + rate * dt;
  }

  /**
   * Advance the group. playerD: player's distance along the track (wraps on loops),
   * playerV: speed (m/s), live: ride running (false = intro / paused: everyone waits).
   */
  function update(dt, playerD, playerV, live) {
    if (!track) return;
    // unwrap the player's distance on loop routes, detect teleports (debug jumps, resets)
    if (loop && lastPlayerD - playerD > L() / 2) laps++;
    lastPlayerD = playerD;
    const pu = playerD + laps * L();
    if (Math.abs(pu - player.u) > 60 || bots.some((b) => Math.abs(b.u - pu) > 150)) { player.u = pu; place(pu); }
    player.u = pu; player.v = playerV;
    if (live && !wasLive) launch = 1;
    wasLive = live;
    if (live) launch = Math.max(0, launch - dt / 12);
    if (!bots.length) { player.red = player.saving = player.gradeEq = 0; return; }

    // --- elastic group anchor: rides the group's pace speed; opens / holds / closes the gap to the player ---
    if (live) updateGroup(dt, playerV, sampleTrack(track, playerD));
    else { group.rate = 0; group.v = playerV; }
    if (group.state === 'trail' || (group.state === 'regroup' && group.from === 'trail')) { const pi = order.indexOf('P'); if (pi > 0) { order.splice(pi, 1); order.unshift('P'); } }
    if (group.state === 'ahead' || (group.state === 'regroup' && group.from === 'ahead')) { const pi = order.indexOf('P'); if (pi !== order.length - 1) { order.splice(pi, 1); order.push('P'); } }
    // --- line order: the player can go to the front any time, bots slot in behind ---
    for (;;) {
      const pi = order.indexOf('P');
      if (pi === 0) break;
      const ahead = bots[order[pi - 1]];
      if (holdT <= 0 && player.u > ahead.u + PASS_LEAD) { order.splice(pi, 1); order.splice(pi - 1, 0, 'P'); } else break;
    }
    // --- relays: every 1-2 min the bot on the front pulls off and drops to the back of the line;
    //     if the player has been on the front for a relay, the first bot behind comes through ---
    if (live) {
      holdT -= dt;
      relayT += dt;
      const pi = order.indexOf('P');
      if (pi === 0 && group.state === 'together') playerFrontT += dt; else playerFrontT = 0;
      if (group.state !== 'together') relayT = Math.min(relayT, relayDur - 5); // no relays while split
      if (relayT > relayDur) {
        relayT = 0; relayDur = relayLen();
        if (order[0] !== 'P') { order.push(order.shift()); } // the bot on the front pulls off and drops to the back of the line
      }
      if (pi === 0 && playerFrontT > relayDur && order.length > 1) { playerFrontT = 0; relayT = 0; order.splice(0, 1); order.splice(1, 0, 'P'); holdT = RELAY_HOLD; }
    }

    // --- player's draft (used by main.js for the physics, the HUD and the trainer) ---
    const pw = wheelAhead(player.u, player.lat, null);
    const here = sampleTrack(track, playerD);
    player.red = pw ? draftReduction(pw.gap, pw.lat) : 0;
    player.saving = draftSaving(player.red, Math.max(playerV, 0), Math.max(0, here.gradePct), here.pos.y); // shown against the effort on the flat / climb (on a descent the effort is tiny anyway)
    player.gradeEq = draftGradeEquivalent(player.red, Math.max(playerV, 0), here.pos.y);

    // --- bots ---
    const ftp = getFtp();
    const maxW = ftp * (group.state === 'regroup' && group.from === 'trail' ? 1.6 : 1.15), head = order[0];
    const vRef = Math.max(0, playerV + group.rate); // speed of the group's anchor
    for (const b of bots) {
      const s = sampleTrack(track, ((b.u % L()) + L()) % L());
      const wa = wheelAhead(b.u, b.lat, b);
      b.red = wa ? draftReduction(wa.gap, wa.lat) : 0;
      const bike = b.red ? { ...BIKE, cda: BIKE.cda * (1 - b.red) } : BIKE;
      let target = 0;
      if (live) {
        const slotU = player.u + slotOf(b.i), e = slotU - b.u, ev = vRef - b.v;
        // base power: the bot on the front rides its pace; the others match the speed of the line
        let base;
        if (head === b.i) base = pacePower(s.gradePct);
        else { const vr = Math.max(vRef, 0.5); base = resistance(vr, s.gradePct, s.pos.y, bike) * vr / BIKE.drivetrain; }
        target = base + KP * Math.max(-12, Math.min(12, e)) + KV * Math.max(-3, Math.min(3, ev));
        target = Math.max(0, Math.min(maxW, target));
        if (vRef < 0.3 && Math.abs(e) < 3) target = 0; // the player stopped: wait
      }
      b.w += Math.max(-W_RATE * dt, Math.min(W_RATE * dt, target - b.w));
      if (!live) b.w = 0;
      b.v = live ? stepSpeed(b.v, b.w, s.gradePct, dt, s.pos.y, bike) : 0;
      if (live && launch > 0) b.v += (vRef - b.v) * launch * Math.min(1, dt * 2); // start together, then the slot control takes over
      if (live && b.v < vRef) { const eb = player.u + slotOf(b.i) - b.u; if (eb > 1) b.v += Math.min(vRef - b.v, Math.min(0.8, 0.2 * eb) * dt); } // dropped behind its slot (e.g. descent): close up gradually
      // too far ahead of its slot on a descent: brake like a real rider
      if (live) { const e = player.u + slotOf(b.i) - b.u; if (e < -2 && b.v > vRef + 0.4) b.v = Math.max(vRef + 0.4, b.v - 2.5 * dt);
        if ((group.cool > 0 || group.state === 'regroup') && e < -0.5 && b.v > vRef - 0.6) b.v = Math.max(vRef - Math.min(0.6, 0.3 * -e), b.v - 2.5 * dt); } // bridged back: settle into the slot, don't overshoot
      if (!loop) b.u = Math.min(b.u + b.v * dt, L()); else b.u += b.v * dt;

      // lateral line: almost on the wheel ahead of the player, echelon behind him; move out to pass
      const pi = order.indexOf('P'), k = order.indexOf(b.i);
      let lt = k < pi ? LAT_AHEAD : LAT_BEHIND * (k % 2 ? 1 : -1);
      const others = [{ u: player.u, lat: 0, k: pi }].concat(bots.filter((o) => o !== b).map((o) => ({ u: o.u, lat: o.lat, k: order.indexOf(o.i) })));
      for (const o of others) {
        if (Math.abs(o.u - b.u) < BIKE_LEN + 0.4 && (o.k < k || (o.lat === 0 && o.u > b.u - 0.5))) { // overlapping a rider: keep clear of their line
          if (Math.abs(lt - o.lat) < LAT_PASS) lt = o.lat + (o.lat <= 0 ? LAT_PASS : -LAT_PASS);
        }
      }
      lt = Math.max(-LAT_MAX, Math.min(LAT_MAX, lt));
      b.lat += Math.max(-0.7 * dt, Math.min(0.7 * dt, lt - b.lat));
    }
    // keep the bots' feet on the pedals
    for (const b of bots) b.cad += ((b.w > 15 ? 84 + 6 * Math.min(1, b.w / ftp) : 0) - b.cad) * Math.min(1, dt * 2);
  }

  /** Put the bot models on the road (same height rule as the player's rider). */
  function render(dt, camera) {
    if (!track) return;
    for (const b of bots) {
      const s = sampleTrack(track, ((b.u % L()) + L()) % L());
      RIGHT.set(-s.dir.z, 0, s.dir.x).normalize();
      const x = s.pos.x + RIGHT.x * b.lat, z = s.pos.z + RIGHT.z * b.lat;
      let y = s.pos.y;
      if (groundAt) { const nx = -s.dir.z * 2, nz = s.dir.x * 2;
        y = Math.max(s.pos.y, groundAt(s.pos.x, s.pos.z), groundAt(s.pos.x + nx, s.pos.z + nz), groundAt(s.pos.x - nx, s.pos.z - nz)); }
      const g = b.model.group;
      g.position.set(x, y + 0.42, z);
      g.rotation.y = Math.atan2(s.dir.x, s.dir.z);
      const dc2 = camera ? camera.position.distanceToSquared(g.position) : 0;
      g.visible = !camera || (dc2 < 300 * 300 && dc2 > 2.6 * 2.6); // far away or right on top of the chase camera: hidden
      // a bot between the camera and the player that would cover him (near the camera-to-player line) is hidden until it is aside
      if (g.visible && camera && b.u < player.u - 0.3 && player.u - b.u < CAM_CORRIDOR_BACK) {
        const dx = camera.position.x - g.position.x, dz = camera.position.z - g.position.z;
        const f = sampleTrack(track, ((player.u % L()) + L()) % L());
        const px = f.pos.x - g.position.x, pz = f.pos.z - g.position.z; // from the bot to the player
        const behindCam = dx * px + dz * pz < 0; // the camera is on the far side of the bot from the player: bot is between them
        const side = Math.abs(px * RIGHT.z - pz * RIGHT.x) / (Math.hypot(px, pz) || 1); // sine of the angle off the line to the player
        if (behindCam && side < CORRIDOR_SIN) g.visible = false;
      }
      if (g.visible) b.model.update(dt, b.cad, b.v);
    }
  }

  function setPace(p) { if (PACES[p]) pace = p; }
  function dispose() { for (const b of bots) scene.remove(b.model.group); bots.length = 0; }

  return {
    reset, update, render, setPace, dispose, player,
    get bots() { return bots; },
    get group() { return { ...group }; },
    get order() { return order.map((x) => (x === 'P' ? 'you' : bots[x].name)); },
  };
}
