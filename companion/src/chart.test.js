import { zoneFor, zoneForHr, POWER_ZONES, HR_ZONES, HR_BELOW, HR_MAX } from './chart.js';

let passed = 0, failed = 0;

function test(name, fn) {
  try { fn(); console.log(`✓ ${name}`); passed++; }
  catch (e) { console.error(`✗ ${name}: ${e.message}`); failed++; }
}
function assertEquals(actual, expected, message = '') {
  if (actual !== expected) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)} ${message}`);
  }
}

const ftp = 160;

test('power zones: 0 W is Z1, FTP is Z4, 2× FTP is Z7', () => {
  assertEquals(zoneFor(0, ftp).z, 'Z1');
  assertEquals(zoneFor(ftp, ftp).z, 'Z4'); // 100% < 105
  assertEquals(zoneFor(ftp * 2, ftp).z, 'Z7');
});

test('HR below Z1 (including missing data) is grey, unlabelled', () => {
  for (const bpm of [null, undefined, 0, 80, 92]) {
    const z = zoneForHr(bpm);
    assertEquals(z.z, '—', `bpm=${bpm}`);
    assertEquals(z.bg, '#9e9e9e', `bpm=${bpm}`);
  }
});

test("Vincent's Garmin HR zone boundaries, including 1-bpm gaps in the lower zone", () => {
  const cases = [
    [93, 'Z1'], [109, 'Z1'], [110, 'Z1'],
    [111, 'Z2'], [128, 'Z2'], [129, 'Z2'],
    [130, 'Z3'], [146, 'Z3'], [147, 'Z3'],
    [148, 'Z4'], [165, 'Z4'], [166, 'Z4'],
    [167, 'Z5'], [185, 'Z5'], [200, 'Z5'],
  ];
  for (const [bpm, zone] of cases) {
    assertEquals(zoneForHr(bpm).z, zone, `bpm=${bpm}`);
  }
});

test('HR Z1–Z5 reuse the power-zone palette (power Z2–Z6)', () => {
  const map = [
    ['Z1', 'Z2'],
    ['Z2', 'Z3'],
    ['Z3', 'Z4'],
    ['Z4', 'Z5'],
    ['Z5', 'Z6'],
  ];
  for (const [hrZ, pwrZ] of map) {
    const hr = HR_ZONES.find((z) => z.z === hrZ);
    const pw = POWER_ZONES.find((z) => z.z === pwrZ);
    assertEquals(hr.bg, pw.bg, `${hrZ} vs power ${pwrZ}`);
    assertEquals(hr.fg, pw.fg, `${hrZ} fg vs power ${pwrZ}`);
  }
  assertEquals(HR_BELOW.bg, POWER_ZONES[0].bg);
});

test('HR_MAX is 185', () => {
  assertEquals(HR_MAX, 185);
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
