import { chromium } from 'playwright';
import { readFileSync, existsSync, statSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';
const ROOT = resolve('dist');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gpx': 'application/gpx+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html'; const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); });
await new Promise((r) => server.listen(4877, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const out = {};
async function run(name, vp, mobile, ride) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage(); page.setDefaultTimeout(400000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.bots', '2'); } catch {} });
  await page.goto('http://127.0.0.1:4877/', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const o = { intro: await page.evaluate(() => ({ isPhone: document.body.classList.contains('is-phone'), toggleExists: !!document.getElementById('map-toggle') })) };
  if (ride) {
    await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
    await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
    await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="croisic"]'); await page.click('#ride-go');
    await page.waitForFunction(() => window._routeReady, null, { timeout: 400000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { if (window.veloIntro && !window.veloIntro.done) window.veloIntro.skip(); });
    await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 120000 });
    await page.evaluate(() => { window._skipRender = true; for (let i = 0; i < 300; i++) window.veloStep(0.1); });
    const st = () => page.evaluate(() => { const mm = document.querySelector('canvas.minimap'); const vis = (el) => el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
      const hud = document.getElementById('hud'); const r = hud.getBoundingClientRect();
      return { isPhone: document.body.classList.contains('is-phone'), mapOpen: document.body.classList.contains('map-open'), toggleShown: !!vis(document.getElementById('map-toggle')), minimapShown: !!vis(mm), minimapRect: mm ? [mm.getBoundingClientRect().width, mm.getBoundingClientRect().height].map(Math.round) : null, hudRect: [r.width, r.height].map(Math.round), hudText: hud.innerText.replace(/\n/g, ' | ') }; });
    o.ride = await st();
    if (mobile) {
      await page.tap('#map-toggle'); await page.waitForTimeout(300); o.afterTapIcon = await st();
      await page.tap('#map-close'); await page.waitForTimeout(300); o.afterClose = await st();
      await page.tap('#map-toggle'); await page.waitForTimeout(300);
      await page.touchscreen.tap(vp.width / 2, vp.height / 2); await page.waitForTimeout(300); o.afterTapMap = await st();
      await page.setViewportSize({ width: vp.height, height: vp.width }); await page.waitForTimeout(400); o.rotated = (await st()).isPhone;
    }
  }
  o.errors = errors; out[name] = o; await ctx.close();
}
await run('phonePortrait', { width: 390, height: 844 }, true, true);
await run('desktop', { width: 1366, height: 768 }, false, true);
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
