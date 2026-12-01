// Rumskoder utan tecken som är lätta att förväxla (0/O, 1/I).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeCode(): string {
  let s = '';
  const r = crypto.getRandomValues(new Uint32Array(5));
  for (const n of r) s += ALPHABET[n % ALPHABET.length];
  return s;
}
export function normalizeCode(c: string): string {
  return c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}
