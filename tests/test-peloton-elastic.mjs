// Deterministic simulation of the elastic group (breakaway / dropped / normal). Run: node tests/test-peloton-elastic.mjs
import { BIKE, stepSpeed } from '../physics.js';
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d, style: {} }) };
const { createPeloton, ELASTIC } = await import('../peloton.js');
const FTP = 160, LEN = 20000;
const track = { length: LEN };
const sampleTrack = (_t, m) => ({ gradePct: 0, pos: { x: 0, y: 5, z: m }, dir: { x: 0, y: 0, z: 1 } });
const scene = { add() {}, remove() {} };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

function run(name, wattsAt, secs) {
  const p = createPeloton({ scene, sampleTrack, groundAt: null, getFtp: () => FTP, settings: { count: 2, pace: 'endurance' } });
  let d = 100, v = 0; p.reset(track, d, true);
  const dt = 0.1, log = [];
  for (let i = 1; i <= secs / dt; i++) {
    const t = i * dt, w = wattsAt(t, p);
    const bike = p.player.red ? { ...BIKE, cda: BIKE.cda * (1 - p.player.red) } : BIKE;
    v = stepSpeed(v, w, 0, dt, 5, bike); d += v * dt; if (d >= LEN) d -= LEN;
    p.update(dt, d, v, true);
    const pu = p.player.u, g = p.group;
    const rel = p.bots.map((b) => b.u - pu);
    log.push({ t: +t.toFixed(1), w, state: g.state, gap: g.gap, hold: g.holdT, cool: g.cool, rel, red: p.player.red, botRed: p.bots.map((b) => b.red), order: p.order.join('>'), kmh: v * 3.6, lat: p.bots.map((b) => b.lat) });
  }
  return log;
}
const first = (log, f) => log.find(f);
const fmt = (s) => s ? 't=' + s.t + ' gap=' + s.gap.toFixed(1) + ' bots=' + s.rel.map((x) => x.toFixed(1)).join('/') + ' ' + s.state : 'never';

// --- A: attack at 1.25 FTP after 60 s of riding with the group ---
const A = run('A', (t) => (t < 60 ? 112 : t < 240 ? 200 : 112), 300);
const aSplit = first(A, (s) => s.t > 60 && s.state === 'trail'), aMax = first(A, (s) => s.gap <= -ELASTIC.GAP_MAX + 0.5);
const aReg = first(A, (s) => s.state === 'regroup'), aBack = first(A, (s) => aReg && s.t > aReg.t && s.state === 'together');
console.log('A split', fmt(aSplit), '| max', fmt(aMax), '| regroup', fmt(aReg), '| back', fmt(aBack));
ok(aSplit && aSplit.order.startsWith('you'), 'A: player overtakes, order ' + (aSplit && aSplit.order));
ok(aMax && Math.min(...A.map((s) => s.gap)) >= -ELASTIC.GAP_MAX - 0.01, 'A: gap reaches and never exceeds 50 m behind');
ok(aMax && aReg && Math.abs(aReg.t - aMax.t - ELASTIC.GAP_HOLD) < 1, 'A: held ~30 s at 50 m (' + (aReg && aMax ? (aReg.t - aMax.t).toFixed(1) : '?') + ' s)');
const aMid = aMax && A.find((s) => s.t > aMax.t + 5); ok(aMid && aMid.red === 0 && Math.max(...aMid.rel) < -40, 'A: no draft and bots ~50 m back while held');
const aEnd = A.find((s) => aBack && s.t > aBack.t + 8);
ok(aBack && aEnd && aEnd.rel.every((x) => x < 0 && x > -8), 'A: group bridged into the player\'s slipstream ' + fmt(aEnd));

// --- B: player fades to 0.45 FTP; group rides away, then waits ---
const B = run('B', (t) => (t < 60 ? 112 : t < 200 ? 72 : 112), 300);
const bSplit = first(B, (s) => s.t > 60 && s.state === 'ahead'), bMax = first(B, (s) => s.gap >= ELASTIC.GAP_MAX - 0.5);
const bReg = first(B, (s) => s.state === 'regroup'), bBack = first(B, (s) => bReg && s.t > bReg.t && s.state === 'together');
console.log('B split', fmt(bSplit), '| max', fmt(bMax), '| regroup', fmt(bReg), '| back', fmt(bBack));
ok(bSplit && bSplit.order.endsWith('you'), 'B: player dropped to the back');
ok(bMax && Math.max(...B.map((s) => s.gap)) <= ELASTIC.GAP_MAX + 0.01, 'B: group ~50 m ahead, never more');
ok(bMax && bReg && Math.abs(bReg.t - bMax.t - ELASTIC.GAP_HOLD) < 1, 'B: held ~30 s (' + (bReg && bMax ? (bReg.t - bMax.t).toFixed(1) : '?') + ' s)');
const bMid = bMax && B.find((s) => s.t > bMax.t + 5); ok(bMid && bMid.red === 0, 'B: no draft for the player 50 m back');
const bEnd = B.find((s) => bBack && s.t > bBack.t + 8);
ok(bBack && bBack.t < 200 && bEnd && bEnd.rel.every((x) => x > 0 && x < 8) && bEnd.red > 0.1, 'B: group waited while player still pedals lightly, player back on the wheel ' + fmt(bEnd));

// --- C: normal pace (~endurance power) for 6 min: together, relays, drafting ---
const C = run('C', () => 112, 360);
const states = new Set(C.map((s) => s.state)), orders = new Set(C.map((s) => s.order));
const drafted = C.filter((s) => s.t > 30 && s.red > 0.1).length / C.filter((s) => s.t > 30).length;
console.log('C states', [...states].join(','), 'orders', orders.size, 'player drafted', (drafted * 100).toFixed(0) + '%', 'max |gap|', Math.max(...C.map((s) => Math.abs(s.gap))).toFixed(2));
ok(states.size === 1 && states.has('together'), 'C: group stays together at normal pace');
ok(orders.size >= 2, 'C: relays still rotate the line (' + orders.size + ' orders)');
ok(drafted > 0.1, 'C: player drafts most of the time');
// --- D: short attack then easing up early (gap < 50 m): group comes back without waiting 30 s ---
const D = run('D', (t) => (t < 60 ? 112 : t < 95 ? 200 : 112), 200);
const dMin = Math.min(...D.map((s) => s.gap)), dBack = D.find((s) => s.t > 95 && s.state === 'together');
console.log('D min gap', dMin.toFixed(1), 'together again at', dBack && dBack.t);
ok(dMin > -50 && dMin < -8 && dBack && dBack.t < 160, 'D: early ease-up regroups without the 30 s hold');
// no clipping: riders never overlap on the same line
const clip = [A, B].flat().filter((s) => (s.state !== 'together' || s.cool > 0) && s.rel.some((x, k) => Math.abs(x) < 1.2 && Math.abs(s.lat[k]) < 0.35)).length;
ok(clip === 0, 'split/bridge/wait: no bot overlaps the player on his line (' + clip + ' samples)');
process.exit(fails ? 1 : 0);
