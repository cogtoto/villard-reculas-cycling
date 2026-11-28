// Garmin Edge–style charts: 1 bar per second, last 180 s.
// Power is colored by Coggan zones (same as velo-virtuel).
export const POWER_ZONES = [
  { z: 'Z1', max: 55, bg: '#9e9e9e', fg: '#111' }, { z: 'Z2', max: 75, bg: '#2e86de', fg: '#fff' },
  { z: 'Z3', max: 90, bg: '#27ae60', fg: '#fff' }, { z: 'Z4', max: 105, bg: '#f1c40f', fg: '#111' },
  { z: 'Z5', max: 120, bg: '#e67e22', fg: '#111' }, { z: 'Z6', max: 150, bg: '#e74c3c', fg: '#fff' },
  { z: 'Z7', max: Infinity, bg: '#8e44ad', fg: '#fff' },
];
export const zoneFor = (w, ftp) => POWER_ZONES.find((z) => (w / ftp) * 100 < z.max);

// Vincent's Garmin HR zones (max HR 185). Gap beats (110, 129, 147, 166) stay in the lower zone.
// Colors reuse the power-zone palette (power Z2–Z6 → HR Z1–Z5) so below-Z1 grey stays distinct and Z5 is red.
export const HR_MAX = 185;
export const HR_BELOW = { z: '—', bg: '#9e9e9e', fg: '#111' };
export const HR_ZONES = [
  { z: 'Z1', min: 93, max: 110, bg: '#2e86de', fg: '#fff' },
  { z: 'Z2', min: 111, max: 129, bg: '#27ae60', fg: '#fff' },
  { z: 'Z3', min: 130, max: 147, bg: '#f1c40f', fg: '#111' },
  { z: 'Z4', min: 148, max: 166, bg: '#e67e22', fg: '#111' },
  { z: 'Z5', min: 167, max: Infinity, bg: '#e74c3c', fg: '#fff' },
];
export const zoneForHr = (bpm) => {
  if (bpm == null || !Number.isFinite(Number(bpm)) || Number(bpm) < 93) return HR_BELOW;
  return HR_ZONES.find((z) => Number(bpm) <= z.max) || HR_ZONES.at(-1);
};

export function createPowerChart(canvas, getFtp, seconds = 180) {
  const samples = []; // one averaged value per second
  let acc = 0, n = 0;
  const add = (w) => { acc += w; n++; };
  setInterval(() => { samples.push(n ? acc / n : (samples.at(-1) ?? 0) * 0); acc = 0; n = 0; if (samples.length > seconds) samples.shift(); draw(); }, 1000);

  function draw() {
    const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== W * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const ftp = getFtp(), top = Math.max(ftp * 1.5, ...samples) * 1.05, bw = W / seconds, y = (w) => H - (w / top) * H;
    samples.forEach((w, i) => { const x = W - (samples.length - i) * bw; g.fillStyle = zoneFor(w, ftp).bg; g.fillRect(x, y(w), Math.ceil(bw), H - y(w)); });
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(0, y(ftp)); g.lineTo(W, y(ftp)); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#aaa'; g.font = '10px system-ui'; g.fillText(`FTP ${ftp}`, 3, y(ftp) - 3);
    if (samples.length) { const avg = samples.reduce((a, b) => a + b, 0) / samples.length; g.textAlign = 'right'; g.fillText(`avg ${Math.round(avg)} W`, W - 3, 11); g.textAlign = 'left'; }
  }
  addEventListener('resize', draw);
  return {
    add, draw,
    setSamples(arr) { samples.splice(0, samples.length, ...arr); draw(); },
    hasData: () => samples.some((w) => w > 0),
  };
}

export function createHrChart(canvas, seconds = 180) {
  const samples = []; // number | null, one averaged value per second
  let acc = 0, n = 0, started = false;
  const add = (bpm) => {
    const v = Number(bpm);
    if (!Number.isFinite(v) || v <= 0) return;
    started = true;
    acc += v;
    n++;
  };
  setInterval(() => {
    if (!started && n === 0) return;
    started = true;
    samples.push(n ? acc / n : null);
    acc = 0; n = 0;
    if (samples.length > seconds) samples.shift();
    draw();
  }, 1000);

  function draw() {
    const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== W * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const values = samples.filter((v) => v != null);
    const top = Math.max(HR_MAX, ...values) * 1.05, bw = W / seconds, y = (bpm) => H - (bpm / top) * H;
    samples.forEach((bpm, i) => {
      if (bpm == null) return;
      const x = W - (samples.length - i) * bw;
      g.fillStyle = zoneForHr(bpm).bg;
      g.fillRect(x, y(bpm), Math.ceil(bw), H - y(bpm));
    });
    const z5 = 167;
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(0, y(z5)); g.lineTo(W, y(z5)); g.stroke(); g.setLineDash([]);
    const label = (text, x, yPos, align = 'left') => {
      g.font = '10px system-ui'; g.textAlign = align;
      const tw = g.measureText(text).width, tx = align === 'right' ? x - tw : x;
      g.fillStyle = 'rgba(11,13,16,0.8)'; g.fillRect(tx - 2, yPos - 9, tw + 4, 12);
      g.fillStyle = '#aaa'; g.fillText(text, x, yPos); g.textAlign = 'left';
    };
    // The Z5 line sits near the top of a 185-bpm scale, so put its label just below the line.
    label('Z5 167', 3, Math.min(H - 4, y(z5) + 11));
    if (values.length) {
      const avg = values.reduce((a, b) => a + b, 0) / values.length;
      label(`avg ${Math.round(avg)} bpm`, W - 3, 11, 'right');
    }
  }
  addEventListener('resize', draw);
  return {
    add, draw,
    setSamples(arr) { samples.splice(0, samples.length, ...arr); started = arr.some((v) => v != null); draw(); },
    hasData: () => samples.some((v) => v != null),
  };
}
