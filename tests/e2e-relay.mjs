// End-to-end test of the cloud relay (v0.5.57): wrangler dev relay + built game + simulated companion.
// Usage: RELAY=http://localhost:8788 ROOT=dist OUT=<dir> MODE=free|sweet-spot ROUTE=croisic node tests/e2e-relay.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';

const RELAY = process.env.RELAY || 'http://localhost:8788';
const ROOT = resolve(process.env.ROOT || 'dist');
const OUT = process.env.OUT || '/tmp/e2e-relay';
const MODE = process.env.MODE || 'free', ROUTE = process.env.ROUTE || 'croisic', TAG = process.env.TAG || MODE;
mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gpx': 'application/gpx+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
});
const PORT = 4900 + Math.floor(Math.random() * 90);
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const result = { mode: MODE, route: ROUTE, checks: {} };

// --- simulated companion (same frames as companion/src/main.js) ---
function companion(code, { watts = 237, cadence = 91, hr = 128 } = {}) {
  const rx = [];
  const ws = new WebSocket(RELAY.replace(/^http/, 'ws') + '/room/' + code + '?role=companion');
  let timer = null, closeInfo = null;
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'hello', role: 'companion', device: 'e2e-sim' }));
    timer = setInterval(() => ws.send(JSON.stringify({ type: 'companion', watts, cadence, hr, sensor: 'sim', ts: Date.now() })), 250);
  };
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); m.at = Date.now(); rx.push(m); };
  ws.onclose = (ev) => { clearInterval(timer); closeInfo = { code: ev.code, reason: ev.reason }; };
  return { rx, ws, closed: () => closeInfo, shift: (d) => ws.send(JSON.stringify({ type: 'shift', delta: d })), stop: () => { clearInterval(timer); ws.close(); } };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 0) unknown / malformed codes are refused politely
{
  const bad = companion('ZZZZ-ZZZZ'); await sleep(1500);
  result.checks.unknownCode = { messages: bad.rx.map(({ at, ...m }) => m), close: bad.closed() };
  const bad2 = companion('nope'); await sleep(1500);
  result.checks.malformedCode = { messages: bad2.rx.map(({ at, ...m }) => m), close: bad2.closed() };
  log('unknown code ->', JSON.stringify(result.checks.unknownCode), '| malformed ->', JSON.stringify(result.checks.malformedCode));
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(300000);
page.on('pageerror', (e) => log('PAGEERROR', e.message));
page.on('console', (m) => { const t = m.text(); if (/error/i.test(t) && !/favicon|GPU|WebGL/i.test(t)) log('CONSOLE', t.slice(0, 200)); });
if (process.env.LIVE_URL) await page.addInitScript(() => { window.__LIVE = true; });
await page.addInitScript(() => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); if (!window.__LIVE) localStorage.setItem('vv.link', 'relay'); localStorage.setItem('vv.debug', '1'); } catch {} });
await page.goto(process.env.LIVE_URL || ('http://127.0.0.1:' + PORT + '/'), { waitUntil: 'networkidle' });

// 1) the game asked the relay for a pairing code
await page.waitForFunction(() => /^[2-9A-HJKMNP-Z]{8}$/.test(localStorage.getItem('vv.pairCode') || ''), null, { timeout: 20000 });
const code = await page.evaluate(() => localStorage.getItem('vv.pairCode'));
result.code = code; log('pairing code from the game:', code);

await page.waitForSelector('#ftp-ok'); await page.fill('#ftp-input', '160');
const q = await page.$('#graphics-quality'); if (q) await q.selectOption('low');
await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
await page.click('input[name="mode"][value="' + MODE + '"]'); await page.click('#mode-ok');
await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="' + ROUTE + '"]');
await page.click('#ride-go');
const t0 = Date.now();

