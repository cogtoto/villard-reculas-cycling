import { chromium } from 'playwright';
import { readFileSync, existsSync, statSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';
const ROOT = resolve('dist');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gpx': 'application/gpx+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html'; const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); });
await new Promise((r) => server.listen(4878, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const out = {};
async function ride(name, vp, mobile) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage(); page.setDefaultTimeout(60000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.bots', '2'); } catch {} });
  await page.goto('http://127.0.0.1:4878/', { waitUntil: 'load' });
  await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
  await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
  await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="croisic"]'); await page.click('#ride-go');
  await page.waitForFunction(() => window._routeReady, null, { timeout: 600000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { if (window.veloIntro && !window.veloIntro.done) window.veloIntro.skip(); });
  await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 120000 });
  await page.evaluate(() => { window._skipRender = true; for (let i = 0; i < 100; i++) window.veloStep(0.1); });
  const dist = () => page.evaluate(() => +window.veloGetDistance().toFixed(1));
  const open = () => page.evaluate(() => document.body.classList.contains('map-open'));
  const rect = () => page.evaluate(() => { const c = document.querySelector('canvas.minimap'); const r = c.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, bl: c.clientLeft, cw: c.clientWidth }; });
  const o = { isPhone: await page.evaluate(() => document.body.classList.contains('is-phone')) };
  // tap at a relative position inside the map content box
  const at = async (fx, fy) => { const r = await rect(); const x = r.l + r.bl + (r.cw) * fx, y = r.t + r.bl + (r.cw) * fy;
    if (mobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await page.waitForTimeout(300); };
  const reset = async () => { await page.evaluate(() => window.veloTeleportKm(0.3)); await page.waitForTimeout(100); };
  o.results = [];
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.7], [0.7, 0.3]]) {
    await reset(); const before = await dist();
    if (mobile) { await page.tap('#map-toggle'); await page.waitForTimeout(300); o.mapRect = await rect(); }
    await at(fx, fy);
    o.results.push({ tap: [fx, fy], before, after: await dist(), mapOpenAfter: await open() });
  }
  if (mobile) {
    // icon, x and backdrop still close without teleporting
    await reset(); const d0 = await dist();
    await page.tap('#map-toggle'); await page.waitForTimeout(200); const openedByIcon = await open();
    await page.tap('#map-toggle'); await page.waitForTimeout(200); const closedByIcon = !(await open());
    await page.tap('#map-toggle'); await page.waitForTimeout(200);
    await page.tap('#map-close'); await page.waitForTimeout(200); const closedByX = !(await open());
    await page.tap('#map-toggle'); await page.waitForTimeout(200);
    await page.touchscreen.tap(12, vp.height - 120); await page.waitForTimeout(200); const closedByBackdrop = !(await open());
    o.closing = { openedByIcon, closedByIcon, closedByX, closedByBackdrop, distUnchanged: (await dist()) === d0, d0, d1: await dist() };
  }
  o.errors = errors; out[name] = o; await ctx.close();
}
await ride('phonePortrait', { width: 390, height: 844 }, true);
await ride('desktop', { width: 1366, height: 768 }, false);
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
