// One room per pairing code. Port of server/index.js (local Node relay, port 8787):
//  - companion: {type:'hello', role:'companion'}, then {type:'companion', watts, cadence, hr?, sensor?} and {type:'shift', delta}
//  - viewer (game in the browser): {type:'route', gradePct, altM}, {type:'sim', gradePct}, {type:'erg', targetWatts}
// Companion frames become 'telemetry' for viewers (same mapping and physics as the local server);
// sim/erg go to companions, shift to viewers. Uses the WebSocket Hibernation API, so an idle room costs nothing.
import { DurableObject } from 'cloudflare:workers';
import { telemetryFromCompanion } from '../../hr-telemetry.js';
import { steadySpeed } from '../../physics.js';

const ROOM_TTL_MS = 180 * 24 * 3600 * 1000; // unused codes are forgotten after ~6 months
const MAX_SOCKETS = 8;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.grade = null; this.alt = 0; // restored lazily from the viewers' attachments after hibernation
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/init') { // called once by POST /pair with a fresh code
      if (await this.ctx.storage.get('created')) return new Response('taken', { status: 409 });
      await this.ctx.storage.put('created', Date.now());
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
      return new Response('ok');
    }
    const known = !!(await this.ctx.storage.get('created'));
    if (request.headers.get('Upgrade') !== 'websocket') {
      return Response.json({ ok: known }, { status: known ? 200 : 404 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    if (!known) { // be polite: tell the client why, then close (a plain 404 would show up as a bare 1006 in browsers)
      server.accept();
      server.send(JSON.stringify({ type: 'error', error: 'unknown-code', message: 'Unknown pairing code' }));
      server.close(4404, 'Unknown pairing code');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) {
      server.accept();
      server.send(JSON.stringify({ type: 'error', error: 'room-full', message: 'Too many connections for this code' }));
      server.close(4429, 'Room full');
      return new Response(null, { status: 101, webSocket: client });
    }
    const role = url.searchParams.get('role') === 'companion' ? 'companion' : 'viewer';
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role });
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS); // keep the code alive while it is used
    if (role === 'viewer') {
      server.send(JSON.stringify({ type: 'status', companions: this.sockets('companion').length }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets(role) {
    return this.ctx.getWebSockets().filter((ws) => (ws.deserializeAttachment() || {}).role === role);
  }
  send(role, msg) {
    const data = JSON.stringify(msg);
    for (const ws of this.sockets(role)) { try { ws.send(data); } catch { /* closing */ } }
  }
  status(leaving = null) { // a closing socket is still listed by getWebSockets() inside webSocketClose
    const n = this.sockets('companion').filter((ws) => ws !== leaving).length;
    const data = JSON.stringify({ type: 'status', companions: n });
    for (const ws of this.sockets('viewer')) if (ws !== leaving) { try { ws.send(data); } catch { /* closing */ } }
  }

  currentGrade() {
    if (this.grade === null) { // woke up from hibernation: last route sent by a viewer
      for (const ws of this.sockets('viewer')) {
        const a = ws.deserializeAttachment() || {};
        if (Number.isFinite(a.gradePct)) { this.grade = a.gradePct; this.alt = a.altM || 0; }
      }
    }
    return this.grade ?? 0;
  }

  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 4096) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    if (m.type === 'hello' && m.role === 'companion') {
      ws.serializeAttachment({ ...att, role: 'companion' });
      ws.send(JSON.stringify({ type: 'welcome', gradePct: this.currentGrade() }));
      this.status();
      return;
    }
    if (m.type === 'ping') { ws.send(JSON.stringify({ type: 'pong', t: m.t })); return; }
    if (att.role === 'companion') {
      if (m.type === 'companion') {
        const watts = Number(m.watts) || 0, grade = this.currentGrade();
        const speedKmh = steadySpeed(watts, grade, this.alt) * 3.6;
        this.send('viewer', telemetryFromCompanion(m, { gradePct: grade, speedKmh, ts: Date.now() }));
      } else if (m.type === 'shift') {
        this.send('viewer', { type: 'shift', delta: Math.sign(Number(m.delta) || 0) });
      }
      return;
    }
    // viewer
    if (m.type === 'route') {
      this.grade = Number(m.gradePct) || 0; this.alt = Number(m.altM) || 0;
      ws.serializeAttachment({ ...att, gradePct: this.grade, altM: this.alt });
    } else if (m.type === 'sim') {
      this.send('companion', { type: 'sim', gradePct: Number(m.gradePct) || 0 });
    } else if (m.type === 'erg') {
      this.send('companion', { type: 'erg', targetWatts: Number(m.targetWatts) || 0 });
    }
  }

  webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch { /* already closed */ }
    this.status(ws);
  }
  webSocketError(ws) { this.status(ws); }

  async alarm() { // nobody used this code for ROOM_TTL_MS: forget it
    if (this.ctx.getWebSockets().length) { await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS); return; }
    await this.ctx.storage.deleteAll();
  }
}
