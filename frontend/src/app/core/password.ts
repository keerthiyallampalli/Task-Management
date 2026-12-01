// No look-alike characters (0/O, 1/l/I) so a temporary password is easy to read out or type.
const UPPER = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const LOWER = 'abcdefghjkmnpqrstuvwxyz';
const LETTERS = UPPER + LOWER;
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*?';

function pick(chars: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return chars[buf[0] % chars.length];
}

/** A random 12-character password containing letters, digits and a symbol. */
export function generateTempPassword(length = 12): string {
  const all = LETTERS + DIGITS + SYMBOLS;
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)]; // at least one of each kind
  while (chars.length < length) chars.push(pick(all));
  // shuffle so the guaranteed characters are not always first
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
