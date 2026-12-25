import { seasideRasters, addSeasideDecor, SEASIDE_TIME } from './coast-seaside.js';
import { warpSeafront, addSeaviewVegetation, addSeaviewPromenade, seaGaze } from './coast-seaview.js';
import { addPornichetHouse, extendTrackToPornichetHouse } from './pornichet-house.js';
import * as THREE from 'three';
import { parseGpx, buildTrack, sampleTrack } from './gpx.js';
import { stepSpeed } from './physics.js';

// Expose THREE for debug tools
window.THREE = THREE;
import { createMinimap } from './minimap.js';
import { registerMinimap, phoneMapCollapsed } from './mobile-hud.js';
import { setupSky, addClouds, buildRoad } from './decor.js';
import { buildCoastRoad } from './coast-road.js';
import { addChalets, chaletInside } from './chalets.js';
import { addFinishChalet, finishChaletInside } from './finish-chalet.js';
import { addVillardArrivalPolish } from './villard-arrival.js';
import { addVillardClimbMarks } from './villard-climb-marks.js';
import { createRider } from './rider.js';
import { createPeloton, loadPelotonSettings, savePelotonSettings } from './peloton.js';
import { BIKE } from './physics.js';
import { createSensors } from './sensors.js';
import { mountPairingUi } from './relay-link.js';
import { addRoadside } from './roadside.js';
import { addChalkMarks } from './chalk-marks.js';
import { buildAlpineTerrain, alpineAtmosphere, installHeightFog, addForest, ZONE_COLORS } from './alpine.js';
import { buildNormandyTerrain, normandyAtmosphere, addNormandyVegetation, addNormandyCows, addNormandyHouses, NORMANDY_ZONE_COLORS } from './normandy.js';
import { addNormandyChurches } from './normandy-churches.js';
import { addNormandyWorld } from './normandy-world.js';
import { addMareGirouette, createIntro, createArrival, homeFinishDistance } from './normandy-maregirouette.js';
import { extendTrackAlongCheminDuLys, addCheminDuLysLane, roadTrackFor } from './normandy-chemin-lys.js';
import { planNormandyForest, installForestMask, addNormandyForest } from './normandy-forest.js';
import { addGraniteCoast } from './coast-rocks.js';
import { addReefsAndBoulders } from './coast-reefs.js';
import { pullRoadToSea } from './coast-corniche.js';
import { addOffshoreLandmarks } from './coast-landmarks.js';
import { createCoastAerial } from './coast-aerial.js';
import { addCoastTown } from './coast-town.js';
import { preloadCoast, buildCoastTerrain, coastAtmosphere, recolorVerges, addCoastRocks, addCoastBuildings, addCoastVegetation, COAST_ZONE_COLORS } from './coast.js';
import { createFTPRampTest, createSweetSpotWorkout, createExplosiveWorkout, createVariedThresholdWorkout, getCurrentInterval, detectRampTestFailure, calculateEstimatedFTP, calculateBestMinutePower, getWorkoutProfile, getWorkoutLegendZones, getPowerZoneFromWatts, POWER_ZONES, formatTime } from './workouts.js';
import { Capacitor } from '@capacitor/core';
import { buildTcx, saveFile, saveBlob, triggerBrowserDownload, toLatLon } from './export.js';
import { version as APP_VERSION } from './package.json';
import { recentHeartRate } from './hr-telemetry.js';
import { renderHighlight } from './highlight.js';
import { startERGMode, stopERGMode, updateTargetPower, adjustTargetPower, isERGActive, initializeERGMode } from './erg-mode.js';
import { getCoachingMessage, getRampTestMessage, shouldShowMessage, resetCoachingTimer } from './coaching.js';
import { placeVillageSigns, checkSignProximity, resetSignAnnouncements } from './village-signs.js';
import { graphicsSettings, fpsCounter } from './graphics-settings.js';
import { createRideCameras, loadRideCameraPref, saveRideCameraPref } from './ride-cameras.js';
import { createRidePhotos, renderPhotoThumbs } from './ride-photos.js';
import { setupLighting } from './sky-system.js';
import { RealTerrainSystem } from './real-terrain.js';

installHeightFog(); // avant toute compilation de shader

// --- Route configuration ---
const ROUTES = {
  villard: {
    name: 'Villard-Reculas (Oisans)',
    description: 'Climb from the Allemond dam to Villard-Reculas',
    gpx: '/villard-reculas.gpx',
    loop: false,
    dem: { meta: '/dem-villard.json', bin: '/dem-villard.bin' },
    // realTerrain disabled - using v0.5.11 procedural relief (correct proportions)
    preload: () => fetch('/villard-ign-buildings.json').then((r) => r.json()).catch((e) => { console.warn('Villard IGN footprints', e); return null; }),
    setupTerrain: (scene, track, dem, ign) => {
      const t = buildAlpineTerrain(scene, track, dem);
      t.ignBuildings = ign && ign.buildings;
      return t;
    },
    setupAtmosphere: (scene, renderer, sun, sunDir) => alpineAtmosphere(scene, renderer, sun, sunDir),
    roadStyle: 'natural',
    setupDecor: (scene, track, terrain) => {
      addClouds(scene, terrain.center, terrain.span * 3, 3200);
      window._terrain = terrain;
      const ch = addChalets(scene, track, terrain, { ignBuildings: terrain.ignBuildings });
      console.log('Chalets:', ch.village, 'village ·', ch.hamlets, 'hamlets');
      const finishChalet = addFinishChalet(scene, track, terrain);
      window._finishChalet = finishChalet;
      console.log('Finish chalet:', finishChalet);
      addVillardArrivalPolish(scene, track, terrain, finishChalet);
      addVillardClimbMarks(scene, track, terrain);

      console.log('Roadside:', addRoadside(scene, track, terrain));
      console.log('Chalk marks: ' + addChalkMarks(scene, track).map((m) => `${m.km}km@${(m.d / 1000).toFixed(2)}:${m.alt}m/${m.grade.toFixed(1)}%`).join(' '));
      console.log('Trees:', addForest(scene, track, terrain), 'instances');
    },
    zoneColors: ZONE_COLORS
  },
  normandy: {
    name: 'Normandy countryside – Grand-Camp (Eure)',
    description: '~21 km rolling',
    gpx: '/normandie-grand-camp.gpx',
    dem: { meta: '/dem-normandy.json', bin: '/dem-normandy.bin' },
    preload: () => fetch('/normandy-ign.json').then((r) => r.json()).catch((e) => { console.warn('IGN data', e); return null; }),
    setupTerrain: (scene, track, dem, ign) => buildNormandyTerrain(scene, track, dem, ign),
    setupAtmosphere: (scene, renderer, sun, sunDir) => normandyAtmosphere(scene, renderer, sun, sunDir),
    roadStyle: 'toon',
    setupDecor: async (scene, track, terrain, progress) => {
      // Toon world: villages from the real village list, farms, props (baked per tile)
      let villages = [];
      try { villages = await (await fetch('/normandy-villages.json')).json(); } catch (e) { console.warn('villages', e); }
      if (progress) await progress('La Mare-Girouette…', 0.55);
      addMareGirouette(scene, track, terrain); // the start house + garden (reserves its plot first)
      const forestPlan = planNormandyForest(track); // ~300 m of woodland just after the right turn out of the Mare-Girouette lane
      installForestMask(terrain, forestPlan);       // keeps fences, verge flowers and hedges out of that stretch
      if (progress) await progress('Villages and farms…', 0.6);
      const w = addNormandyWorld(scene, track, terrain, villages, terrain.ign);
      console.log('Toon world:', JSON.stringify(w.stats));
      if (progress) await progress('Trees and hedges…', 0.8);
      console.log('Vegetation:', addNormandyVegetation(scene, track, terrain), 'instances');
      addNormandyForest(scene, track, terrain, forestPlan);
      if (!terrain.ign) console.log('Churches:', addNormandyChurches(scene, track, terrain, w.churchSites)); // IGN: real churches are landmarks
      // Cows: now low-poly toon Normandes baked in the world tiles (normandy-world.js)
    },
    zoneColors: NORMANDY_ZONE_COLORS
  },
  croisic: {
    // PROTOTYPE: coast loop from the Strava GPX, scenery from IGN BD TOPO + RGE ALTI
    name: 'Pornichet – Le Croisic (Côte d\'Amour)',
    description: '~50 km coastal loop',
    gpx: '/pornichet-croisic.gpx',
    maxPts: 4000,
    villages: '/croisic-villages.json',
    cullSigns: true,
    dem: { meta: '/coast-croisic.json', bin: '/coast-croisic-dem.bin' },
    preload: (meta) => preloadCoast(meta),
    setupTerrain: (scene, track, dem, extra) => { pullRoadToSea(track, dem, extra); warpSeafront(dem, extra); seasideRasters(dem, extra, track); return buildCoastTerrain(scene, track, dem, extra); },
    setupAtmosphere: (scene, renderer, sun, sunDir) => coastAtmosphere(scene, renderer, sun, sunDir),
    cameraFar: 6500,
    roadStyle: 'coast',
    trackOpts: { snapDist: 20, preferSeaward: true },
    setupDecor: async (scene, track, terrain, progress) => {
      console.log('Verges recoloured:', recolorVerges(scene));
      if (progress) await progress('Towns and harbours…', 0.55);
      if (selectedRoute === 'croisic') { window._terrain = terrain; addPornichetHouse(scene, track, terrain); }
      const town = addCoastTown(scene, track, terrain); const { debug: townDbg, ...townLog } = town;
      if (localStorage.getItem('vv.debug') === '1') window._town = townDbg;
      (window._coastUpdaters = window._coastUpdaters || []).push(town.update);
      console.log('Town:', JSON.stringify(townLog));
      if (progress) await progress('Rocks…', 0.75);
      const granite = addGraniteCoast(scene, track, terrain);
      (window._coastUpdaters = window._coastUpdaters || []).push(granite.update);
      if (localStorage.getItem('vv.debug') === '1') window._granite = granite;
      console.log('Granite:', JSON.stringify({ items: granite.items, counts: granite.counts, chunks: granite.chunks, meshes: granite.meshes, trisHero: granite.trisHero, trisNear: granite.trisNear, trisFar: granite.trisFar }));
      const reefs = addReefsAndBoulders(scene, track, terrain); (window._coastUpdaters = window._coastUpdaters || []).push(reefs.update);
      if (localStorage.getItem('vv.debug') === '1') window._reefs = reefs;
      const landmarks = addOffshoreLandmarks(scene, track, terrain); if (localStorage.getItem('vv.debug') === '1') window._landmarks = landmarks;
      if (progress) await progress('Trees…', 0.88);
      const veg = addCoastVegetation(scene, track, terrain); (window._coastUpdaters = window._coastUpdaters || []).push(veg.update);
      console.log('Trees:', JSON.stringify({ pines: veg.pines, shrubs: veg.shrubs }), 'instances');
      addSeaviewPromenade(scene, track, terrain);
      const seaview = addSeaviewVegetation(scene, track, terrain); (window._coastUpdaters = window._coastUpdaters || []).push(seaview.update);
      const seaside = addSeasideDecor(scene, track, terrain, townDbg); (window._coastUpdaters = window._coastUpdaters || []).push(seaside.update);
      if (localStorage.getItem('vv.debug') === '1') window._seaside = seaside.debug;
    },
    zoneColors: COAST_ZONE_COLORS
  }
};

