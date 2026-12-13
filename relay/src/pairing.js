// Pairing codes: 8 characters from an unambiguous alphabet (no 0/O, 1/I/L),
// shown as XXXX-XXXX. 31^8 ≈ 8.5e11 combinations: easy to type, not guessable.
export const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LEN = 8;

/** Uppercase, drop spaces/dashes, map look-alikes (O→0 is not in the alphabet, so O stays invalid). */
export function normalizeCode(raw) {
  return String(raw || '').toUpperCase().replace(/[\s-]/g, '');
}

export function isValidCode(code) {
  if (code.length !== CODE_LEN) return false;
  for (const ch of code) if (!ALPHABET.includes(ch)) return false;
  return true;
}

export function newCode(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  // rejection sampling so every character is equally likely
  let out = '';
  while (out.length < CODE_LEN) {
    for (const b of rand(16)) {
      if (b < 248 && out.length < CODE_LEN) out += ALPHABET[b % 31];
    }
  }
  return out;
}

export const formatCode = (code) => code.slice(0, 4) + '-' + code.slice(4);
