// BLE Heart Rate sensor — standard HR Service 0x180D
import { BleClient, ScanMode } from '@capacitor-community/bluetooth-le';
import { addScanListener, removeScanListener, hasService, withGattLock, sleep } from './ble-scan.js';

export const HR_SERVICE = '0000180d-0000-1000-8000-00805f9b34fb';
export const HR_MEASUREMENT = '00002a37-0000-1000-8000-00805f9b34fb';

// Many straps do not put 0x180D in the advertisement, so the scan must not
// filter on that service UUID. optionalServices is for the Web Bluetooth picker.
export const HR_SCAN_OPTIONS = {
  optionalServices: [HR_SERVICE],
  // Duplicates on: the name often arrives only in a later scan-response packet.
  allowDuplicates: true,
  scanMode: ScanMode.SCAN_MODE_LOW_LATENCY,
};

export const HR_SCAN_DURATION_MS = 30000;
export const HR_DEFAULT_LABEL = 'Heart-rate sensor';
export const HR_STORAGE_KEY = 'vv.hrDevice';

/** Parse the saved HR device: JSON {deviceId,name} or a legacy plain name string. */
export function parseSavedHrDevice(raw) {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (o && typeof o === 'object' && o.deviceId) return { deviceId: String(o.deviceId), name: String(o.name || '') };
  } catch { /* legacy plain string */ }
  return { deviceId: null, name: String(raw) };
}

export function serializeHrDevice(dev) {
  return JSON.stringify({ deviceId: dev.deviceId, name: dev.name || '' });
}

/**
 * Turn a scan result into a candidate HR device, or null.
 * Accepts named devices and unnamed ones that advertise 0x180D.
 */
export function hrCandidateFromScan(result) {
  const dev = result?.device;
  if (!dev?.deviceId) return null;
  const name = (result.localName && String(result.localName).trim()) || displayName(dev);
  if (name) return { deviceId: dev.deviceId, name };
  if (hasService(result.uuids, '180d')) return { deviceId: dev.deviceId, name: HR_DEFAULT_LABEL };
  return null;
}

/**
 * Normalize a notification payload to a DataView that respects byteOffset.
 * Capacitor may pass a DataView or TypedArray that is a slice of a larger buffer.
 */
export function toHrDataView(value) {
  if (!value) return null;
  if (value instanceof DataView) return value;
  if (value.buffer instanceof ArrayBuffer) {
    const offset = Number.isInteger(value.byteOffset) ? value.byteOffset : 0;
    const length = Number.isInteger(value.byteLength) ? value.byteLength : (value.buffer.byteLength - offset);
    return new DataView(value.buffer, offset, length);
  }
  return null;
}

/**
 * Parse Heart Rate Measurement characteristic (0x2A37)
 * Spec: https://www.bluetooth.com/specifications/specs/heart-rate-service-1-0/
 *
 * Byte 0: Flags
 *   bit 0: 0=uint8 HR, 1=uint16 HR
 *   bit 1-2: Sensor Contact Status
 *   bit 3: Energy Expended Status
 *   bit 4: RR-Interval
 *
 * Returns: { bpm: number, contactDetected: boolean } or null if invalid
 */
export function parseHrMeasurement(dataView) {
  const dv = (dataView instanceof DataView) ? dataView : toHrDataView(dataView);
  if (!dv || dv.byteLength < 2) return null;

  const flags = dv.getUint8(0);
  const hrValueFormat = flags & 0x01; // 0 = UINT8, 1 = UINT16

  let bpm;
  if (hrValueFormat === 0) {
    bpm = dv.getUint8(1);
  } else {
    if (dv.byteLength < 3) return null;
    bpm = dv.getUint16(1, true); // little-endian
  }

  const contactStatus = (flags >> 1) & 0x03;
  const contactDetected = contactStatus === 0x03; // 11 = contact detected

  if (bpm < 30 || bpm > 250) return null;

  return { bpm, contactDetected };
}