const ROUTE_KEY = 'vv.route';
let selectedRoute = localStorage.getItem(ROUTE_KEY) || 'villard';
let selectedMode = 'free'; // 'free', 'ftp-ramp-test', 'sweet-spot', 'explosive-power'
let currentWorkout = null;
let workoutStartTime = 0;
let powerHistory = []; // Recent samples for FTP test failure detection
let cadenceHistory = []; // Recent samples for FTP test failure detection
let ftpTestSamples = []; // Whole-test power, about one sample per second
let ftpLastSampleSecond = -1;
let ftpTestConfirmShown = false; // Prevent multiple prompts
let ftpTestRecoveryTarget = 0; // Store ERG target when showing prompt
let proposedFtpW = null; // Number proposed on the result screen; never written until Save
let ridePauseElapsed = 0; // Ride clock frozen while the summary or FTP result is open

// --- FTP & zones de puissance Coggan (modifier ici) ---
const FTP_KEY = 'vv.ftp';
// Group ride (peloton.js): bots + drafting
let pelotonSettings = loadPelotonSettings();
let peloton = null;
let draftRed = 0; // player's CdA reduction from the draft (0..0.36)
let draftDisp = 0; // EMA-smoothed draft saving (%) for stable HUD display
let draftShown = false;
let draftHoldT = 0;
let draftLastPct = -1;
let FTP_W = Number(localStorage.getItem(FTP_KEY)) || 160; // saved locally, default 160 W
let rideStarted = false;
let lastRideAdvanceAt = 0; // wall clock of the last riding advance, so slow frames still count real time
let arrivedFinish = false;
let rideStartTime = 0; // Wall clock time when ride actually started
{
  const inp = document.getElementById('ftp-input'), intro = document.getElementById('intro');
  inp.value = FTP_W;
  const showMode = () => { 
    document.getElementById('ftp-step').style.display = 'none'; 
    document.getElementById('mode-step').style.display = ''; 
  };
  const showRoute = () => { 
    document.getElementById('mode-step').style.display = 'none'; 
    document.getElementById('route-step').style.display = ''; 
  };
  // Always wait for an explicit confirm — do not auto-skip when FTP is already saved.
  const confirmFtp = () => {
    const v = Math.round(Number(inp.value));
    if (!(v >= 50 && v <= 600)) { inp.style.outline = '2px solid #e74c3c'; return; }
    inp.style.outline = '';
    FTP_W = v;
    localStorage.setItem(FTP_KEY, String(v));
    document.getElementById('ftp').textContent = v;
    showMode();
  };
  document.getElementById('ftp-ok').onclick = confirmFtp;
  document.getElementById('ftp-form').addEventListener('submit', (e) => {
    e.preventDefault();
    confirmFtp();
  });
  
  document.getElementById('mode-ok').onclick = () => {
    selectedMode = document.querySelector('input[name="mode"]:checked')?.value || 'free';
    showRoute();
  };
  
  // Route selection - restore last choice
  const savedRoute = localStorage.getItem(ROUTE_KEY);
  if (savedRoute) {
    const radio = document.querySelector(`input[name="route"][value="${savedRoute}"]`);
    if (radio) radio.checked = true;
  } else {
    // Default to villard if no saved choice
    const villardRadio = document.querySelector('input[name="route"][value="villard"]');
    if (villardRadio) villardRadio.checked = true;
  }
  
  // Update selectedRoute when user changes selection
  document.querySelectorAll('input[name="route"]').forEach(el => {
    el.addEventListener('change', () => {
      selectedRoute = document.querySelector('input[name="route"]:checked')?.value || 'villard';
    });
  });
  
  // Group ride (v0.5.58): number of bot riders and their pace, persisted
  {
    const cnt = document.getElementById('bots-count'), pc = document.getElementById('bots-pace');
    const save = () => { pelotonSettings = { count: Number(cnt.value), pace: pc.value }; savePelotonSettings(pelotonSettings); };
    cnt.value = String(pelotonSettings.count); pc.value = pelotonSettings.pace;
    cnt.onchange = save; pc.onchange = save;
  }

  // Graphics quality selector - set to current quality
  const qualitySelect = document.getElementById('graphics-quality');
  qualitySelect.value = graphicsSettings.quality;
  qualitySelect.onchange = () => {
    graphicsSettings.setQuality(qualitySelect.value);
  };
  const cineBox = document.getElementById('cinematic-cameras');
  if (cineBox) {
    cineBox.checked = loadRideCameraPref();
    cineBox.onchange = () => {
      const on = cineBox.checked;
      saveRideCameraPref(on);
      rideCameras.setEnabled(on);
    };
  }
  
  document.getElementById('ride-go').onclick = () => {
    selectedRoute = document.querySelector('input[name="route"]:checked')?.value || 'villard';
    selectedMode = document.querySelector('input[name="mode"]:checked')?.value || 'free';
    localStorage.setItem(ROUTE_KEY, selectedRoute);
    
    // Initialize workout if needed
    if (selectedMode !== 'free') {
      if (selectedMode === 'ftp-ramp-test') {
        currentWorkout = createFTPRampTest(FTP_W);
      } else if (selectedMode === 'sweet-spot') {
        currentWorkout = createSweetSpotWorkout(FTP_W);
      } else if (selectedMode === 'varied-threshold') {
        currentWorkout = createVariedThresholdWorkout(FTP_W);
      } else if (selectedMode === 'explosive-power') {
        currentWorkout = createExplosiveWorkout(FTP_W);
      }
      console.log('Workout selected:', currentWorkout.name);
      
      // Show workout HUD, hide normal HUD gear display
      document.getElementById('workout-hud').style.display = 'block';
      document.getElementById('workout-name').textContent = currentWorkout.name;
      if (currentWorkout.isTest) {
        document.getElementById('stop-test-btn').style.display = 'block';
      }
      
      // Hide gear controls during workout (ERG mode)
      document.getElementById('shift-pad').style.display = 'none';
      const gearLine = Array.from(document.getElementById('hud').children).find(el => el.textContent.includes('Virtual gear'));
      if (gearLine) gearLine.style.display = 'none';
    }
    
    intro.remove(); 
    rideStarted = true;
    arrivedFinish = false;
    rideStartTime = 0; // Will be set when scene is ready and first frame with track renders
    S.t0 = Date.now(); // Start timestamp for TCX export
    loadRoute(); // Load the selected route
  };
}
document.getElementById('ftp').textContent = FTP_W;
const zoneFor = (w) => getPowerZoneFromWatts(w || 0, FTP_W);


const hud = {
  watts: document.getElementById('watts'),
  cadence: document.getElementById('cadence'),
  hrBpm: document.getElementById('hr-bpm'),
  hrField: document.getElementById('hr-field'),
  speed: document.getElementById('speed'),
  grade: document.getElementById('grade'),
  source: document.getElementById('source'),
  dist: document.getElementById('dist'),
  alt: document.getElementById('alt'),
  rideTime: document.getElementById('ride-time'),
  draft: document.getElementById('draft-ind'),
};

function setDraftHud(shown, pct = 0) {
  if (!hud.draft) return;
  const p = shown ? Math.max(1, pct) : -1;
  const active = hud.draft.dataset.active === '1';
  if (shown === active && p === draftLastPct) return;
  draftLastPct = p;
  hud.draft.dataset.active = shown ? '1' : '0';
  if (shown) {
    hud.draft.textContent = 'Drafting −' + p + '%';
    hud.draft.style.display = '';
  } else {
    hud.draft.style.display = 'none';
  }
}

function resetDraftHud() {
  draftRed = 0;
  draftDisp = 0;
  draftShown = false;
  draftHoldT = 0;
  draftLastPct = -1;
  if (hud.draft) {
    hud.draft.dataset.active = '0';
    hud.draft.style.display = 'none';
  }
}

function formatRideTime(seconds) {
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// --- Scène ---
const SKY = 0xa8d0f0;
const scene = new THREE.Scene();
window.veloScene = scene; // debug / audit hook
if (localStorage.getItem('vv.debug') === '1') window.veloSample = (m) => (track ? sampleTrack(track, m) : null); // debug only: road point at m metres

// Placeholder fog and background (will be updated per route)
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 150, 1800);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 1, 8000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
if (localStorage.getItem('vv.debug') === '1') { window.veloRenderer = renderer; window.veloCamera = camera; } // debug / audit hook
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// Apply graphics settings to renderer
graphicsSettings.applyToRenderer(renderer);

// Lighting will be set up per-route after quality/route selection
let sun = null, sunDirection = null;
let seaMat = null;
let frameNo = 0;
let homeIntro = null; // Mare-Girouette intro flyover (Normandy): ride logic waits until it ends
let homeArrival = null, homeFinish = null; // Normandy: the loop ends back at the house (arrival shot, then the summary)
let groundAt = null; // hauteur du terrain (anti-caméra dans la pente)
let routeTerrain = null; // terrain de la route (classAt pour les vues mer de la vidéo)
let updateMinimap = null;
let minimapCanvas = null; // Reference to minimap canvas for show/hide
let villageSigns = []; // Village/hamlet road signs

// --- Cycliste : vélo route aéro noir VAN RYSEL + coureur animé (rider.js) ---
const riderModel = createRider();
const rider = riderModel.group;
scene.add(rider);
const playerBike = () => (draftRed > 0 ? { ...BIKE, cda: BIKE.cda * (1 - draftRed) } : BIKE);

