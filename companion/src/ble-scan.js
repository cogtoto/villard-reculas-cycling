// Shared BLE scan manager + serialized GATT queue.
// Android allows one active LE scan per app: trainer and HR scans share it here,
// so starting one never silently stops the other.
import { BleClient, ScanMode } from '@capacitor-community/bluetooth-le';

const listeners = new Map(); // key -> { options, onResult }
let activeSig = null;
let op = Promise.resolve();

function effectiveOptions() {
  const all = [...listeners.values()].map((l) => l.options || {});
  if (!all.length) return null;
  const unfiltered = all.some((o) => !o.services || !o.services.length);
  const services = unfiltered ? undefined : [...new Set(all.flatMap((o) => o.services))];
  const optionalServices = [...new Set(all.flatMap((o) => o.optionalServices || []))];
  const opts = {
    allowDuplicates: all.some((o) => o.allowDuplicates),
    scanMode: ScanMode.SCAN_MODE_LOW_LATENCY,
  };
  if (services) opts.services = services;
  if (optionalServices.length) opts.optionalServices = optionalServices;
  return opts;
}

function dispatch(result) {
  for (const l of listeners.values()) {
    try { l.onResult(result); } catch { /* one listener must not break others */ }
  }
}

async function apply() {
  const opts = effectiveOptions();
  const sig = opts ? JSON.stringify(opts) : null;
  if (sig === activeSig) return;
  if (activeSig !== null) {
    try { await BleClient.stopLEScan(); } catch { /* not scanning */ }
    activeSig = null;
  }
  if (opts) {
    await BleClient.requestLEScan(opts, dispatch);
    activeSig = sig;
  }
}

function serialize(fn) {
  const next = op.then(fn, fn);
  op = next.catch(() => {});
  return next;
}

/** Start (or update) a scan listener. Restarts the shared scan only if the merged options change. */
export function addScanListener(key, options, onResult) {
  listeners.set(key, { options, onResult });
  return serialize(apply);
}

/** Remove a listener; the underlying scan stops only when no listener remains. */
export function removeScanListener(key) {
  listeners.delete(key);
  return serialize(apply);
}

export function isScanActive() { return activeSig !== null; }

/** True if an advertised uuid list contains the given 16-bit service (short or 128-bit form). */
export function hasService(uuids, short16) {
  const s = short16.toLowerCase();
  return (uuids || []).some((u) => {
    const x = String(u).toLowerCase();
    return x === s || x === '0x' + s || x === `0000${s}-0000-1000-8000-00805f9b34fb`;
  });
}

// GATT queue: connect + service discovery for trainer and HR never overlap.
let gatt = Promise.resolve();
export function withGattLock(fn) {
  const next = gatt.then(fn, fn);
  gatt = next.catch(() => {});
  return next;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