export function classifyBleError(err) {
  const raw = String(err?.message || err || '').trim() || 'Unknown Bluetooth error';
  const s = raw.toLowerCase();
  if (err?.code === 'permission' || /permission denied|permission/.test(s)) {
    return {
      code: 'permission',
      message: 'Permission denied. In Android settings, allow Nearby devices and Location for Velo Companion (Settings → Apps → Velo Companion → Permissions), then try again.',
      settingsLabel: 'Open app settings',
    };
  }
  if (err?.code === 'bluetooth-off' || /bluetooth is off|ble is not available|requestenable failed|enable failed|bt-off|not enabled/.test(s)) {
    return {
      code: 'bluetooth-off',
      message: 'Bluetooth is off. Turn Bluetooth on and try again.',
      settingsLabel: 'Turn Bluetooth on',
    };
  }
  if (err?.code === 'location-off' || /location is off|location must be|location services/.test(s)) {
    return {
      code: 'location-off',
      message: 'Location is off. On Xiaomi / MIUI (Android 12), Location must be turned on to find Bluetooth heart-rate sensors, even if the app does not use GPS. Turn Location on and try again.',
      settingsLabel: 'Turn Location on',
    };
  }
  if (/hr service not found|no heart rate service/.test(s)) {
    return {
      code: 'not-hr',
      message: 'This device has no Heart Rate service. Pick a heart-rate strap, and disconnect it from any watch or other app first.',
      settingsLabel: null,
    };
  }
  if (/no device found|no heart-rate sensor found|no sensors found/.test(s)) {
    return {
      code: 'none-found',
      message: 'No heart-rate sensor found. Check that Nearby devices and Location are allowed, Location is turned on (required on Xiaomi / MIUI), the strap is on and close, and it is not already connected to a watch or another app.',
      settingsLabel: null,
    };
  }
  return { code: 'other', message: raw, settingsLabel: null };
}

export function deviceKey(dev) {
  return String(dev?.deviceId || '').toLowerCase();
}

export function displayName(dev) {
  return (dev?.name && String(dev.name).trim()) || '';
}

export function isNamedDevice(dev) {
  return displayName(dev).length > 0;
}

/**
 * Merge already-connected, bonded/paired, and scan results.
 * Connected and bonded devices are always listed (even without a name).
 * Scan hits are listed only when they advertise a name.
 */
export function mergeHrCandidates({ connected = [], bonded = [], scanned = [] } = {}) {
  const map = new Map();
  const add = (dev, source) => {
    if (!dev || !deviceKey(dev)) return;
    const key = deviceKey(dev);
    const prev = map.get(key);
    const sources = new Set(prev?.sources || []);
    sources.add(source);
    map.set(key, {
      deviceId: dev.deviceId,
      name: displayName(dev) || prev?.name || '',
      sources: [...sources],
      connected: sources.has('connected') || !!prev?.connected,
      bonded: sources.has('bonded') || !!prev?.bonded,
    });
  };
  connected.forEach((d) => add(d, 'connected'));
  bonded.forEach((d) => add(d, 'bonded'));
  scanned.filter(isNamedDevice).forEach((d) => add(d, 'scanned'));
  const rank = (d) => (d.connected ? 0 : d.bonded ? 1 : 2);
  return [...map.values()].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r) return r;
    return (displayName(a) || deviceKey(a)).localeCompare(displayName(b) || deviceKey(b));
  });
}

export function formatHrDeviceLabel(dev) {
  const name = displayName(dev) || 'Unknown device';
  const tags = [];
  if (dev.connected) tags.push('already connected');
  else if (dev.bonded) tags.push('paired');
  return tags.length ? `${name} (${tags.join(', ')})` : name;
}

export async function openHrFixSettings(code) {
  if (code === 'permission') {
    await BleClient.openAppSettings();
    return;
  }
  if (code === 'bluetooth-off') {
    try {
      await BleClient.requestEnable();
    } catch {
      await BleClient.openBluetoothSettings();
    }
    return;
  }
  if (code === 'location-off') {
    await BleClient.openLocationSettings();
  }
}

async function initBle() {
  // Request Nearby devices (BLUETOOTH_SCAN/CONNECT) and Location on Android 12+.
  // androidNeverForLocation: false is required so Location can be requested;
  // Xiaomi/MIUI often needs that permission plus the system Location toggle.
  await BleClient.initialize({ androidNeverForLocation: false });
}

export async function checkHrPrerequisites() {
  try {
    await initBle();
  } catch (e) {
    const classified = classifyBleError(e);
    const err = new Error(classified.message);
    err.code = classified.code;
    throw err;
  }
  const btOn = await BleClient.isEnabled().catch(() => false);
  if (!btOn) {
    const classified = classifyBleError({ code: 'bluetooth-off', message: 'Bluetooth is off' });
    const err = new Error(classified.message);
    err.code = classified.code;
    throw err;
  }
  // isLocationEnabled is Android-only; if the plugin rejects, do not block web/desktop.
  let locOn = true;
  try {
    locOn = await BleClient.isLocationEnabled();
  } catch {
    locOn = true;
  }
  if (locOn === false) {
    const classified = classifyBleError({ code: 'location-off', message: 'Location is off' });
    const err = new Error(classified.message);
    err.code = classified.code;
    throw err;
  }
}

const CONNECT_TIMEOUT_MS = 10000;
const RETRY_BACKOFF_MS = [500, 1000, 2000];