// Chase camera offset behind / above the rider (v0.5.52: closer than the old 9 m / 4 m, rider reads bigger)
const CHASE_BACK = 5.9, CHASE_UP = 2.8;
const chaseLook = new THREE.Vector3();
const rideCameras = createRideCameras({
  camera, scene, sampleTrack,
  getTrack: () => track,
  getGroundAt: () => groundAt,
  getRider: () => rider,
  getRiderModel: () => riderModel,
  isRideLive: () => !!(
    rideStarted && !homeIntro && !homeArrival && rideStartTime > 0 && track &&
    document.getElementById('stats')?.style.display !== 'flex' &&
    document.getElementById('stop-confirm')?.style.display !== 'flex' &&
    !(selectedRoute === 'villard' && track.length - distanceM < 200)
  ),
});
window.veloRideCameras = rideCameras;
// Pornichet – Le Croisic: automatic helicopter views (intro flyby + ports + salt marshes)
const coastAerial = createCoastAerial({ camera, sampleTrack, getTrack: () => track, getTerrain: () => window._terrain, getGroundAt: () => groundAt,
  isBusy: () => rideCameras.getState().phase !== 'chase' });
window.veloAerial = coastAerial;
const ridePhotos = createRidePhotos({
  renderer, scene, camera, sampleTrack,
  getTrack: () => track,
  getGroundAt: () => groundAt,
  getRider: () => rider,
  getRiderModel: () => riderModel,
  onChange: (photos) => renderPhotoThumbs(document.getElementById('ride-photos'), photos),
});
window.veloRidePhotos = ridePhotos;


// --- État ---
let state = { watts: 0, cadence: 0, speedKmh: 0, gradePct: 0, source: 'init' };
let distanceM = 0; // distance locale le long du tracé GPX
let track = null;
const clock = new THREE.Clock();

let physV = 0; // vitesse simulée côté client (m/s)
let lastSent = 0;
// --- Vitesses virtuelles (gros boutons tactiles + / −, ou touches + / −) : décalent la pente envoyée au home trainer ---
const GEARS = 24, GEAR_NEUTRAL = 12, GRADE_PER_GEAR = 0.8; // % de pente ajoutée par vitesse au-dessus du neutre
let gear = GEAR_NEUTRAL;
let routeGrade = 0; // pente GPX courante (mise à jour dans tick)
// Consigne home trainer FTMS = 50 % de la pente GPX + décalage de la vitesse virtuelle (renvoyée à chaque changement)
const TRAINER_GRADE_SCALE = 0.5;
const trainerGrade = () => (routeGrade - (peloton ? peloton.player.gradeEq : 0)) * TRAINER_GRADE_SCALE + (gear - GEAR_NEUTRAL) * GRADE_PER_GEAR; // draft: lighter resistance
const pushTrainer = () => { 
  try { 
    if (!isERGActive()) {
      sensors.setSimulation(trainerGrade()); 
    }
  } catch { /* capteurs pas encore initialisés */ } 
};
const shift = (d) => { 
  if (d && typeof S !== 'undefined') S.shifts++; 
  gear = Math.max(1, Math.min(GEARS, gear + d)); 
  const g = document.getElementById('gear'); 
  if (g) g.textContent = gear; 
  const sg = document.getElementById('shift-gear'); 
  if (sg) sg.textContent = gear; 
  if (d) {
    if (isERGActive()) {
      // In ERG mode, +/- adjusts target power by ±5%
      const delta = d * 5; // 5W per gear shift
      adjustTargetPower(delta);
    } else {
      pushTrainer();
    }
  }
};
addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === '+' || e.key === 'ArrowUp' && e.shiftKey) shift(1);
  if (e.key === '-' || e.key === 'ArrowDown' && e.shiftKey) shift(-1);
  // F key toggles FPS counter
  if (e.key === 'f' || e.key === 'F') {
    if (fpsCounter.element) {
      fpsCounter.hide();
    } else {
      fpsCounter.show();
    }
  }
  if ((e.key === 'c' || e.key === 'C') && !e.repeat) {
    const on = rideCameras.toggle();
    const box = document.getElementById('cinematic-cameras');
    if (box) box.checked = on;
    let el = document.getElementById('cam-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'cam-toast';
      Object.assign(el.style, {
        position: 'fixed', top: '16px', left: '50%', transform: 'translateX(-50%)',
        zIndex: 40, background: 'rgba(10,20,30,.85)', color: '#fff',
        padding: '8px 14px', borderRadius: '10px', font: '600 14px system-ui,sans-serif',
        pointerEvents: 'none', display: 'none',
      });
      document.body.appendChild(el);
    }
    el.textContent = on ? 'Cinematic cameras on' : 'Cinematic cameras off';
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.display = 'none'; }, 1800);
  }
});
// HR management: show field when HR data present, hide after 30s of no data
let lastHrUpdate = 0;
let hrHideTimer = null;

const sensors = createSensors((msg) => {
    state = { ...state, ...msg };
    hud.watts.textContent = Math.round(state.watts);
    { const zn = zoneFor(state.watts || 0), el = document.getElementById('zone');
      el.textContent = zn.z; el.style.background = zn.color; el.style.color = zn.fg;
      document.getElementById('pctftp').textContent = `(${Math.round(zn.pct)}%)`; }
    hud.cadence.textContent = Math.round(state.cadence);
    hud.source.textContent = state.source || 'ws';
    
    // Handle HR display
    if (msg.hr !== undefined && msg.hr !== null && Number(msg.hr) > 0) {
      lastHrUpdate = Date.now();
      hud.hrBpm.textContent = Math.round(msg.hr);
      hud.hrField.style.display = '';
      if (hrHideTimer) clearTimeout(hrHideTimer);
    }
}, { 
    onLog: (m) => console.log('[ble]', m),
    onShift: (delta) => shift(delta), // Companion app gear shift relay
    onLink: (s) => linkUi && linkUi.update(s), // local server / cloud relay status (v0.5.57)
});
var linkUi = Capacitor.isNativePlatform() ? null : mountPairingUi(sensors);
shift(0);
for (const [id, d] of [['shift-up', 1], ['shift-down', -1]]) { // gros boutons tactiles (paysage Android)
  const b = document.getElementById(id);
  if (b) b.addEventListener('pointerdown', (e) => { e.preventDefault(); shift(d); });
}
const bleBtn = document.getElementById('ble-btn');
if (bleBtn) bleBtn.onclick = async () => {
  bleBtn.disabled = true; bleBtn.textContent = 'Connecting…';
  try { 
    const deviceName = await sensors.connectBle();
    bleBtn.textContent = '✓ ' + deviceName;
    
    // Initialize ERG mode if in workout mode
    if (currentWorkout) {
      // Try to init ERG with the connected device
      // Note: sensors.js needs to expose the BLE device/deviceId
      console.log('Workout mode: will start ERG when workout begins');
    }
  }
  catch (e) { console.warn('BLE', e); bleBtn.textContent = 'BLE : ' + (e.message || e).toString().slice(0, 40); bleBtn.disabled = false; }
};

// --- Statistiques de sortie + bouton Stop ---
const S = { elapsed: 0, moving: 0, dist: 0, maxV: 0, gain: 0, loss: 0, lastY: null, wSum: 0, wMax: 0, w30: [], np4: 0, npN: 0, npAcc: 0, npT: 0,
  cadSum: 0, cadT: 0, t0: 0, nextSample: 0, samples: [], zones: new Array(POWER_ZONES.length).fill(0), gearSum: 0, gearMin: Infinity, gearMax: -Infinity, shifts: 0 };
const S_INIT = structuredClone(S); // to restart the stats cleanly after the start-house intro
function recordStats(dt, here) {
  S.elapsed += dt;
  const v = physV, w = state.watts || 0;
  // Sample 1 Hz for TCX export
  if (S.elapsed >= S.nextSample) {
    S.nextSample = Math.ceil(S.elapsed) + 1;
    const [lat, lon] = toLatLon(track.origin, here.pos.x, here.pos.z);
    const hr = recentHeartRate(state.hr, lastHrUpdate);
    S.samples.push({ t: S.t0 + S.elapsed * 1000, lat, lon, alt: here.pos.y, dist: S.dist, w, cad: state.cadence || 0, v, ...(hr != null ? { hr } : {}) });
  }
  if (v > 0.5) S.moving += dt;
  S.dist += v * dt; S.maxV = Math.max(S.maxV, v);
  if (S.lastY != null) { const dy = here.pos.y - S.lastY; if (dy > 0) S.gain += dy; else S.loss -= dy; }
  S.lastY = here.pos.y;
  S.wSum += w * dt; S.wMax = Math.max(S.wMax, w);
  S.npAcc += w * dt; S.npT += dt; // moyenne glissante 30 s par tranches d'1 s
  if (S.npT >= 1) { S.w30.push(S.npAcc / S.npT); S.npAcc = 0; S.npT = 0; if (S.w30.length > 30) S.w30.shift();
    if (S.w30.length === 30) { const a = S.w30.reduce((s, x) => s + x, 0) / 30; S.np4 += a ** 4; S.npN++; } }
  if (state.cadence > 0) { S.cadSum += state.cadence * dt; S.cadT += dt; }
  S.zones[POWER_ZONES.findIndex((z) => (w / FTP_W) * 100 < z.maxPct)] += dt;
  S.gearSum += gear * dt; S.gearMin = Math.min(S.gearMin, gear); S.gearMax = Math.max(S.gearMax, gear);
}
const fmtT = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + 'h ' : '') + String(m).padStart(h ? 2 : 1, '0') + 'm ' + String(x).padStart(2, '0') + 's'; };
function startHomeArrival() {
  if (homeArrival || !routeTerrain || !routeTerrain.home) return;
  distanceM = homeFinish.d; physV = 0; rideStarted = false; arrivedFinish = true; resetDraftHud();
  rideCameras.reset(); // back to the chase camera before the arrival shot takes over
  homeArrival = createArrival({ home: routeTerrain.home, camera, groundAt, duration: routeTerrain.home.arrivalDuration || 7, keep: renderer.domElement,
    onDone: () => { homeArrival = null; window.veloArrival = null; rideCameras.reset(); showStats('ride finished · welcome home'); } });
  window.veloArrival = homeArrival; // debug hook (screenshots): .paused / .t / .skip()
}
function showStats(label = 'ride paused') {
  resetDraftHud();
  document.getElementById('stats-route').textContent = ROUTES[selectedRoute].name + ' · ' + label;
  const kmh = (ms) => (ms * 3.6).toFixed(1);
  const avgV = S.moving ? S.dist / S.moving : 0, avgW = S.elapsed ? S.wSum / S.elapsed : 0;
  const np = S.npN ? Math.pow(S.np4 / S.npN, 0.25) : null;
  const card = (label, value, sub = '') => `<div class="st-card"><div class="st-l">${label}</div><div class="st-v">${value}</div>${sub ? `<div class="st-s">${sub}</div>` : ''}</div>`;
  const tot = S.zones.reduce((a, b) => a + b, 0) || 1;
  const zones = POWER_ZONES.map((z, i) => { const p = (S.zones[i] / tot) * 100;
    return `<div class="st-z"><span class="st-zt" style="background:${z.color};color:${z.fg}">${z.z}</span><span class="st-zn">${z.name}</span><span class="st-zb"><i style="width:${p.toFixed(1)}%;background:${z.color}"></i></span><span class="st-zp">${fmtT(S.zones[i])}</span></div>`; }).join('');
  document.getElementById('stats-body').innerHTML = `
    <div class="st-sec">Time &amp; distance</div><div class="st-grid st-grid-4">
      ${card('Riding time', fmtT(S.moving), 'Total: ' + fmtT(S.elapsed))}
      ${card('Distance', (S.dist / 1000).toFixed(2) + ' km')}
      ${card('Average speed', kmh(avgV) + ' km/h')}
      ${card('Top speed', kmh(S.maxV) + ' km/h')}</div>
    <div class="st-sec">Climbing</div><div class="st-grid st-grid-3">
      ${card('Climbed', Math.round(S.gain) + ' m')}
      ${card('Descended', Math.round(S.loss) + ' m')}
      ${card('Average slope', S.dist > 50 ? (((S.gain - S.loss) / S.dist) * 100).toFixed(1) + ' %' : '—', 'uphill minus downhill')}</div>
    <div class="st-sec">Effort</div><div class="st-grid st-grid-4">
      ${card('Average power', Math.round(avgW) + ' W', Math.round((avgW / FTP_W) * 100) + ' % of your FTP')}
      ${card('Max power', Math.round(S.wMax) + ' W')}
      ${card('Normalized power', np ? Math.round(np) + ' W' : '—', 'how hard it really felt')}
      ${card('Average cadence', S.cadT ? Math.round(S.cadSum / S.cadT) + ' rpm' : '—', 'pedal turns per minute')}</div>
    <div class="st-sec">Time in each power zone <span style="opacity:.6;font-weight:400">(your FTP: ${FTP_W} W)</span></div>${zones}`;
  const panel = document.getElementById('stats');
  panel.style.display = 'flex';
  const box = document.getElementById('stats-panel');
  if (box) { box.scrollTop = 0; box.focus({ preventScroll: true }); }
  renderPhotoThumbs(document.getElementById('ride-photos'), ridePhotos.getPhotos());
}
function pauseRideClock() {
  if (!rideStarted) return;
  rideStarted = false;
  lastRideAdvanceAt = 0;
  ridePauseElapsed = rideStartTime > 0 ? (performance.now() - rideStartTime) / 1000 : 0;
}

