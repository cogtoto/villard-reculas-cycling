// velo-virtuel relay (Cloudflare Worker).
//   POST /pair              -> { code }   creates a new room (pairing code)
//   GET  /room/<code>       -> { ok }     200 if the code exists, 404 otherwise
//   WS   /room/<code>?role=viewer|companion
import { Room } from './room.js';
import { newCode, normalizeCode, isValidCode, formatCode } from './pairing.js';
export { Room };

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (obj, status = 200) => Response.json(obj, { status, headers: CORS });

function refuse(message, closeCode) { // polite refusal over a WebSocket
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  server.send(JSON.stringify({ type: 'error', error: 'bad-code', message }));
  server.close(closeCode, message);
  return new Response(null, { status: 101, webSocket: client });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('velo-virtuel relay\n', { headers: { 'Content-Type': 'text/plain', ...CORS } });
    }
    if (url.pathname === '/pair' && request.method === 'POST') {
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        const r = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room/init', { method: 'POST' });
        if (r.ok) return json({ code, display: formatCode(code) });
      }
      return json({ error: 'Could not create a pairing code, try again' }, 503);
    }
    const m = url.pathname.match(/^\/room\/([^/]*)\/?$/);
    if (m) {
      const code = normalizeCode(decodeURIComponent(m[1]));
      const ws = request.headers.get('Upgrade') === 'websocket';
      if (!isValidCode(code)) {
        return ws ? refuse('Invalid pairing code', 4400) : json({ ok: false, error: 'Invalid pairing code' }, 400);
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const r = await stub.fetch(new Request('https://room/room' + url.search, request));
      if (ws) return r;
      return json(await r.json(), r.status);
    }
    return json({ error: 'Not found' }, 404);
  },
};