export function createHrSensor({ onData, onLog = () => {}, onDisconnect = () => {} }) {
  let deviceId = null;
  let lastBpm = 0;
  let deviceName = '';
  let scanning = false;

  async function listKnownDevices() {
    await checkHrPrerequisites();
    let connected = [];
    let bonded = [];
    try {
      connected = await BleClient.getConnectedDevices([HR_SERVICE]) || [];
    } catch (e) {
      onLog(`[HR] getConnectedDevices: ${e.message || e}`);
    }
    try {
      bonded = await BleClient.getBondedDevices() || [];
    } catch (e) {
      onLog(`[HR] getBondedDevices: ${e.message || e}`);
    }
    return mergeHrCandidates({ connected, bonded });
  }

  async function startScan(onDevice) {
    await checkHrPrerequisites();
    scanning = true;
    const seen = new Map(); // deviceId -> last reported name
    onLog('[HR] Scanning for nearby devices (no service filter)…');
    await addScanListener('hr', HR_SCAN_OPTIONS, (result) => {
      const cand = hrCandidateFromScan(result);
      if (!cand) return;
      const key = deviceKey(cand);
      const prev = seen.get(key);
      // Report new devices, and upgrade the generic label once a real name arrives.
      if (prev === cand.name) return;
      if (prev && prev !== HR_DEFAULT_LABEL && cand.name === HR_DEFAULT_LABEL) return;
      seen.set(key, cand.name);
      onDevice?.(cand);
    });
  }

  async function stopScan() {
    scanning = false;
    try { await removeScanListener('hr'); } catch { /* already stopped */ }
  }

  async function connectOnce(id) {
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Connection timed out')), CONNECT_TIMEOUT_MS + 1000); });
    try {
      await Promise.race([
        BleClient.connect(id, () => { deviceId = null; onDisconnect(); }, { timeout: CONNECT_TIMEOUT_MS }),
        timeout,
      ]);
    } finally { clearTimeout(timer); }
  }

  async function connectTo(id, name) {
    await stopScan();
    await sleep(300); // let the stack settle after stopping the scan (MIUI/Qualcomm)
    const t0 = Date.now();
    await checkHrPrerequisites();
    deviceName = name || id;
    return withGattLock(async () => {
      let lastErr = null;
      for (let i = 0; i <= RETRY_BACKOFF_MS.length; i++) {
        if (i > 0) {
          onLog(`[HR] Retry ${i}/${RETRY_BACKOFF_MS.length} in ${RETRY_BACKOFF_MS[i - 1]}ms (${lastErr?.message || lastErr})`);
          try { await BleClient.disconnect(id); } catch { /* best effort */ }
          await sleep(RETRY_BACKOFF_MS[i - 1]);
        }
        try {
          onLog(`[HR] Connecting to ${deviceName}…`);
          await connectOnce(id);
          lastErr = null;
          break;
        } catch (e) { lastErr = e; }
      }
      if (lastErr) throw lastErr;
      onLog(`[HR] Connected in ${Date.now() - t0}ms. Discovering services…`);

      let svcs = [];
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          const services = await BleClient.getServices(id);
          svcs = services.map((s) => String(s.uuid).toLowerCase());
          if (svcs.includes(HR_SERVICE)) {
            onLog(`[HR] Discovery complete (attempt ${attempt + 1})`);
            break;
          }
        } catch (e) {
          onLog(`[HR] getServices attempt ${attempt + 1} error: ${e.message}`);
        }
        await sleep(500);
      }

      if (!svcs.includes(HR_SERVICE)) {
        try { await BleClient.disconnect(id); } catch { /* ignore */ }
        throw new Error('HR service not found after 10s');
      }

      deviceId = id;
      onLog('[HR] Starting notifications…');
      await BleClient.startNotifications(deviceId, HR_SERVICE, HR_MEASUREMENT, (value) => {
        const hr = parseHrMeasurement(toHrDataView(value));
        if (hr) {
          lastBpm = hr.bpm;
          onData({ bpm: hr.bpm, contactDetected: hr.contactDetected });
        }
      });

      onLog(`[HR] ${deviceName} ready`);
      return { name: deviceName, deviceId: id };
    });
  }

  async function disconnect() {
    await stopScan();
    if (deviceId) {
      try {
        await BleClient.disconnect(deviceId);
      } catch (e) {
        onLog(`[HR] Disconnect error: ${e.message}`);
      }
      deviceId = null;
    }
  }

  return {
    listKnownDevices,
    startScan,
    stopScan,
    connectTo,
    disconnect,
    get connected() { return deviceId !== null; },
    get lastBpm() { return lastBpm; },
    get deviceName() { return deviceName; },
  };
}