function openRideSummaryAfterFtpChoice() {
  pauseRideClock();
  showStats();
}

{
  const $ = (id) => document.getElementById(id), confirmBox = $('stop-confirm');
  let wasRiding = false;
  $('stop-btn').onclick = () => {
    if (!rideStarted) return;
    wasRiding = true;
    pauseRideClock();
    confirmBox.style.display = 'flex';
  };
  $('stop-no').onclick = () => {
    confirmBox.style.display = 'none';
    rideStarted = wasRiding;
    if (rideStarted) {
      // Adjust start time to account for pause duration
      rideStartTime = performance.now() - (ridePauseElapsed * 1000);
    }
  };
  $('stop-yes').onclick = () => {
    confirmBox.style.display = 'none';
    showStats();
  };
  $('stats-resume').onclick = () => {
    $('stats').style.display = 'none';
    rideStarted = true;
    // Adjust start time to account for pause duration
    rideStartTime = performance.now() - (ridePauseElapsed * 1000);
  };
  $('stats-end').onclick = () => location.reload(); // retour à l'écran d'accueil, nouvelle sortie
  $('stats-garmin').onclick = async () => {
    const btn = $('stats-garmin'), msg = $('stats-garmin-msg');
    if (S.samples.length < 2) { msg.textContent = 'Ride a little longer first — not enough data yet.'; return; }
    btn.disabled = true; btn.textContent = 'Exporting…';
    const routeName = ROUTES[selectedRoute].name;
    const base = routeName.replace(/[^a-z0-9]+/gi, '_') + '_' + new Date(S.t0).toISOString().slice(0, 10);
    const name = base + '.tcx';
    const photoBlob = (ridePhotos.readyPhotos()[0] && ridePhotos.readyPhotos()[0].blob)
      || (window._hlResult && window._hlResult.poster)
      || null;
    const photoName = `${base}_photo1.jpg`;
    const photoNote = photoBlob ? ' and 1 ride photo' : '';
    const afterImport = photoBlob ? ' Add the photo to the activity on Garmin Connect after import.' : '';
    try {
      const tcx = buildTcx(S.samples, { name: routeName, version: APP_VERSION });
      if (Capacitor.isNativePlatform()) {
        const how = await saveFile(name, tcx);
        if (photoBlob) await saveBlob(photoName, photoBlob);
        if (how.startsWith('Saved to')) {
          msg.textContent = `✓ ${how}${photoNote} — also shared.${afterImport}`;
        } else {
          msg.textContent = (how === 'shared'
            ? '✓ Shared to Garmin Connect / Drive / Email'
            : '✓ Downloaded — import the TCX into Garmin Connect')
            + (photoBlob ? photoNote + '.' + afterImport : '');
        }
      } else {
        // Fire the TCX download in this user-gesture turn, then the photo after a
        // short delay so Chromium/Firefox accept the second file (same <ride>_photo1.jpg
        // name the Garmin import flow looks for).
        triggerBrowserDownload(name, tcx, 'application/vnd.garmin.tcx+xml');
        if (photoBlob) setTimeout(() => triggerBrowserDownload(photoName, photoBlob, 'image/jpeg'), 400);
        msg.textContent = (photoBlob
          ? '✓ Downloaded — import the TCX into Garmin Connect and add the photo to the activity after import.'
          : '✓ Downloaded — import the TCX into Garmin Connect');
      }
      btn.textContent = '✓ Exported'; btn.disabled = false;
    } catch (e) {
      msg.textContent = 'Export failed: ' + e.message;
      btn.textContent = '⬇ Download for Garmin'; btn.disabled = false;
    }
  };
  $('stats-video').onclick = () => makeHighlight($('hl-format').value);
  // Let the summary panel scroll: don't let the event reach the 3D canvas,
  // but do not preventDefault (that would block the wheel/touch scroll).
  const statsEl = $('stats');
  const stopBubble = (e) => e.stopPropagation();
  statsEl.addEventListener('wheel', stopBubble, { passive: true, capture: true });
  statsEl.addEventListener('touchmove', stopBubble, { passive: true, capture: true });
}