// 2) intro flyover title (Pornichet): wait until the overlay shows, screenshot
if (ROUTE === 'croisic') {
  await page.waitForFunction(() => window.veloIntro && document.querySelector('#home-intro .hi-title'), null, { timeout: 600000 });
  // headless software GL renders slowly: jump the intro clock to the title section (t = 4 s), wait for the fade-in
  await page.evaluate(() => { window.veloIntro.t = 4; });
  await page.waitForFunction(() => { const t = document.querySelector('#home-intro .hi-title'); return t && t.style.opacity === '1'; }, null, { timeout: 120000 });
  await page.evaluate(() => { window.veloIntro.paused = true; });
  await sleep(1500);
  result.introTitle = await page.evaluate(() => ({ title: document.querySelector('#home-intro .hi-title').textContent, sub: document.querySelector('#home-intro .hi-sub').textContent }));
  log('intro title:', JSON.stringify(result.introTitle), 'after', Date.now() - t0, 'ms');
  await page.screenshot({ path: OUT + '/03-pornichet-intro-title.png' });
}
await page.waitForFunction(() => window.veloSample && window.veloSample(0), null, { timeout: 900000 });
await page.evaluate(() => { if (window.veloIntro && !window.veloIntro.done) window.veloIntro.skip(); }); // skip the rest of the flyover
await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 60000 });
log('ride started after', Date.now() - t0, 'ms');

// 3) before the phone: link line + local mock
await sleep(4000);
result.beforePhone = await page.evaluate(() => ({ link: document.getElementById('link-status').textContent, source: document.getElementById('source').textContent, watts: document.getElementById('watts').textContent }));
log('before phone:', JSON.stringify(result.beforePhone));

// 4) start the simulated companion with the game's code
const sim = companion(code);
await page.waitForFunction(() => /companion/.test(document.getElementById('source').textContent) && document.getElementById('watts').textContent === '237', null, { timeout: 20000 });
await sleep(3000);
result.withPhone = await page.evaluate(() => ({ link: document.getElementById('link-status').textContent, source: document.getElementById('source').textContent, watts: document.getElementById('watts').textContent, cadence: document.getElementById('cadence').textContent, hr: (document.getElementById('hr-bpm') || {}).textContent, speed: (document.getElementById('speed') || {}).textContent }));
log('with phone:', JSON.stringify(result.withPhone));
await page.screenshot({ path: OUT + '/02-hud-live-watts-' + TAG + '.png' });

// 5) gear shift from the phone -> sim grade offset (+0.8 % per gear)
const simBefore = sim.rx.filter((m) => m.type === 'sim').slice(-1)[0];
sim.shift(1); await sleep(2500);
const simAfter = sim.rx.filter((m) => m.type === 'sim').slice(-1)[0];
result.shift = { before: simBefore && simBefore.gradePct, after: simAfter && simAfter.gradePct };
log('shift +1: sim grade', JSON.stringify(result.shift));

// 6) pairing panel
await page.click('#pair-btn'); await sleep(400);
await page.screenshot({ path: OUT + '/01-pairing-panel-' + TAG + '.png' });
result.panelText = await page.evaluate(() => document.getElementById('pair-panel').innerText.replace(/\s+/g, ' '));
await page.click('#pair-close');

await sleep(2000);
const types = {}; for (const m of sim.rx) types[m.type] = (types[m.type] || 0) + 1;
result.companionReceived = { types, first: sim.rx.slice(0, 3).map(({ at, ...m }) => m), lastSim: sim.rx.filter((m) => m.type === 'sim').slice(-1).map(({ at, ...m }) => m), lastErg: sim.rx.filter((m) => m.type === 'erg').slice(-1).map(({ at, ...m }) => m) };
log('companion received:', JSON.stringify(result.companionReceived));

// 7) phone leaves -> game falls back to the local mock
sim.stop(); await sleep(5000);
result.afterPhone = await page.evaluate(() => ({ link: document.getElementById('link-status').textContent, source: document.getElementById('source').textContent }));
log('after phone left:', JSON.stringify(result.afterPhone));
writeFileSync(OUT + '/e2e-' + TAG + '.json', JSON.stringify(result, null, 2));
await browser.close(); server.close();
log('DONE');
