// Dev tool: headless screenshots of the Croisic / Pornichet route at given km (SwiftShader, 'low' preset = HP Pavilion).
// Usage: VIEWS='[{"n":"a","km":3}]' OUT=dir node tools/seaside/shoot.mjs   (or VIEWS=@file.json)
// view: { n, km, side?:+1/-1 (look to the side), back?, up?, ahead?, sea? (yaw toward the sea), t? (sea time), hud?:true, bots?, arrive?:true, intro?:t }
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';
const ROOT = resolve(process.env.ROOT || 'dist'), OUT = process.env.OUT || '/tmp/seaside-shots';
const VW = +(process.env.VW || 1280), VH = +(process.env.VH || 720), BOTS = process.env.BOTS ?? '0';
let VIEWS = process.env.VIEWS || '[{"n":"km3","km":3}]'; if (VIEWS.startsWith('@')) VIEWS = readFileSync(VIEWS.slice(1), 'utf8'); VIEWS = JSON.parse(VIEWS);
mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.bin': 'application/octet-stream', '.gpx': 'application/gpx+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html'; const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); });
const PORT = 5100 + Math.floor(Math.random() * 400);
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
page.setDefaultTimeout(300000);
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); log('PAGEERROR', e.message); });
page.on('console', (m) => { const t = m.text(); if (/Seaside|Flags|Dunes|Tide|Town:|seafront|PHASE (load-total|town-total|seaside)|Shader|THREE\.WebGL/i.test(t)) log('LOG', t.slice(0, 300)); });
await page.addInitScript((bots) => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.route', 'croisic'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.debug', '1'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.rideCameras', 'off'); localStorage.setItem('vv.bots', bots); localStorage.setItem('vv.botPace', 'endurance'); } catch {} }, BOTS);
await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
await page.waitForSelector('#ftp-ok'); await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="croisic"]');
const t0 = Date.now(); await page.click('#ride-go');
await page.waitForFunction(() => window._routeReady && window.veloIntro, null, { timeout: 600000 });
log('route ready', ((Date.now() - t0) / 1000).toFixed(0) + ' s');
await page.evaluate(() => { window._skipRender = true; });
const introViews = VIEWS.filter((v) => v.intro != null);
const hide = async (on) => page.evaluate((on) => { const keep = window.veloRenderer.domElement; for (const el of document.body.children) if (el !== keep && el.tagName !== 'SCRIPT') { if (on) { el.dataset.vis = el.style.visibility; el.style.visibility = 'hidden'; } else if (el.dataset.vis != null) { el.style.visibility = el.dataset.vis; delete el.dataset.vis; } } }, on);
const draw = async (n = 2) => page.evaluate((n) => { window._skipRender = false; for (let i = 0; i < n; i++) window.veloStep(1 / 30); const r = window.veloRenderer.info.render; const o = { calls: r.calls, tris: r.triangles }; window._skipRender = true; return o; }, n);
const shot = async (name) => { const t = Date.now(); await page.screenshot({ path: OUT + '/' + name + '.jpg', type: 'jpeg', quality: 88, timeout: 180000 }); log('shot', name, (Date.now() - t) + ' ms'); };
const results = {};
for (const v of introViews) {
  await page.evaluate((t) => { window.veloIntro.paused = true; window.veloIntro.t = t; }, v.intro);
  await page.evaluate(() => { for (let i = 0; i < 9; i++) window.veloStep(1 / 30); for (const f of window._coastUpdaters || []) f(window.veloCamera); });
  results[v.n] = await draw(2); await shot(v.n);
}
await page.evaluate(() => { if (!window.veloIntro.done) window.veloIntro.skip(); });
await page.waitForFunction(() => !document.querySelector('#home-intro'));
await page.evaluate(() => { window._lockPower = { watts: 150, cadence: 88, source: 'test' }; });
for (const v of VIEWS.filter((v) => v.intro == null)) {
  if (v.probe) { log('PROBE', v.n, JSON.stringify(await page.evaluate(v.probe))); continue; }
  if (v.arrive) {
    await page.evaluate(() => { window.veloClearView(); window.veloArrive(); });
    await page.evaluate((t) => { const a = window.veloArrival; if (a) { a.paused = true; a.t = t; } }, v.at ?? 2.5);
    await page.evaluate(() => { for (let i = 0; i < 6; i++) window.veloStep(1 / 30); for (const f of window._coastUpdaters || []) f(window.veloCamera); });
    results[v.n] = await draw(2); await shot(v.n); continue;
  }
  await page.evaluate((v) => {
    window.veloClearView(); window.veloTeleportKm(v.km);
    for (let i = 0; i < (v.ride ?? 40); i++) window.veloStep(1 / 30); // let the chase camera settle
    if (v.abs) window._cameraOverride = v.abs;
    if (v.lookAt) { const sm = window.veloSample(window.veloGetDistance()), d = sm.dir, [tx, ty, tz] = v.lookAt, b = v.back ?? 6;
      window._cameraOverride = { x: sm.pos.x - d.x * b, y: sm.pos.y + (v.up ?? 4), z: sm.pos.z - d.z * b, lx: tx, ly: ty, lz: tz }; }
    if (v.cam) { const sm = window.veloSample(window.veloGetDistance()); const d = sm.dir, nx = -d.z * (v.cam.side || 0), nz = d.x * (v.cam.side || 0);
      const b = v.cam.back ?? 8, up = v.cam.up ?? 3, a = v.cam.ahead ?? 20, ls = v.cam.lookSide ?? 0;
      window._cameraOverride = { x: sm.pos.x - d.x * b + nx, y: sm.pos.y + up, z: sm.pos.z - d.z * b + nz, lx: sm.pos.x + d.x * a - d.z * ls, ly: sm.pos.y + (v.cam.lookUp ?? 1), lz: sm.pos.z + d.z * a + d.x * ls }; }
    if (v.t != null) window._seaTimeFreeze = v.t; else delete window._seaTimeFreeze;
    for (let i = 0; i < 9; i++) window.veloStep(1 / 30);
    for (const f of window._coastUpdaters || []) f(window.veloCamera);
  }, v);
  if (!v.hud) await hide(true);
  results[v.n] = { km: v.km, ...(await draw(2)) };
  await shot(v.n);
  if (!v.hud) await hide(false);
  if (v.frames) { // short frame sequence (waves / flags)
    for (let f = 0; f < v.frames; f++) { await page.evaluate(() => { window._skipRender = false; window.veloStep(1 / 12); window._skipRender = true; }); if (!v.hud) await hide(true); await page.screenshot({ path: OUT + '/' + v.n + '-f' + String(f).padStart(3, '0') + '.jpg', type: 'jpeg', quality: 85, timeout: 180000 }); }
    log('frames', v.n, v.frames);
  }
}
writeFileSync(OUT + '/results.json', JSON.stringify({ results, errors }, null, 1));
log(JSON.stringify(results)); log(errors.length ? 'ERRORS ' + errors.length : 'no page errors');
await browser.close(); server.close();