// --- Highlight video (≤ 15 s) after the ride ---
function rideCards() {
  const avgW = S.elapsed ? S.wSum / S.elapsed : 0;
  const hrs = S.samples.filter((s) => s.hr != null).map((s) => s.hr);
  const cards = [
    { l: 'Distance', v: (S.dist / 1000).toFixed(1) + ' km' },
    { l: 'Time', v: fmtT(S.moving || S.elapsed).replace(/ 0?0s$/, '') },
    { l: 'Avg power', v: Math.round(avgW) + ' W' },
  ];
  if (hrs.length) cards.push({ l: 'Avg HR', v: Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) + ' bpm' });
  cards.push({ l: 'Climbed', v: Math.round(S.gain) + ' m' });
  return cards;
}
function scenicFn() {
  if (selectedRoute !== 'croisic' || !routeTerrain?.classAt) return null;
  const T = routeTerrain;
  return (x, z, point) => {
    if (point) return T.classAt(x, z) === 1 ? 1 : 0;
    let sea = 0, built = 0, n = 0;
    for (let a = 0; a < 16; a++) { const c = Math.cos(a * 0.3927), s = Math.sin(a * 0.3927);
      for (const r of [60, 140, 260]) { n++; const k = T.classAt(x + c * r, z + s * r); if (k === 1 || k === 2 || k === 3 || k === 8) sea++; else if (k === 7) built++; } }
    return (sea - 0.6 * built) / n; // sea, beach, granite foreshore; an open coast beats a seafront town
  };
}
async function makeHighlight(format = 'landscape', { download = true } = {}) {
  const $ = (id) => document.getElementById(id), btn = $('stats-video'), msg = $('stats-video-msg');
  if (S.samples.length < 2) { msg.textContent = 'Ride a little longer first — not enough data yet.'; return null; }
  btn.disabled = true; const label = btn.textContent;
  const routeName = ROUTES[selectedRoute].name;
  window._hlActive = true;
  $('stats').style.visibility = 'hidden';
  const veil = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(8,12,18,.86);color:#fff;font:600 17px system-ui,sans-serif';
  veil.textContent = 'Making your highlight video… 0 %';
  document.body.appendChild(veil);
  try {
    const res = await renderHighlight({
      renderer, scene, camera, track, samples: S.samples, groundAt, rider, riderModel, sun, sunDirection, seaMat,
      routeName, cards: rideCards(), scenicAt: scenicFn(),
    }, { format, onProgress: (p) => { veil.textContent = `Making your highlight video… ${Math.round(p * 100)} %`; } });
    const base = routeName.replace(/[^a-z0-9]+/gi, '_') + '_' + new Date(S.t0).toISOString().slice(0, 10) + '_highlight';
    window._hlResult = res;
    const url = URL.createObjectURL(res.blob);
    $('hl-preview').innerHTML = `<video src="${url}" controls autoplay muted loop playsinline></video>
      <div class="hl-actions" style="margin-top:8px;text-align:right"><a class="vv-b" style="background:#2e86de;text-decoration:none;display:inline-block" href="${url}" download="${base}.${res.ext}">⬇ Download video (${res.ext.toUpperCase()})</a></div>`;
    msg.textContent = `✓ ${res.seconds} s · ${res.width}×${res.height} · ${res.ext.toUpperCase()} · rendered in ${(res.renderMs / 1000).toFixed(1)} s. `
      + 'Download for Garmin already includes a ride photo with the TCX. Post the video to Strava (≤ 30 s) or social media.';
    void download;
    return res;
  } catch (e) {
    console.error('highlight', e);
    msg.textContent = 'Video failed: ' + (e.message || e);
    return null;
  } finally {
    veil.remove();
    $('stats').style.visibility = '';
    window._hlActive = false;
    btn.disabled = false; btn.textContent = label;
    if ($('hl-preview')?.childElementCount) revealHighlight();
  }
}
function revealHighlight() {
  const box = document.getElementById('stats-panel') || document.getElementById('stats');
  const target = document.getElementById('hl-preview') || document.getElementById('hl-box');
  if (!box || !target) return;
  box.focus({ preventScroll: true });
  const go = () => {
    target.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
    const actions = target.querySelector('.hl-actions');
    if (actions) actions.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  };
  const video = target.querySelector('video');
  const run = () => requestAnimationFrame(() => requestAnimationFrame(go));
  if (video) {
    video.addEventListener('loadeddata', run, { once: true });
    video.addEventListener('loadedmetadata', run, { once: true });
  }
  run();
}
if (localStorage.getItem('vv.debug') === '1') {
  window._veloS = S;
  window.veloMakeHighlight = (format) => makeHighlight(format);
  window._veloScenic = () => scenicFn();
  // Simulated ride (debug only): fills the stats with a plausible 1 Hz ride between two km marks.
  window.veloSimRide = ({ fromKm = 0, toKm = 20, ftp = FTP_W, seed = 3 } = {}) => {
    let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    Object.assign(S, { elapsed: 0, moving: 0, dist: 0, maxV: 0, gain: 0, loss: 0, lastY: null, wSum: 0, wMax: 0, samples: [] });
    S.t0 = Date.now() - 3600e3;
    let d = fromKm * 1000, t = 0, v = 7, hr = 105, y = sampleTrack(track, d).pos.y;
    const end = Math.min(toKm * 1000, track.length);
    while (d < end) {
      const g = sampleTrack(track, d);
      const surge = Math.sin(t / 170) > 0.93 ? 1.9 : 1; // a few hard efforts
      const w = Math.max(60, ftp * (0.72 + 0.25 * Math.max(0, g.gradePct) / 6) * surge + (rnd() - 0.5) * 30);
      v = stepSpeed(v, w, g.gradePct, 1, g.pos.y);
      hr += ((95 + 0.42 * w) - hr) * 0.04;
      const [lat, lon] = toLatLon(track.origin, g.pos.x, g.pos.z);
      S.samples.push({ t: S.t0 + t * 1000, lat, lon, alt: g.pos.y, dist: d, w, cad: 85, v, hr: Math.round(hr) });
      const dy = g.pos.y - y; if (dy > 0) S.gain += dy; else S.loss -= dy; y = g.pos.y;
      S.wSum += w; S.wMax = Math.max(S.wMax, w); S.maxV = Math.max(S.maxV, v);
      d += v; t += 1;
    }
    S.elapsed = S.moving = t; S.dist = d - fromKm * 1000; distanceM = d;
    return { samples: S.samples.length, km: S.dist / 1000, minutes: t / 60 };
  };
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const camPos = new THREE.Vector3();
const tmp = new THREE.Vector3();

// Last 200 m of Villard: stay outside chalets and keep a clear view of the rider.
function villardCameraBlocked(p) {
  if (window._finishChalet && finishChaletInside(p, window._finishChalet, 1.85)) return true;
  for (const h of window._villageChalets || []) {
    if ((h.x - p.x) ** 2 + (h.z - p.z) ** 2 > 36 * 36) continue;
    if (chaletInside(p, h, 2.15)) return true;
  }
  return false;
}
// Height that keeps the camera above the slope, including the near plane, and the
// sight line to the rider. A hairpin can put a bank beside the camera even when
// the point under the camera itself is the road.
function villardFinishClearY(c, rider) {
  let y = c.y;
  if (!groundAt) return y;
  y = Math.max(y, groundAt(c.x, c.z) + 1.7);
  for (const [ox, oz] of [[1.45, 0], [-1.45, 0], [0, 1.45], [0, -1.45], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]]) {
    y = Math.max(y, groundAt(c.x + ox, c.z + oz) + 0.5);
  }
  const ty = rider.y + 1.15;
  for (const t of [0.28, 0.52, 0.78]) {
    const hx = c.x + (rider.x - c.x) * t, hz = c.z + (rider.z - c.z) * t;
    const need = groundAt(hx, hz) + 0.45;
    y = Math.max(y, (need - ty * t) / (1 - t));
  }
  return y;
}
function villardFinishSafe(c, rider) {
  const p = { x: c.x, y: villardFinishClearY(c, rider), z: c.z };
  if (villardCameraBlocked(p)) return null;
  return p;
}
function chooseVillardFinishCamera(pos, dir, distanceM) {
  // Sit behind the rider along the current direction. Sampling an earlier track
  // point walks around a hairpin and parks the camera beside the rider, in the bank.
  const nx = -dir.z, nz = dir.x;
  const tries = [];
  for (const back of [CHASE_BACK, 7.4, 9.2, 11.5]) {
    for (const side of [0, 2.3, -2.3, 3.6, -3.6]) {
      tries.push({
        x: pos.x - dir.x * back + nx * side,
        y: pos.y + CHASE_UP,
        z: pos.z - dir.z * back + nz * side,
      });
    }
  }
  for (const back of [8, 12, 16]) {
    const base = sampleTrack(track, Math.max(0, distanceM - back));
    tries.push({ x: base.pos.x, y: base.pos.y + CHASE_UP, z: base.pos.z });
  }
  for (const c of tries) {
    const safe = villardFinishSafe(c, pos);
    if (safe) return safe;
  }
  return { x: pos.x - dir.x * CHASE_BACK, y: pos.y + CHASE_UP + 1.4, z: pos.z - dir.z * CHASE_BACK };
}

