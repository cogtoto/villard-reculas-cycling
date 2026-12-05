import { version as APP_VERSION } from './package.json';
// Export de la sortie au format TCX (Garmin Connect / Strava : puissance, cadence, vitesse, altitude, GPS).
import { Capacitor } from '@capacitor/core';
export { recentHeartRate, HR_MAX_AGE_MS, telemetryFromCompanion, applyTelemetryToGameState } from './hr-telemetry.js';

const R = 6371000;
export function toLatLon(origin, x, z) {
  const k = Math.cos((origin.lat0 * Math.PI) / 180);
  return [origin.lat0 - (z / R) * 180 / Math.PI, origin.lon0 + (x / (R * k)) * 180 / Math.PI];
}

// samples : [{ t (ms epoch), lat, lon, alt, dist (m), w, cad, v (m/s), hr? (bpm) }]
export function buildTcx(samples, { name = 'Velo Virtuel ride', version = APP_VERSION } = {}) {
  const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
  const s0 = samples[0], sN = samples[samples.length - 1];
  const secs = (sN.t - s0.t) / 1000, avgW = samples.reduce((a, s) => a + s.w, 0) / samples.length;
  const maxV = Math.max(...samples.map((s) => s.v));
  const cads = samples.filter((s) => s.cad > 0), avgCad = cads.length ? Math.round(cads.reduce((a, s) => a + s.cad, 0) / cads.length) : 0;
  const kcal = Math.round(avgW * secs / 1000 / 0.24 / 4.184); // ≈ kJ mécaniques
  
  // Parse version string (e.g., "0.5.13" -> major=0, minor=5, build=13)
  const vParts = version.split('.').map(Number);
  const vMajor = vParts[0] || 0, vMinor = vParts[1] || 5, vBuildMajor = vParts[2] || 0;
  
  const hrs = samples.map((s) => Number(s.hr)).filter((n) => Number.isFinite(n) && n > 0);
  const avgHr = hrs.length ? Math.round(hrs.reduce((a, n) => a + n, 0) / hrs.length) : 0;
  const maxHr = hrs.length ? Math.round(Math.max(...hrs)) : 0;
  const hrTag = (tag, bpm) => `<${tag}><Value>${Math.round(bpm)}</Value></${tag}>`;

  // Trackpoint: Time, Position, AltitudeMeters, DistanceMeters, HeartRateBpm?, Cadence?, SensorState?, Extensions
  const tp = samples.map((s) => {
    const hr = Number(s.hr);
    const hrEl = (Number.isFinite(hr) && hr > 0) ? hrTag('HeartRateBpm', hr) : '';
    const cadEl = s.cad > 0 ? `<Cadence>${Math.round(s.cad)}</Cadence>` : '';
    return `<Trackpoint><Time>${iso(s.t)}</Time><Position><LatitudeDegrees>${s.lat.toFixed(7)}</LatitudeDegrees><LongitudeDegrees>${s.lon.toFixed(7)}</LongitudeDegrees></Position><AltitudeMeters>${s.alt.toFixed(1)}</AltitudeMeters><DistanceMeters>${s.dist.toFixed(1)}</DistanceMeters>${hrEl}${cadEl}<Extensions><ns3:TPX><ns3:Speed>${s.v.toFixed(2)}</ns3:Speed><ns3:Watts>${Math.round(s.w)}</ns3:Watts></ns3:TPX></Extensions></Trackpoint>`;
  }).join('\n');

  // Lap: TotalTimeSeconds, DistanceMeters, MaximumSpeed, Calories, AverageHeartRateBpm?, MaximumHeartRateBpm?, Intensity, Cadence?, TriggerMethod, Track, Notes?, Extensions
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<Activities><Activity Sport="Biking"><Id>${iso(s0.t)}</Id>
<Lap StartTime="${iso(s0.t)}">
<TotalTimeSeconds>${secs.toFixed(0)}</TotalTimeSeconds>
<DistanceMeters>${sN.dist.toFixed(1)}</DistanceMeters>
<MaximumSpeed>${maxV.toFixed(2)}</MaximumSpeed>
<Calories>${kcal}</Calories>${avgHr ? `
<AverageHeartRateBpm><Value>${avgHr}</Value></AverageHeartRateBpm>
<MaximumHeartRateBpm><Value>${maxHr}</Value></MaximumHeartRateBpm>` : ''}
<Intensity>Active</Intensity>${avgCad ? `
<Cadence>${avgCad}</Cadence>` : ''}
<TriggerMethod>Manual</TriggerMethod>
<Track>
${tp}
</Track>
<Extensions><ns3:LX><ns3:AvgWatts>${Math.round(avgW)}</ns3:AvgWatts></ns3:LX></Extensions>
</Lap>
<Notes>${name} (virtual ride)</Notes>
</Activity></Activities>
<Author xsi:type="Application_t">
<Name>Velo Virtuel</Name>
<Build>
<Version>
<VersionMajor>${vMajor}</VersionMajor>
<VersionMinor>${vMinor}</VersionMinor>
<BuildMajor>${vBuildMajor}</BuildMajor>
<BuildMinor>0</BuildMinor>
</Version>
</Build>
<LangID>en</LangID>
<PartNumber>000-00000-00</PartNumber>
</Author>
</TrainingCenterDatabase>
`;
}

// Immediate <a download> click. Used so a second file can be scheduled with setTimeout
// from the same user-gesture turn (Chromium/Firefox otherwise block the follow-up).
export function triggerBrowserDownload(filename, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
  return 'downloaded';
}

// Navigateur : téléchargement ; Android : fichier en cache + feuille de partage + copie visible dans Downloads
export async function saveFile(filename, text) {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    
    // Write to cache for sharing
    const r = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    
    // Also save a visible copy in public Downloads/VeloVirtuel/ folder
    let downloadPath = null;
    try {
      // Create VeloVirtuel subfolder in Downloads if it doesn't exist
      const folderPath = 'VeloVirtuel';
      try {
        await Filesystem.mkdir({ path: folderPath, directory: Directory.Documents, recursive: true });
      } catch (e) {
        // Folder may already exist, continue
      }
      
      // Write file to Downloads/VeloVirtuel/
      const publicPath = `${folderPath}/${filename}`;
      await Filesystem.writeFile({ 
        path: publicPath, 
        data: text, 
        directory: Directory.Documents, 
        encoding: Encoding.UTF8 
      });
      
      // Get the full URI for display
      const fileInfo = await Filesystem.getUri({ path: publicPath, directory: Directory.Documents });
      downloadPath = fileInfo.uri;
      
      console.log('TCX saved to Downloads:', downloadPath);
    } catch (e) {
      console.warn('Failed to save to Downloads folder:', e);
      // Continue with share even if Downloads save failed
    }
    
    // Open share sheet
    await Share.share({ 
      title: 'Ride for Garmin', 
      text: 'Import this TCX file into Garmin Connect', 
      url: r.uri, 
      dialogTitle: 'Send ride to…' 
    });
    
    return downloadPath ? `Saved to Documents/VeloVirtuel/${filename}` : 'shared';
  }
  return triggerBrowserDownload(filename, text, 'application/vnd.garmin.tcx+xml');
}

async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const chunk = 0x8000;
  let s = '';
  for (let i = 0; i < buf.length; i += chunk) {
    s += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
  }
  return btoa(s);
}

// Same download path as saveFile, for JPEG ride photos (and any other binary).
// On Android the photos are written next to the TCX; the share sheet stays on the TCX.
export async function saveBlob(filename, blob) {
  const mime = blob.type || 'application/octet-stream';
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const data = await blobToBase64(blob);
    await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
    try {
      try { await Filesystem.mkdir({ path: 'VeloVirtuel', directory: Directory.Documents, recursive: true }); } catch {}
      await Filesystem.writeFile({ path: `VeloVirtuel/${filename}`, data, directory: Directory.Documents });
      return `Saved to Documents/VeloVirtuel/${filename}`;
    } catch (e) {
      console.warn('Failed to save blob to Downloads folder:', e);
      return 'cached';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
  return 'downloaded';
}
