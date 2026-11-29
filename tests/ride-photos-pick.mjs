import { readFileSync } from 'fs';
import { parseGpx, buildTrack } from '../gpx.js';
import { collectScenicSpots, pickPhotoMoments } from '../ride-photos.js';

function load(route) {
  const gpx = readFileSync(new URL(route.gpx, import.meta.url), 'utf8');
  const track = buildTrack(parseGpx(gpx), route.maxPts || 1200);
  const villages = JSON.parse(readFileSync(new URL(route.villages, import.meta.url), 'utf8'));
  let ign = null;
  if (route.ign) ign = JSON.parse(readFileSync(new URL(route.ign, import.meta.url), 'utf8'));
  const spots = collectScenicSpots({
    track, villages, ign, origin: track.origin,
    d0: 0, d1: track.length,
  });
  const moments = pickPhotoMoments(spots, { count: 3, d0: 0, d1: track.length });
  return { track, spots, moments };
}

const routes = [
  {
    id: 'normandy',
    gpx: '../public/normandie-grand-camp.gpx',
    villages: '../public/normandy-villages.json',
    ign: '../public/normandy-ign.json',
  },
  {
    id: 'villard',
    gpx: '../public/villard-reculas.gpx',
    villages: '../public/villard-villages.json',
  },
];

let failed = 0;
for (const r of routes) {
  const { track, spots, moments } = load(r);
  console.log(`\n${r.id}: ${(track.length / 1000).toFixed(2)} km, ${spots.length} spots`);
  for (const s of spots.slice().sort((a, b) => b.score - a.score).slice(0, 12)) {
    console.log(`  spot ${s.kind.padEnd(8)} km ${(s.d / 1000).toFixed(2).padStart(5)}  ${s.label}  (${s.score.toFixed(2)})`);
  }
  console.log('  -> moments:');
  for (const m of moments) {
    console.log(`     ${m.kind.padEnd(8)} km ${(m.d / 1000).toFixed(2).padStart(5)}  ${m.label}`);
  }
  if (moments.length !== 3) { console.error('FAIL expected 3 moments'); failed++; }
  for (let i = 1; i < moments.length; i++) {
    const gap = moments[i].d - moments[i - 1].d;
    if (gap < 400) { console.error('FAIL moments too close', gap); failed++; }
  }
  if (r.id === 'normandy') {
    const kinds = new Set(moments.map((m) => m.kind));
    if (!['church', 'chateau', 'bridge', 'river', 'sign'].some((k) => kinds.has(k))) {
      console.error('FAIL Normandy should pick at least one scenic landmark');
      failed++;
    }
  }
  if (r.id === 'villard') {
    if (!moments.some((m) => m.kind === 'summit' || m.kind === 'sign' || m.kind === 'mid')) {
      console.error('FAIL Villard should have a summit, sign or fallback');
      failed++;
    }
  }
}

if (failed) { console.error(`\n${failed} checks failed`); process.exit(1); }
console.log('\nAll pick checks passed.');