function tick(forcedDt) {
  const dt = forcedDt != null ? Math.max(0, +forcedDt) : Math.min(clock.getDelta(), 0.1);
  if (window._hlActive || (window._manualTick && forcedDt == null)) {
    if (!window._manualTick) requestAnimationFrame(() => tick());
    return;
  } // highlight video and the demo recorder render their own frames
  if (track) {
    if (window._lockPower) {
      state.watts = window._lockPower.watts;
      if (window._lockPower.cadence != null) state.cadence = window._lockPower.cadence;
      state.source = window._lockPower.source || 'debug';
      hud.watts.textContent = Math.round(state.watts);
      hud.cadence.textContent = Math.round(state.cadence);
      hud.source.textContent = state.source;
    }
    // Workout logic
    if (currentWorkout && workoutStartTime > 0) {
      const elapsed = (performance.now() - workoutStartTime) / 1000;
      const current = getCurrentInterval(currentWorkout, elapsed);
      
      if (!current) {
        // Workout complete!
        console.log('Workout complete!');
        if (currentWorkout.isTest) {
          finishFtpTest(elapsed);
        } else {
          stopERGMode();
          currentWorkout = null;
          document.getElementById('workout-hud').style.display = 'none';
        }
      } else {
        // Update workout HUD
        document.getElementById('interval-name').textContent = current.interval.name;
        document.getElementById('target-watts').textContent = current.currentTarget;
        document.getElementById('actual-watts').textContent = Math.round(state.watts);
        document.getElementById('interval-time').textContent = formatTime(current.intervalRemaining);
        document.getElementById('total-time').textContent = formatTime(current.totalRemaining);
        document.getElementById('next-interval').textContent = current.nextInterval ? current.nextInterval.name : 'Finish';
        
        // Update target power in ERG mode
        if (isERGActive()) {
          updateTargetPower(current.currentTarget);
        }
        // Also send via sensors (for companion or direct BLE)
        sensors.setTargetPower(current.currentTarget);
        
        // Recent samples stay on the render cadence, for failure detection only
        powerHistory.push(state.watts || 0);
        cadenceHistory.push(state.cadence || 0);
        if (powerHistory.length > 60) powerHistory.shift();
        if (cadenceHistory.length > 60) cadenceHistory.shift();

        if (currentWorkout.isTest) recordFtpTestSample(elapsed);
        
        // Coaching messages
        const elapsedInInterval = current.interval.duration - current.intervalRemaining;
        const nextIntervalIn = current.intervalRemaining; // Time until next interval
        const timing = shouldShowMessage(performance.now(), current.index, nextIntervalIn);
        
        if (timing.show) {
          let message = null;
          
          // Priority 1: Countdown messages (before sprints)
          if (timing.reason === 'countdown') {
            const messages = getCoachingMessage(currentWorkout, current, state.watts, elapsedInInterval, nextIntervalIn);
            message = messages.countdown;
          }
          // Priority 2: Interval start messages
          else if (timing.reason === 'intervalStart') {
            const messages = getCoachingMessage(currentWorkout, current, state.watts, elapsedInInterval, nextIntervalIn);
            message = messages.intervalStart;
          }
          // Priority 3: Regular coaching (performance, motivation, technique)
          else if (timing.reason === 'regular') {
            const messages = getCoachingMessage(currentWorkout, current, state.watts, elapsedInInterval, nextIntervalIn);
            
            // For ramp test, use special messages
            if (currentWorkout.isTest && current.interval.type === 'ramp') {
              message = getRampTestMessage(elapsed, powerHistory);
            } else {
              // Rotate through different message types
              const types = ['performance', 'motivation', 'technique'];
              const random = Math.random();
              if (random < 0.5 && messages.performance) {
                message = messages.performance;
              } else if (random < 0.8 && messages.motivation) {
                message = messages.motivation;
              } else if (messages.technique) {
                message = messages.technique;
              }
            }
          }
          
          if (message && !timing.noTimerUpdate) {
            showCoachingMessage(message);
          } else if (message && timing.noTimerUpdate) {
            // Countdown messages - show but don't reset timer
            showCoachingMessage(message, true);
          }
        }
        
        // Check for FTP test low power (show confirmation, don't auto-stop)
        if (currentWorkout.isTest && !ftpTestConfirmShown) {
          const failure = detectRampTestFailure(currentWorkout, powerHistory, cadenceHistory, elapsed);
          if (failure.shouldPrompt) {
            console.log('FTP test low power detected:', failure.reason);
            ftpTestConfirmShown = true;
            ftpTestRecoveryTarget = current.currentTarget;
            // Drop ERG target to easy level while prompting
            sensors.setTargetPower(60);
            showFTPTestConfirm();
          }
        }
        
        // Draw workout profile
        drawWorkoutProfile(elapsed);
      }
    }
    
    // Physique : P = air + roulement + gravité, sur la pente réelle du GPX (inertie incluse)
    // Pendant la sortie, rattraper le temps réel : le chrono HUD est mural, alors qu'une
    // image lente ne doit pas réduire le résumé à quelques centièmes de seconde.
    let here = sampleTrack(track, distanceM);
    let rideSimDt = dt;
    if (rideStarted && !homeIntro && !homeArrival) {
      if (rideStartTime === 0) rideStartTime = performance.now();
      const nowRide = performance.now();
      rideSimDt = lastRideAdvanceAt > 0 ? (nowRide - lastRideAdvanceAt) / 1000 : dt;
      rideSimDt = Math.min(Math.max(0, rideSimDt), 30);
      lastRideAdvanceAt = nowRide;
      let remaining = rideSimDt;
      while (remaining > 1e-4) {
        const step = Math.min(0.1, remaining);
        remaining -= step;
        here = sampleTrack(track, distanceM);
        physV = stepSpeed(physV, state.watts, here.gradePct, step, here.pos.y, playerBike());
        const before = distanceM;
        distanceM += physV * step;
        recordStats(step, here);
        if (homeFinish && before < homeFinish.d && distanceM >= homeFinish.d) {
          startHomeArrival();
          break;
        }
      }
    } else {
      lastRideAdvanceAt = 0;
      physV = (homeIntro || homeArrival) ? 0 : stepSpeed(physV, state.watts, here.gradePct, dt, here.pos.y, playerBike());
    }
    hud.speed.textContent = (physV * 3.6).toFixed(1);
    // Update timer display using wall clock time for accuracy
    if (rideStartTime > 0) {
      const elapsedWallClock = (performance.now() - rideStartTime) / 1000;
      hud.rideTime.textContent = formatRideTime(elapsedWallClock);
    } else {
      hud.rideTime.textContent = '00:00';
    }
    const now = performance.now();
    if (!homeIntro && now - lastSent > 1000) { sensors.sendRoute(here.gradePct, here.pos.y); routeGrade = here.gradePct; pushTrainer(); lastSent = now; }
    if (distanceM >= track.length) {
      if (ROUTES[selectedRoute].loop === false) {
        distanceM = track.length;
        if (!arrivedFinish) {
          if (routeTerrain && routeTerrain.home) {
            startHomeArrival();
          } else {
            arrivedFinish = true;
            showCoachingMessage('Finish — Villard-Reculas', false);
          }
        }
      } else {
        distanceM = 0;
      }
    }
    const { pos, dir, gradePct } = sampleTrack(track, distanceM);
    // même hauteur que la chaussée (buildRoad : max tracé / sol sous l'axe et les bords + 0,40 m)
    let roadY = pos.y;
    if (groundAt) { const nx = -dir.z * 2, nz = dir.x * 2;
      roadY = Math.max(pos.y, groundAt(pos.x, pos.z), groundAt(pos.x + nx, pos.z + nz), groundAt(pos.x - nx, pos.z - nz)); }
    rider.position.set(pos.x, roadY + 0.42, pos.z);
    riderModel.update(rideSimDt, state.cadence, physV);
    if (peloton) {
      const riding = !!(rideStarted && !homeIntro && !homeArrival);
      peloton.update(rideSimDt, distanceM, physV, riding);
      draftRed = peloton.player.red;
      if (riding) {
        const a = 1 - Math.exp(-Math.min(dt, 0.25) / 0.4);
        draftDisp += (peloton.player.saving * 100 - draftDisp) * a;
        if (!draftShown) {
          if (draftDisp >= 4) { draftShown = true; draftHoldT = 0.8; }
        } else {
          draftHoldT = Math.max(0, draftHoldT - dt);
          if (draftHoldT <= 0 && draftDisp < 2) draftShown = false;
        }
        setDraftHud(draftShown, Math.round(draftDisp));
      } else {
        draftDisp = 0; draftShown = false; draftHoldT = 0;
        setDraftHud(false);
      }
    } else if (draftRed !== 0 || draftShown || draftDisp !== 0) {
      resetDraftHud();
    }
    if (updateMinimap && !phoneMapCollapsed()) updateMinimap(pos, dir); // phone: map folded into an icon, no redraw
    
    // Check for village signs
    if (villageSigns.length > 0 && !homeIntro) {
      const signCheck = checkSignProximity(pos, villageSigns, distanceM);
      if (signCheck.shouldShow) {
        showCoachingMessage(signCheck.message, false);
      }
    }
    
    rider.rotation.y = Math.atan2(dir.x, dir.z); // tangent à la route
    // Pente calculée depuis le GPX (prioritaire sur le mock serveur)
    hud.grade.textContent = gradePct.toFixed(1);
    hud.alt.textContent = Math.round(pos.y); // altitude GPX (lissée) à la position actuelle
    if (hud.dist) hud.dist.textContent = `${(distanceM / 1000).toFixed(2)} / ${(track.length / 1000).toFixed(1)}`;
    // Caméra chase lissée. Last 200 m of Villard: keep the rider in frame and stay out of the chalet.
    const finishApproach = selectedRoute === 'villard' && track.length - distanceM < 200;
    const lookM = finishApproach ? 4.5 : 15;
    const ahead = sampleTrack(track, Math.min(track.length - 0.05, distanceM + lookM)).pos;
    if (finishApproach) {
      const target = chooseVillardFinishCamera(pos, dir, distanceM);
      tmp.set(target.x, target.y, target.z);
      if (!villardFinishSafe(camPos, pos)) camPos.copy(tmp);
      else camPos.lerp(tmp, 1 - Math.exp(-dt * 8));
    } else {
      tmp.set(pos.x - dir.x * CHASE_BACK, pos.y + CHASE_UP, pos.z - dir.z * CHASE_BACK);
      camPos.lerp(tmp, 1 - Math.exp(-dt * 4));
    }
    if (groundAt && !finishApproach) {
      // caméra jamais dans la pente, et ligne de vue caméra→cycliste dégagée (relief entre les deux)
      let minY = groundAt(camPos.x, camPos.z) + 2.5;
      const ty = pos.y + 1.2;
      for (const t of [0.3, 0.6, 0.85]) {
        const hx = camPos.x + (pos.x - camPos.x) * t, hz = camPos.z + (pos.z - camPos.z) * t;
        minY = Math.max(minY, (groundAt(hx, hz) + 1 - ty * t) / (1 - t));
      }
      camPos.y = Math.max(camPos.y, Math.min(minY, pos.y + 25));
    }
    if (finishApproach) {
      const safe = villardFinishSafe(camPos, pos) || chooseVillardFinishCamera(pos, dir, distanceM);
      camPos.set(safe.x, safe.y, safe.z);
    }
    camera.position.copy(camPos);
    if (finishApproach) chaseLook.set(pos.x, pos.y + 1.2, pos.z);
    else chaseLook.set(ahead.x, ahead.y + 1, ahead.z);
    camera.lookAt(chaseLook);
    if (homeIntro) homeIntro.update(dt);
    else if (homeArrival) homeArrival.update(dt); // the Welcome-home shot owns the camera
    else if (finishApproach) {
      // Last 200 m: hold the chase so a side shot cannot lose the rider or enter a chalet.
    } else {
      rideCameras.update(dt, {
        distanceM, gradePct, speed: physV,
        chaseP: camPos, chaseL: chaseLook,
      });
    }
    if (selectedRoute === 'croisic' && window._terrain && !homeIntro && !homeArrival && camera.position.distanceToSquared(camPos) < 1e-4) {
      const yaw = seaGaze(camera, window._terrain); if (yaw) camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), yaw);
    }
    if (selectedRoute === 'croisic' && homeIntro) coastAerial.reset(); // the Pornichet house intro plays first; our flyby follows it
    if (selectedRoute === 'croisic' && window._terrain && !homeIntro && !homeArrival && !window._cameraOverride) {
      coastAerial.update(dt, { distanceM, rider, live: !!(rideStarted && rideStartTime > 0 && document.getElementById('stats')?.style.display !== 'flex') });
    }
    if (window._cameraOverride) {
      const o = window._cameraOverride;
      camera.position.set(o.x, o.y, o.z);
      camera.lookAt(o.lx, o.ly, o.lz);
    }
    if (peloton) peloton.render(dt, camera);
    if (sun && sunDirection) {
      sun.position.set(pos.x + sunDirection.x * 100, pos.y + sunDirection.y * 100, pos.z + sunDirection.z * 100);
      sun.target.position.set(pos.x, pos.y, pos.z);
    }
  }
  
  // Update sky dome and clouds to follow camera
  if (window._skyDome) {
    window._skyDome.position.copy(camera.position);
  }
  if (window._skyClouds) {
    for (const cloud of window._skyClouds) {
      if (cloud.userData.offset) {
        cloud.position.set(
          camera.position.x + cloud.userData.offset.x,
          camera.position.y + cloud.userData.offset.y,
          camera.position.z + cloud.userData.offset.z
        );
      }
    }
  }
  
  if (seaMat) seaMat.uniforms.uTime.value = (typeof window._seaTimeFreeze === 'number') ? window._seaTimeFreeze : clock.elapsedTime; // debug hook for comparable screenshots
  if (seaMat) SEASIDE_TIME.value = seaMat.uniforms.uTime.value; // waving flags (coast-seaside)
  if (window._coastUpdaters && (frameNo = (frameNo + 1) % 8) === 0) for (const f of window._coastUpdaters) f(camera);
  
  // Check HR staleness: show "--" after 5s, hide after 30s
  if (lastHrUpdate > 0) {
    const hrAge = Date.now() - lastHrUpdate;
    if (hrAge > 5000 && hud.hrBpm.textContent !== '--') {
      hud.hrBpm.textContent = '--';
      if (!hrHideTimer) {
        hrHideTimer = setTimeout(() => {
          hud.hrField.style.display = 'none';
          hrHideTimer = null;
          lastHrUpdate = 0;
        }, 30000);
      }
    }
  }
  
  if (!window._skipRender) renderer.render(scene, camera); // debug (headless sims): skip drawing
  if (ridePhotos) {
    ridePhotos.afterRender({
      distanceM,
      live: !!(rideStarted && track && !homeIntro && !homeArrival),
    });
  }
  
  // Update FPS counter if visible
  fpsCounter.update();
  
  if (!window._manualTick) requestAnimationFrame(() => tick());
}
window.veloStep = (dt) => { clock.getDelta(); tick(dt); };


function planRidePhotos() {
  if (!track) return;
  const extras = [];
  const fin = window._finishChalet;
  if (fin && Number.isFinite(fin.x)) extras.push({ kind: 'chalet', x: fin.x, z: fin.z, label: 'Finish chalet' });
  ridePhotos.plan({
    track,
    signs: villageSigns,
    ign: routeTerrain?.ign || null,
    origin: track.origin,
    wetDist: routeTerrain?.water?.wetDist || null,
    crossings: routeTerrain?.water?.stats?.crossings || [],
    scenicAt: scenicFn(),
    extras,
  });
}

