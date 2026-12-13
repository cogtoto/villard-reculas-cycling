// Headless check of the group ride (v0.5.58): bots, drafting, relays, draw calls, screenshots.
// Usage: ROOT=dist OUT=<dir> ROUTE=villard|normandy|croisic BOTS=0|1|2 PACE=endurance WATTS=115 SECS=150 PREFIX=01 SHOTS=1 node tests/e2e-peloton.mjs
// The simulation runs without drawing (window._skipRender); frames are only drawn for the perf probe and the screenshots.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';

const ROOT = resolve(process.env.ROOT || 'dist'), OUT = process.env.OUT || '/tmp/e2e-peloton';
const ROUTE = process.env.ROUTE || 'villard', BOTS = process.env.BOTS ?? '2', PACE = process.env.PACE || 'endurance';
const WATTS = Number(process.env.WATTS || 115), SECS = Number(process.env.SECS || 150), SHOTS = process.env.SHOTS === '1';
const TAG = process.env.TAG || (ROUTE + '-b' + BOTS), PREFIX = process.env.PREFIX || '';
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(600000);
page.on('pageerror', (e) => { errors.push(e.message); log('PAGEERROR', e.message); });
await page.addInitScript(({ bots, pace }) => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.debug', '1'); localStorage.setItem('vv.rideCameras', 'off'); localStorage.setItem('vv.bots', bots); localStorage.setItem('vv.botPace', pace); } catch {} }, { bots: BOTS, pace: PACE });
await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
await page.waitForSelector('#ftp-ok');
const settings = await page.evaluate(() => ({ count: document.getElementById('bots-count').value, pace: document.getElementById('bots-pace').value }));
if (SHOTS && PREFIX === '01') { const el = await page.$('#ftp-step'); await (el || page).screenshot({ path: OUT + '/03-settings-menu.png' }); }
await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="' + ROUTE + '"]'); await page.click('#ride-go');
await page.waitForFunction(() => window._routeReady, null, { timeout: 600000 });
await page.evaluate(() => { window._skipRender = true; });
await page.waitForTimeout(1000);
await page.evaluate(() => { if (window.veloIntro && !window.veloIntro.done) window.veloIntro.skip(); });
await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 120000 });
log('route ready, intro done');
await page.evaluate((w) => { window._lockPower = { watts: w, cadence: 88, source: 'test' }; }, WATTS);

// draw calls at the start line (same camera spot whatever the number of bots: compare 0 vs 2 here)
const perfStart = await page.evaluate(() => {
  for (let i = 0; i < 30; i++) window.veloStep(0.1); // 3 s of riding, no drawing
  window._skipRender = false; const r = window.veloRenderer;
  window.veloStep(0.1); window.veloStep(0.1);
  const o = { drawCalls: r.info.render.calls, triangles: r.info.render.triangles, geometries: r.info.memory.geometries };
  window._skipRender = true; return o;
});
log('perfStart', JSON.stringify(perfStart));
// simulate SECS seconds of riding (no drawing); sample the group every 5 s, log line-order changes
const { samples, orderChanges } = await page.evaluate(async ({ secs }) => {
  const out = [], changes = []; const dt = 0.1; const n = Math.round(secs / dt); let lastOrder = '';
  for (let i = 1; i <= n; i++) {
    window.veloStep(dt);
    const p = window.veloPeloton, t = +(i * dt).toFixed(1);
    if (p) { const o = p.order.join('>'); if (o !== lastOrder) { changes.push({ t, order: o }); lastOrder = o; } }
    if (i % 50 === 0) {
      const d = window.veloGetDistance(), sm = window.veloSample(d);
      out.push({ t, order: p ? p.order.join('>') : '', d: +d.toFixed(0), grade: +sm.gradePct.toFixed(1), kmh: document.getElementById('speed').textContent,
        badge: document.getElementById('draft-ind').style.display === 'none' ? '' : document.getElementById('draft-ind').textContent,
        bots: p ? p.bots.map((b) => ({ n: b.name, gap: +(b.u - d).toFixed(1), lat: +b.lat.toFixed(2), w: Math.round(b.w), kmh: +(b.v * 3.6).toFixed(1), red: +b.red.toFixed(2) })) : [],
        player: p ? { red: +p.player.red.toFixed(2), saving: +p.player.saving.toFixed(3), gradeEq: +p.player.gradeEq.toFixed(2) } : null });
    }
    if (i % 100 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return { samples: out, orderChanges: changes };
}, { secs: SECS });
for (const s of samples.filter((_, i) => i % 3 === 0)) log(JSON.stringify(s));
log('order changes', JSON.stringify(orderChanges));

// keep riding (no drawing) until the draft badge shows, so the screenshots catch the group sitting in
await page.evaluate(() => { for (let i = 0; i < 3000 && document.getElementById('draft-ind').style.display === 'none'; i++) window.veloStep(0.1); });
// draw calls with real frames (software GL: compare calls, not absolute times)
const perf = await page.evaluate(() => {
  window._skipRender = false;
  const r = window.veloRenderer; const calls = [], ms = [];
  for (let i = 0; i < 3; i++) { const t = performance.now(); window.veloStep(1 / 30); ms.push(performance.now() - t); calls.push(r.info.render.calls); }
  window._skipRender = true; // later animation frames only advance the sim, so the screenshots below do not wait on drawing
  return { drawCalls: calls[2], triangles: r.info.render.triangles, geometries: r.info.memory.geometries, textures: r.info.memory.textures, frameMs: ms.map((x) => Math.round(x)) };
});
log('perf', JSON.stringify(perf));
if (SHOTS) {
  await page.screenshot({ path: OUT + '/' + (PREFIX ? PREFIX + '-' : '') + TAG + '-group.png', timeout: 120000 });
  const hud = await page.$('#hud'); if (hud) await hud.screenshot({ path: OUT + '/' + (PREFIX ? PREFIX + '-' : '') + TAG + '-hud.png' });
}
writeFileSync(OUT + '/' + TAG + '.json', JSON.stringify({ perfStart, route: ROUTE, bots: BOTS, pace: PACE, watts: WATTS, settings, samples, orderChanges, perf, errors }, null, 2));
await browser.close(); server.close();
log('done', errors.length ? 'ERRORS ' + errors.length : 'no page errors');
