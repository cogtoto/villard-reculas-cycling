// Headless check of the group ride (v0.5.58): bots, drafting, relays, draw calls, screenshots.
// Usage: ROOT=dist OUT=<dir> ROUTE=villard|normandy|croisic BOTS=0|1|2 WATTS=115 SECS=60 SHOTS=1 node tests/e2e-peloton.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';

const ROOT = resolve(process.env.ROOT || 'dist'), OUT = process.env.OUT || '/tmp/e2e-peloton';
const ROUTE = process.env.ROUTE || 'villard', BOTS = process.env.BOTS ?? '2', PACE = process.env.PACE || 'endurance';
const WATTS = Number(process.env.WATTS || 115), SECS = Number(process.env.SECS || 60), SHOTS = process.env.SHOTS === '1', TAG = process.env.TAG || (ROUTE + '-b' + BOTS);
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
const errors = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(600000);
page.on('pageerror', (e) => { errors.push(e.message); log('PAGEERROR', e.message); });
await page.addInitScript(({ bots, pace }) => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.debug', '1'); localStorage.setItem('vv.bots', bots); localStorage.setItem('vv.botPace', pace); } catch {} }, { bots: BOTS, pace: PACE });
await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
await page.waitForSelector('#ftp-ok');
const settings = await page.evaluate(() => ({ count: document.getElementById('bots-count').value, pace: document.getElementById('bots-pace').value }));
if (SHOTS) { const el = await page.$('#ftp-step'); await (el || page).screenshot({ path: OUT + '/03-settings-menu.png' }); }
await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="' + ROUTE + '"]'); await page.click('#ride-go');
await page.waitForFunction(() => window._routeReady, null, { timeout: 600000 });
await page.waitForTimeout(1500);
await page.evaluate(() => { if (window.veloIntro && !window.veloIntro.done) window.veloIntro.skip(); });
await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 120000 });
await page.evaluate((w) => { window._lockPower = { watts: w, cadence: 88, source: 'test' }; }, WATTS);

// simulate SECS seconds of riding with fixed steps; sample the group every 5 s
const samples = await page.evaluate(async (secs) => {
  const out = []; const dt = 1 / 5; const n = Math.round(secs / dt);
  for (let i = 1; i <= n; i++) {
    window.veloStep(dt);
    if (i % 25 === 0) {
      const p = window.veloPeloton;
      out.push({ t: +(i * dt).toFixed(0), d: +window.veloGetDistance().toFixed(1), kmh: document.getElementById('speed').textContent, draft: document.getElementById('draft-ind').style.display === 'none' ? '' : document.getElementById('draft-ind').textContent,
        order: p ? p.order.join('>') : '', bots: p ? p.bots.map((b) => ({ n: b.name, gap: +(b.u - window.veloGetDistance()).toFixed(1), lat: +b.lat.toFixed(2), w: Math.round(b.w), kmh: +(b.v * 3.6).toFixed(1), red: +b.red.toFixed(2) })) : [],
        player: p ? { red: +p.player.red.toFixed(2), saving: +p.player.saving.toFixed(2), gradeEq: +p.player.gradeEq.toFixed(2) } : null });
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return out;
}, SECS);
for (const s of samples) log(JSON.stringify(s));

// draw calls + CPU frame cost (software GL: compare runs, not absolute numbers)
const perf = await page.evaluate(() => {
  const r = window.veloRenderer; const calls = []; const ms = [];
  for (let i = 0; i < 12; i++) { const t = performance.now(); window.veloStep(1 / 30); ms.push(performance.now() - t); calls.push(r.info.render.calls); }
  ms.sort((a, b) => a - b);
  return { drawCalls: Math.round(calls.reduce((a, b) => a + b, 0) / calls.length), triangles: r.info.render.triangles, medianFrameMs: +ms[6].toFixed(1), geometries: r.info.memory.geometries, textures: r.info.memory.textures };
});
log('perf', JSON.stringify(perf));
if (SHOTS) {
  await page.screenshot({ path: OUT + '/' + TAG + '-group.png' });
}
writeFileSync(OUT + '/' + TAG + '.json', JSON.stringify({ route: ROUTE, bots: BOTS, pace: PACE, watts: WATTS, settings, samples, perf, errors }, null, 2));
await browser.close(); server.close();
log('done', errors.length ? 'ERRORS ' + errors.length : 'no page errors');