// --- Téléportation depuis la mini-map : projection sur le segment le plus proche ---
// Parcours aller-retour : parmi les projections quasi aussi proches (±25 m), on garde la plus proche de la distance actuelle.
function teleportTo(wx, wz) {
  if (!track) return;
  const { pts, cum } = track;
  const cands = [];
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i], B = pts[i + 1], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((wx - A.x) * dx + (wz - A.z) * dz) / L2));
    const d = Math.hypot(wx - (A.x + t * dx), wz - (A.z + t * dz));
    cands.push([d, cum[i] + t * (cum[i + 1] - cum[i])]);
    if (d < best) best = d;
  }
  let target = 0, gap = Infinity;
  for (const [d, dist] of cands) if (d <= best + 25 && Math.abs(dist - distanceM) < gap) { gap = Math.abs(dist - distanceM); target = dist; }
  distanceM = target;
  const sm = sampleTrack(track, distanceM); // caméra replacée immédiatement (pas de long travelling)
  camPos.set(sm.pos.x - sm.dir.x * CHASE_BACK, sm.pos.y + CHASE_UP, sm.pos.z - sm.dir.z * CHASE_BACK);
  console.log(`Téléportation : ${(distanceM / 1000).toFixed(2)} km (à ${best.toFixed(0)} m du clic)`);
}

// Debug console : veloTeleportKm(12.5)
window.veloTeleportKm = (km) => { if (!track) return; const sm = sampleTrack(track, km * 1000); teleportTo(sm.pos.x, sm.pos.z); };
// Debug seek by ridden distance. Needed on the Croisic loop, where a map click can snap to the other leg.
window.veloSeekKm = (km) => {
  if (!track) return 0;
  distanceM = Math.max(0, Math.min(track.length - 0.05, km * 1000));
  const sm = sampleTrack(track, distanceM);
  camPos.set(sm.pos.x - sm.dir.x * CHASE_BACK, sm.pos.y + CHASE_UP, sm.pos.z - sm.dir.z * CHASE_BACK);
  return distanceM;
};
window.veloGetDistance = () => distanceM;
window.veloViewFinishChalet = (distance = 20) => {
  const f = window._finishChalet;
  if (!f) return false;
  const fx = Math.sin(f.rot), fz = Math.cos(f.rot);
  window._cameraOverride = {
    x: f.x + fx * distance,
    y: f.y + 5.2,
    z: f.z + fz * distance,
    lx: f.x, ly: f.y + 3.8, lz: f.z
  };
  return true;
};
window.veloClearView = () => { window._cameraOverride = null; };
window.veloOverhead = (height = 35) => {
  if (!track) return false;
  const sm = sampleTrack(track, distanceM);
  window._cameraOverride = {
    x: sm.pos.x - sm.dir.x * 4,
    y: sm.pos.y + height,
    z: sm.pos.z - sm.dir.z * 4,
    lx: sm.pos.x + sm.dir.x * 10,
    ly: sm.pos.y,
    lz: sm.pos.z + sm.dir.z * 10
  };
  return true;
};
window.veloSideView = (height = 2.4, dist = 16, sign = 1) => {
  if (!track) return false;
  const sm = sampleTrack(track, distanceM);
  const nx = -sm.dir.z * sign, nz = sm.dir.x * sign;
  window._cameraOverride = {
    x: sm.pos.x + nx * dist - sm.dir.x * 3,
    y: sm.pos.y + height,
    z: sm.pos.z + nz * dist - sm.dir.z * 3,
    lx: sm.pos.x, ly: sm.pos.y + 0.4, lz: sm.pos.z
  };
  return true;
};


// --- Chargement GPX (appelé après sélection de route) ---
function openLoadProgress() {
  let el = document.getElementById('load-progress');
  if (!el) {
    el = document.createElement('div');
    el.id = 'load-progress';
    el.innerHTML = '<div style="width:min(420px,86vw);text-align:center;color:#fff;font:16px/1.4 system-ui,sans-serif">'
      + '<div class="lp-label" style="margin-bottom:12px;opacity:.95">Loading route…</div>'
      + '<div style="height:8px;background:rgba(255,255,255,.15);border-radius:8px;overflow:hidden">'
      + '<div class="lp-bar" style="height:100%;width:4%;background:#3da9fc;transition:width .2s"></div></div></div>';
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '80', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(8,12,18,.78)' });
    document.body.appendChild(el);
  }
  el.style.display = 'flex';
  return (label, pct) => {
    const lab = el.querySelector('.lp-label'), bar = el.querySelector('.lp-bar');
    if (lab) lab.textContent = label;
    if (bar) bar.style.width = Math.round(Math.max(0, Math.min(1, pct)) * 100) + '%';
    return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  };
}
function closeLoadProgress() {
  const el = document.getElementById('load-progress');
  if (el) el.style.display = 'none';
}

function loadRoute() {
  const route = ROUTES[selectedRoute];
  const progress = openLoadProgress();
  progress('Loading map data…', 0.05);
  Promise.all([
    fetch(route.gpx).then((r) => { if (!r.ok) throw new Error(`GPX HTTP ${r.status}`); return r.text(); }),
    fetch(route.dem.meta).then((r) => r.json()),
    fetch(route.dem.bin).then((r) => r.arrayBuffer()),
  ])
    .then(async ([txt, demMeta, demBuf]) => {
      const dem = { meta: demMeta, data: new Int16Array(demBuf) };
      const _pt = (n, a) => { const t0 = performance.now(); const r = a(); console.log('PHASE', n, (performance.now() - t0).toFixed(0) + 'ms'); return r; };
      const _pta = async (n, a) => { const t0 = performance.now(); const r = await a(); console.log('PHASE', n, (performance.now() - t0).toFixed(0) + 'ms'); return r; };
      const tLoad = performance.now();
      await progress('Loading landscape…', 0.12);
      const extra = route.preload ? await _pta('preload', () => route.preload(demMeta)) : null;
      await progress('Building the track…', 0.2);
      track = _pt('parse+buildTrack', () => buildTrack(parseGpx(txt), route.maxPts || 1200, route.trackOpts || {}));
      if (selectedRoute === 'normandy') track = extendTrackAlongCheminDuLys(track);
      if (selectedRoute === 'croisic') track = extendTrackToPornichetHouse(track);
      console.log(`GPX ${selectedRoute}: ${track.rawCount} raw pts → ${track.pts.length} pts, ${(track.length / 1000).toFixed(2)} km`);
      
      // Setup lighting based on quality and route type
      const preset = graphicsSettings.getPreset();
      const lighting = setupLighting(scene, renderer, preset.skyType, selectedRoute);
      sun = lighting.sun;
      sunDirection = lighting.sunDirection;
      
      // CRITICAL: Call route-specific atmosphere setup FIRST (sky dome, clouds, fog)
      // This must run before any other fog setup so the route's blue fog isn't overwritten
      if (route.setupAtmosphere) _pt('atmosphere', () => route.setupAtmosphere(scene, renderer, sun, sunDirection));
      
      // Update camera far plane
      camera.far = Math.max(graphicsSettings.getCameraFar(), route.cameraFar || 0);
      camera.updateProjectionMatrix();
      
      // Use procedural terrain (v0.5.11 style - correct relief proportions)
      await progress('Building the terrain…', 0.3);
      const terrain = _pt('terrain', () => route.setupTerrain(scene, track, dem, extra));
      if (terrain.seaMat) seaMat = terrain.seaMat;
      
      await progress('Laying the road…', 0.42);
      if (route.roadStyle === 'coast') _pt('coast-road', () => buildCoastRoad(scene, track, 4, terrain));
      else _pt('road', () => buildRoad(scene, roadTrackFor(track), 4, terrain, false, route.roadStyle || 'classic'));
      if (selectedRoute === 'normandy') _pt('chemin-du-lys', () => addCheminDuLysLane(scene, track, terrain));
      groundAt = terrain.heightAt;
      routeTerrain = terrain;
      
      // Create minimap (works with real or procedural terrain)
      const classifyFn = terrain.classify || (() => 'flat');
      updateMinimap = createMinimap(track, 200, classifyFn, teleportTo, route.zoneColors);
      minimapCanvas = updateMinimap.canvas; // Store reference for show/hide
      registerMinimap(minimapCanvas); // phone layout (v0.5.59)
      
      // Hide minimap in workout modes (to avoid overlap with power indicators)
      if (selectedMode !== 'free') {
        minimapCanvas.style.display = 'none';
        minimapCanvas.classList.add('workout-hidden'); registerMinimap(minimapCanvas);
        console.log('Minimap hidden: workout mode active');
      }
      
      // Only add procedural decor if NOT using real terrain
      if (!route.realTerrain) {
        await _pta('decor', () => Promise.resolve(route.setupDecor(scene, track, terrain, progress)));
        console.log('PHASE load-total', (performance.now() - tLoad).toFixed(0) + 'ms');
      } else {
        console.log('Skipping procedural decor (real terrain active)');
      }
      if (renderer.compileAsync) {
        await progress('Preparing graphics…', 0.95);
        const tC = performance.now();
        try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compileAsync', e); }
        console.log('PHASE compileAsync', (performance.now() - tC).toFixed(0) + 'ms');
      }
      closeLoadProgress();
      
      // Load and place village signs
      const villageFile = route.villages || (selectedRoute === 'normandy' ? '/normandy-villages.json' : '/villard-villages.json');
      console.log(`Loading village data from: ${villageFile}`);
      fetch(villageFile)
        .then(res => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then(villagesData => {
          console.log(`Village data loaded: ${villagesData.length} entries`);
          const beforeSigns = new Set(scene.children);
          villageSigns = placeVillageSigns(scene, track, villagesData, terrain.heightAt, { compact: selectedRoute === 'villard' });
          if (route.cullSigns) {   // perf (côte) : panneaux masqués au-delà de 400 m
            const added = scene.children.filter((c) => !beforeSigns.has(c));
            (window._coastUpdaters = window._coastUpdaters || []).push((cam) => { for (const g of added) g.visible = Math.hypot(g.position.x - cam.position.x, g.position.z - cam.position.z) < 400; });
          }
          console.log(`Placed ${villageSigns.length} village signs`);
          resetSignAnnouncements(villageSigns);
          planRidePhotos();
        })
        .catch(err => console.error('Village signs not loaded:', err));
      
      const s = sampleTrack(track, 0);
      camPos.set(s.pos.x - s.dir.x * CHASE_BACK, s.pos.y + CHASE_UP, s.pos.z - s.dir.z * CHASE_BACK);
      rideCameras.reset();
      if (peloton) peloton.dispose();
      peloton = pelotonSettings.count > 0 ? createPeloton({ scene, sampleTrack, groundAt, getFtp: () => FTP_W, settings: pelotonSettings }) : null;
      resetDraftHud();
      if (peloton) { peloton.reset(track, distanceM, route.loop !== false); console.log('Group ride:', pelotonSettings.count, 'riders,', pelotonSettings.pace); }
      if (localStorage.getItem('vv.debug') === '1') window.veloPeloton = peloton;
      window._routeReady = true;
      planRidePhotos();
      
      // Start workout if selected (after the start-house intro when there is one)
      const startWorkout = () => { if (currentWorkout) {
        console.log('Starting workout:', currentWorkout.name);
        workoutStartTime = performance.now();
        resetFtpTestHistory();
        resetCoachingTimer(); // Initialize coaching message timing
        startERGMode().then(success => {
          if (success) {
            console.log('ERG mode activated');
          } else {
            console.warn('ERG mode failed to start');
          }
        });
        drawWorkoutProfileStatic();
      } };
      if (terrain.home) {
        window.veloHome = terrain.home;
        homeFinish = terrain.home.finishDist != null
          ? { d: terrain.home.finishDist, e: 0 }
          : homeFinishDistance(terrain.home, track, sampleTrack);
        console.log('Arrival: finish at', homeFinish.d.toFixed(0), 'm');
        window.veloArrive = () => { distanceM = homeFinish.d - 0.5; rideStarted = true; startHomeArrival(); return homeArrival; }; // debug hook
        if (terrain.home.hasIntro !== false && !window._noIntro) {
          // nothing of the ride counts before the intro ends (the frames rendered while loading included)
          const resetRide = () => { rideStartTime = 0; distanceM = 0; physV = 0; Object.assign(S, structuredClone(S_INIT)); S.t0 = Date.now(); ridePhotos.resetCaptures(); resetDraftHud(); };
          resetRide();
          homeIntro = createIntro({ home: terrain.home, track, camera, sampleTrack, groundAt, duration: 15, keep: renderer.domElement,
            onDone: () => { homeIntro = null; resetRide(); rideCameras.reset(); startWorkout(); } });
          window.veloIntro = homeIntro; // debug hook (screenshots): .paused / .t / .skip()
        } else {
          startWorkout();
        }
      } else startWorkout();
    })
    .catch((e) => { console.error('GPX', e); closeLoadProgress(); hud.source.textContent = 'GPX not found'; });
}

// Draw workout profile bar chart (static background)
function drawWorkoutProfileStatic() {
  if (!currentWorkout) return;
  
  const canvas = document.getElementById('workout-profile');
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  const profile = getWorkoutProfile(currentWorkout, FTP_W);
  
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  
  const totalDuration = currentWorkout.totalDuration;
  let x = 0;
  
  profile.forEach(interval => {
    const w = (interval.duration / totalDuration) * width;
    if (interval.startColor && interval.endColor && interval.startColor !== interval.endColor) {
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, interval.startColor);
      grad.addColorStop(1, interval.endColor);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = interval.color;
    }
    ctx.fillRect(x, 0, w, height);
    x += w;
  });
  
  // Compact legend: only the power zones present in this workout
  const legendDiv = document.getElementById('workout-legend');
  if (legendDiv) {
    const items = getWorkoutLegendZones(currentWorkout, FTP_W).map(z =>
      `<span style="display:inline-flex;align-items:center;margin:2px 8px 2px 0;white-space:nowrap"><span style="display:inline-block;width:10px;height:10px;background:${z.color};border-radius:2px;margin-right:4px"></span>${z.z} ${z.name}</span>`
    );
    legendDiv.innerHTML = items.join('');
  }
}

