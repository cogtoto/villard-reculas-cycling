// Screenshots of the phone layout (v0.5.59). Usage: ROOT=dist OUT=dir ROUTE=croisic node tests/shots-mobile.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join, resolve } from 'path';

const ROOT = resolve(process.env.ROOT || 'dist'), OUT = process.env.OUT || '/tmp/shots-mobile', ROUTE = process.env.ROUTE || 'croisic';
mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gpx': 'application/gpx+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
});
const PORT = 4990 + Math.floor(Math.random() * 9);
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome-stable', args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const report = { errors: [], checks: {} };

async function ride(name, vp, mobile) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => { report.errors.push(name + ': ' + e.message); });
  await page.addInitScript(() => { try { localStorage.setItem('vv.ftp', '160'); localStorage.setItem('vv.commentator', 'off'); localStorage.setItem('vv.graphics', 'low'); localStorage.setItem('vv.debug', '1'); localStorage.setItem('vv.rideCameras', 'off'); localStorage.setItem('vv.bots', '2'); localStorage.setItem('vv.botPace', 'endurance'); } catch {} });
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
  await page.waitForSelector('#ftp-ok');
  await page.click('#ftp-ok'); await page.waitForSelector('#mode-ok');
  await page.click('input[name="mode"][value="free"]'); await page.click('#mode-ok');
  await page.waitForSelector('#ride-go'); await page.click('input[name="route"][value="' + ROUTE + '"]'); await page.click('#ride-go');
  await page.waitForFunction(() => window._routeReady, null, { timeout: 600000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { if (window.veloIntro && !window.veloIntro.done) window.veloIntro.skip(); });
  await page.waitForFunction(() => !document.querySelector('#home-intro'), null, { timeout: 120000 });
  await page.evaluate(() => { window._lockPower = { watts: 118, cadence: 88, source: 'test' }; });
  // mid-ride: ~60 s of riding, then keep going until the drafting badge shows
  await page.evaluate(() => { for (let i = 0; i < 600; i++) window.veloStep(0.1); for (let i = 0; i < 3000 && document.getElementById('draft-ind').style.display === 'none'; i++) window.veloStep(0.1); for (let i = 0; i < 20; i++) window.veloStep(0.1); });
  // fake a heart-rate reading so the HR line is visible
  if (process.env.HR !== '0') await page.evaluate(() => { const f = document.getElementById('hr-field'); f.style.display = ''; document.getElementById('hr-bpm').textContent = '142'; });
  // draw two real frames, then stop drawing so screenshots don't wait on software GL
  await page.evaluate(() => { window.veloStep(1 / 30); window.veloStep(1 / 30); window._skipRender = true; });
  await page.waitForTimeout(500);
  return { ctx, page };
}
const state = (page) => page.evaluate(() => {
  const vis = (el) => { if (!el) return false; const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const rect = (sel) => { const el = document.querySelector(sel); if (!el || !vis(el)) return null; const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
  const mm = document.querySelector('canvas.minimap');
  return { isPhone: document.body.classList.contains('is-phone'), mapOpen: document.body.classList.contains('map-open'),
    hud: rect('#hud'), hudText: document.getElementById('hud').innerText.replace(/\n/g, ' | '),
    mapBtn: rect('#map-toggle'), minimap: rect('canvas.minimap'), minimapVisible: vis(mm), close: rect('#map-close'),
    coarse: matchMedia('(pointer: coarse)').matches, dpr: devicePixelRatio, vw: innerWidth, vh: innerHeight,
    dist: document.getElementById('dist').textContent };
});
const shot = async (page, f) => { const cdp = await page.context().newCDPSession(page); const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(OUT + '/' + f, Buffer.from(data, 'base64')); await cdp.detach(); console.log('shot', f); };

// phone portrait
{
  const { ctx, page } = await ride('portrait', { width: 390, height: 844 }, true);
  report.checks.portrait = await state(page);
  await shot(page, '01-phone-portrait-390x844.png');
  const hud = await page.$('#hud'); await hud.screenshot({ path: OUT + '/01b-phone-portrait-hud.png' });
  await page.tap('#map-toggle'); await page.waitForTimeout(400);
  report.checks.portraitOpen = await state(page);
  await shot(page, '03-phone-portrait-map-expanded.png');
  await page.tap('#map-close'); await page.waitForTimeout(300);
  report.checks.portraitClosedByX = await state(page);
  await page.tap('#map-toggle'); await page.waitForTimeout(300);
  await page.touchscreen.tap(195, 422); await page.waitForTimeout(300); // tap on the open map closes it
  report.checks.portraitClosedByMapTap = await state(page);
  // rotate to landscape and back
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
  report.checks.rotatedLandscape = (await state(page)).isPhone;
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
  report.checks.rotatedBack = (await state(page)).isPhone;
  await ctx.close();
}
// phone landscape
{
  const { ctx, page } = await ride('landscape', { width: 844, height: 390 }, true);
  report.checks.landscape = await state(page);
  await shot(page, '02-phone-landscape-844x390.png');
  await page.tap('#map-toggle'); await page.waitForTimeout(400);
  report.checks.landscapeOpen = await state(page);
  await shot(page, '04-phone-landscape-map-expanded.png');
  await ctx.close();
}
// desktop
{
  const { ctx, page } = await ride('desktop', { width: 1366, height: 768 }, false);
  report.checks.desktop = await state(page);
  await shot(page, '05-desktop-1366x768.png');
  const hud = await page.$('#hud'); await hud.screenshot({ path: OUT + '/05b-desktop-hud.png' });
  await ctx.close();
}
writeFileSync(OUT + '/report-' + ROUTE + '.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close(); server.close();
