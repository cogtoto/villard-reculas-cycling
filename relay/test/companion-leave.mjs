const RELAY = 'http://localhost:8788';
const { code } = await (await fetch(RELAY + '/pair', { method: 'POST' })).json();
const base = RELAY.replace(/^http/, 'ws') + '/room/' + code;
const open = (role) => new Promise((r) => { const w = new WebSocket(base + '?role=' + role); w.onopen = () => r(w); });
const viewer = await open('viewer'); const got = []; viewer.onmessage = (e) => got.push(JSON.parse(e.data));
const comp = await open('companion'); comp.send(JSON.stringify({ type: 'hello', role: 'companion' }));
await new Promise((r) => setTimeout(r, 300)); comp.close(); await new Promise((r) => setTimeout(r, 500));
console.log('status messages seen by the game:', JSON.stringify(got.filter((m) => m.type === 'status')));
viewer.close();
