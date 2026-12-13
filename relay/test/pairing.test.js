import assert from 'node:assert/strict';
import { newCode, isValidCode, normalizeCode, formatCode, ALPHABET } from '../src/pairing.js';
const seen = new Set();
for (let i = 0; i < 2000; i++) { const c = newCode(); assert.ok(isValidCode(c), c); seen.add(c); }
assert.equal(seen.size, 2000, 'codes should not repeat');
assert.equal(normalizeCode(' k7qf-m2xp '), 'K7QFM2XP');
assert.ok(isValidCode(normalizeCode('k7qf-m2xp')));
assert.ok(!isValidCode('K7QFM2X'));          // too short
assert.ok(!isValidCode('K7QFM2X0'));         // 0 not in alphabet
assert.ok(!isValidCode(normalizeCode('../../x')));
assert.equal(formatCode('K7QFM2XP'), 'K7QF-M2XP');
assert.equal(ALPHABET.length, 31);
console.log('pairing tests: ok');
