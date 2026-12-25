# Virtual Cycling — Villard-Reculas & Normandy

3D virtual cycling app that runs in the browser and connects to your home trainer via Bluetooth. Ride through realistic terrain with physics-based simulation.

## Routes

Choose between two real GPS routes:

### 1. Villard-Reculas (Oisans, Alps)
- **Type**: Mountain climb, Barrage du Verney (Allemond) to Villard-Reculas
- **Distance**: 10.9 km
- **Elevation**: 777–1495 m (721 m of climbing)
- **Scenery**: Alpine chalets, fir forests, snow-capped peaks, finish chalet in the village

### 2. Normandy Countryside – Grand-Camp (Eure)
- **Type**: Rolling countryside
- **Distance**: ~21 km  
- **Elevation**: 120–185 m (~147 m gain)
- **Scenery**: Bocage landscape, half-timbered houses, apple orchards, grazing cows

## Play

1. **Open the game** in Chrome or Edge: [https://velo.cogtoto.dev/](https://velo.cogtoto.dev/)
2. **Enter your FTP** (Functional Threshold Power)
3. **Choose your route** (Villard-Reculas or Normandy)
4. **Connect your HomeTrainer** via Bluetooth (supports FTMS, Cycling Power, and Cadence/Speed sensors), or use the companion app to relay sensors from your phone
5. **Use +/− buttons** to shift gears during your ride
6. **Press Stop** when finished to see your ride summary

Web app: [https://velo.cogtoto.dev/](https://velo.cogtoto.dev/). Companion app: see `companion/`.

## Features

- **Two real GPS routes** with accurate terrain from AWS DEM tiles
- **Route-specific scenery**: Alpine or Normandy countryside
- **Bluetooth connectivity** for home trainers (FTMS, Cycling Power, Cadence/Speed)
- **Physics-based cycling** with realistic gradients and inertia
- **FTP-based power zones** (Coggan 7-zone model)
- **Virtual gear shifting** (+/− buttons adjust trainer resistance)
- **Interactive minimap** with terrain classification
- **Ride statistics**: time, distance, speed, climbing, power, cadence, normalized power
- **TCX export** for Garmin/Strava upload

## Development

```bash
npm install
npm run dev          # Development server
npm run build        # Production build
```

Companion app: see `companion/README.md`.

## Credits

- Terrain data: AWS Terrain Tiles (Terrarium RGB, z13)
- Routes: Real Strava GPX recordings
- Web app built with Three.js and Vite
