import { chromium } from 'playwright';
import { readFileSync, existsSync, statSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';
const ROOT = resolve('dist');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gpx': 'application/gpx+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html'; const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); });
await new Promise((r) => server.listen(4879, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const out = {};
async function run(route, name, vp, mobile) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage(); page.setDefaultTimeout(60000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.bots', '2'); } catch {} });
  await page.goto('http://127.0.0.1:4879/', { waitUntil: 'load' });
  await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
  await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
  await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="' + route + '"]'); await page.click('#ride-go');
  await page.waitForFunction(() => window._routeReady, null, { timeout: 600000 });
  await page.waitForSelector('#home-intro', { timeout: 60000 });
  const t0 = Date.now();
  const st = () => page.evaluate(() => ({ introEl: !!document.querySelector('#home-intro'), done: window.veloIntro ? window.veloIntro.done : null, t: window.veloIntro ? +window.veloIntro.t.toFixed(2) : null, hint: document.querySelector('#home-intro .hi-skip')?.textContent || null }));
  const o = { start: await st(), taps: [] };
  const tap = async () => { if (mobile) await page.touchscreen.tap(vp.width / 2, vp.height / 2); else await page.mouse.click(vp.width / 2, vp.height / 2); };
  for (const wait of [1500, 3000, 3000]) { await page.waitForTimeout(wait); await tap(); await page.waitForTimeout(400); o.taps.push({ wall: +((Date.now() - t0) / 1000).toFixed(1), ...(await st()) }); }
  await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 180000 });
  o.endedWallS = +((Date.now() - t0) / 1000).toFixed(1);
  o.afterEnd = await page.evaluate(() => ({ homeIntroGone: !document.querySelector('#home-intro'), introDone: window.veloIntro.done }));
  // ride starts: lock power, advance the sim, distance grows
  await page.evaluate(() => { window._skipRender = true; window._lockPower = { watts: 120, cadence: 85, source: 'test' }; });
  const d0 = await page.evaluate(() => window.veloGetDistance());
  await page.evaluate(() => { for (let i = 0; i < 200; i++) window.veloStep(0.1); });
  const d1 = await page.evaluate(() => window.veloGetDistance());
  o.ride = { d0: +d0.toFixed(1), d1: +d1.toFixed(1), moving: d1 > d0 + 5, hudVisible: await page.evaluate(() => getComputedStyle(document.getElementById('hud')).visibility !== 'hidden') };
  // minimap after the intro
  if (mobile) {
    await page.tap('#map-toggle'); await page.waitForTimeout(300);
    o.mapOpened = await page.evaluate(() => document.body.classList.contains('map-open'));
    const r = await page.evaluate(() => { const c = document.querySelector('canvas.minimap'); const b = c.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    const before = await page.evaluate(() => window.veloGetDistance());
    await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(300);
    o.mapTap = { before: +before.toFixed(1), after: +(await page.evaluate(() => window.veloGetDistance())).toFixed(1), closed: !(await page.evaluate(() => document.body.classList.contains('map-open'))) };
  } else {
    const r = await page.evaluate(() => { const c = document.querySelector('canvas.minimap'); const b = c.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, vis: getComputedStyle(c).display !== 'none' }; });
    const before = await page.evaluate(() => window.veloGetDistance());
    await page.mouse.click(r.x, r.y); await page.waitForTimeout(300);
    o.mapTap = { visible: r.vis, before: +before.toFixed(1), after: +(await page.evaluate(() => window.veloGetDistance())).toFixed(1) };
  }
  o.errors = errors; out[route + '-' + name] = o; await ctx.close();
}
for (const route of ['normandy', 'croisic']) {
  await run(route, 'desktop', { width: 1366, height: 768 }, false);
  await run(route, 'phone', { width: 390, height: 844 }, true);
}
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