// Draw progress marker on workout profile
function drawWorkoutProfile(elapsed) {
  if (!currentWorkout) return;
  
  const canvas = document.getElementById('workout-profile');
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  
  // Redraw static profile
  drawWorkoutProfileStatic();
  
  // Draw progress line
  const progress = elapsed / currentWorkout.totalDuration;
  const x = progress * width;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, height);
  ctx.stroke();
}

// Show coaching message with auto-fade
let coachingTimeout = null;
function showCoachingMessage(message, isCountdown = false) {
  const banner = document.getElementById('coaching-message');
  if (!banner) return;
  
  // Clear any existing timeout
  if (coachingTimeout) {
    clearTimeout(coachingTimeout);
    coachingTimeout = null;
  }
  
  // Remove fade classes
  banner.classList.remove('fade-out', 'fade-in');
  
  // Set message and show
  banner.textContent = message;
  banner.style.visibility = 'visible';
  banner.style.opacity = '1';
  
  // Trigger fade-in animation
  setTimeout(() => {
    banner.classList.add('fade-in');
  }, 10);
  
  // Auto-fade after delay (shorter for countdown messages)
  const duration = isCountdown ? 2000 : 4000;
  coachingTimeout = setTimeout(() => {
    banner.classList.remove('fade-in');
    banner.classList.add('fade-out');
    setTimeout(() => {
      banner.style.visibility = 'hidden';
      banner.style.opacity = '0';
      banner.classList.remove('fade-out');
    }, 500); // Match animation duration
  }, duration);
}

// Show FTP test confirmation dialog
function showFTPTestConfirm() {
  document.getElementById('ftp-test-confirm-modal').style.display = 'flex';
}

// Hide FTP test confirmation dialog
function hideFTPTestConfirm() {
  document.getElementById('ftp-test-confirm-modal').style.display = 'none';
}

function resetFtpTestHistory() {
  powerHistory = [];
  cadenceHistory = [];
  ftpTestSamples = [];
  ftpLastSampleSecond = -1;
  ftpTestConfirmShown = false;
  ftpTestRecoveryTarget = 0;
  proposedFtpW = null;
}

function recordFtpTestSample(elapsed) {
  const second = Math.floor(Math.max(0, elapsed));
  if (second <= ftpLastSampleSecond) return;
  const watts = Number(state.watts) || 0;
  for (let s = ftpLastSampleSecond + 1; s <= second; s++) ftpTestSamples.push(watts);
  ftpLastSampleSecond = second;
}

function finishFtpTest(elapsed) {
  if (elapsed != null) recordFtpTestSample(elapsed);
  const estimatedFTP = calculateEstimatedFTP(ftpTestSamples);
  const peak1MinPower = calculateBestMinutePower(ftpTestSamples);
  currentWorkout = null;
  workoutStartTime = 0;
  hideFTPTestConfirm();
  showFTPResults(estimatedFTP, peak1MinPower);
}

// Show FTP test results screen. Does not write FTP.
function showFTPResults(estimatedFTP, peak1MinPower) {
  const oldFTP = FTP_W;
  const hasProposal = Number.isFinite(estimatedFTP);
  proposedFtpW = hasProposal ? estimatedFTP : null;

  const tooShort = document.getElementById('ftp-too-short-msg');
  const proposalBlock = document.getElementById('ftp-proposal-block');
  const saveBtn = document.getElementById('ftp-save-btn');
  document.getElementById('ftp-old-value').textContent = `${oldFTP}W`;

  if (hasProposal) {
    const diff = estimatedFTP - oldFTP;
    const diffSign = diff > 0 ? '+' : '';
    document.getElementById('ftp-new-value').textContent = `${estimatedFTP}W`;
    document.getElementById('ftp-diff-value').textContent = `${diffSign}${diff}W`;
    document.getElementById('ftp-diff-value').style.color = diff > 0 ? '#27ae60' : diff < 0 ? '#e74c3c' : '#95a5a6';
    document.getElementById('ftp-peak-value').textContent = peak1MinPower == null ? '—' : `${peak1MinPower}W`;
    if (tooShort) tooShort.style.display = 'none';
    if (proposalBlock) proposalBlock.style.display = '';
    if (saveBtn) saveBtn.style.display = '';
    let message = `Test complete! Estimated FTP: ${estimatedFTP}W`;
    if (diff > 0) message = `🎉 Great job! New FTP: ${estimatedFTP}W (+${diff}W improvement!)`;
    else if (diff < 0) message = `FTP estimated at ${estimatedFTP}W (${diff}W from previous)`;
    showCoachingMessage(message, false);
  } else {
    document.getElementById('ftp-new-value').textContent = '—';
    document.getElementById('ftp-diff-value').textContent = '—';
    document.getElementById('ftp-diff-value').style.color = '#95a5a6';
    document.getElementById('ftp-peak-value').textContent = '—';
    if (tooShort) tooShort.style.display = 'block';
    if (proposalBlock) proposalBlock.style.display = 'none';
    if (saveBtn) saveBtn.style.display = 'none';
    showCoachingMessage('Test too short — keeping current FTP', false);
  }

  document.getElementById('ftp-results-modal').style.display = 'flex';
  stopERGMode();
  document.getElementById('workout-hud').style.display = 'none';
  pauseRideClock();
}

// FTP Test Confirmation dialog button handlers
const ftpTestEndBtn = document.getElementById('ftp-test-end-btn');
const ftpTestContinueBtn = document.getElementById('ftp-test-continue-btn');

if (ftpTestEndBtn) {
  ftpTestEndBtn.onclick = () => {
    hideFTPTestConfirm();
    const elapsed = workoutStartTime > 0 ? (performance.now() - workoutStartTime) / 1000 : 0;
    finishFtpTest(elapsed);
  };
}

if (ftpTestContinueBtn) {
  ftpTestContinueBtn.onclick = () => {
    hideFTPTestConfirm();
    // Re-arm the prompt for next time power drops
    ftpTestConfirmShown = false;
    // Resume ERG target
    if (ftpTestRecoveryTarget > 0) {
      sensors.setTargetPower(ftpTestRecoveryTarget);
    }
    showCoachingMessage('Test resumed — keep pushing!', false);
  };
}

// FTP Results modal button handlers
const ftpSaveBtn = document.getElementById('ftp-save-btn');
const ftpKeepBtn = document.getElementById('ftp-keep-btn');

if (ftpSaveBtn) {
  ftpSaveBtn.onclick = () => {
    if (!Number.isFinite(proposedFtpW)) return;
    FTP_W = proposedFtpW;
    localStorage.setItem(FTP_KEY, String(FTP_W));
    document.getElementById('ftp').textContent = FTP_W;
    document.getElementById('ftp-results-modal').style.display = 'none';
    showCoachingMessage(`✓ FTP saved: ${FTP_W}W`, false);
    currentWorkout = null;
    openRideSummaryAfterFtpChoice();
  };
}

if (ftpKeepBtn) {
  ftpKeepBtn.onclick = () => {
    document.getElementById('ftp-results-modal').style.display = 'none';
    showCoachingMessage('FTP unchanged - keeping current value', false);
    currentWorkout = null;
    openRideSummaryAfterFtpChoice();
  };
}

// Stop test button handler
const stopTestBtn = document.getElementById('stop-test-btn');
if (stopTestBtn) {
  stopTestBtn.onclick = () => {
    if (currentWorkout && currentWorkout.isTest) {
      const elapsed = workoutStartTime > 0 ? (performance.now() - workoutStartTime) / 1000 : 0;
      finishFtpTest(elapsed);
    }
  };
}

tick();
