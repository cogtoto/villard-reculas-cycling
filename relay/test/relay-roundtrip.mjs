// latency + routing check through the relay (Node 24 global WebSocket)
const RELAY = process.env.RELAY || 'http://localhost:8788';
const { code } = await (await fetch(RELAY + '/pair', { method: 'POST' })).json();
const base = RELAY.replace(/^http/, 'ws') + '/room/' + code;
const open = (role) => new Promise((r) => { const w = new WebSocket(base + '?role=' + role); w.onopen = () => r(w); });
const viewer = await open('viewer'), comp = await open('companion');
const vrx = [], crx = [];
viewer.onmessage = (e) => vrx.push({ m: JSON.parse(e.data), at: performance.now() });
comp.onmessage = (e) => crx.push({ m: JSON.parse(e.data), at: performance.now() });
comp.send(JSON.stringify({ type: 'hello', role: 'companion' }));
viewer.send(JSON.stringify({ type: 'route', gradePct: 6, altM: 1200 }));
await new Promise((r) => setTimeout(r, 300));
const lats = [];
for (let i = 0; i < 40; i++) {
  const t = performance.now(); comp.send(JSON.stringify({ type: 'companion', watts: 200 + i, cadence: 85, hr: 130, sensor: 'sim' }));
  while (!vrx.find((x) => x.m.type === 'telemetry' && x.m.watts === 200 + i)) await new Promise((r) => setTimeout(r, 1));
  lats.push(vrx.find((x) => x.m.watts === 200 + i).at - t);
}
viewer.send(JSON.stringify({ type: 'sim', gradePct: 3.2 })); viewer.send(JSON.stringify({ type: 'erg', targetWatts: 150 }));
comp.send(JSON.stringify({ type: 'shift', delta: -3 }));
await new Promise((r) => setTimeout(r, 400));
lats.sort((a, b) => a - b);
const tel = vrx.find((x) => x.m.type === 'telemetry').m;
console.log(JSON.stringify({ code, statusMsgs: vrx.filter((x) => x.m.type === 'status').map((x) => x.m), sampleTelemetry: tel,
  companionGot: crx.map((x) => x.m), viewerShift: vrx.filter((x) => x.m.type === 'shift').map((x) => x.m),
  latencyMs: { median: +lats[20].toFixed(1), p95: +lats[37].toFixed(1), max: +lats[39].toFixed(1) } }, null, 1));
viewer.close(); comp.close();
