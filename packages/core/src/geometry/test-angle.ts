/* What the tests compare between engines: the bits of every cosine and
   sine `cosSin` gives, at every hundredth of a degree, as one hash. */

import { cosSin } from './angle';

/** A hash (FNV-1a, 32 bits, as hex) of the bits of `cosSin` at each of
 *  the 36,000 hundredths of a degree, cosine then sine. */
export function cosSinHash(): string {
  const all = new Float64Array(72_000);
  for (let t = 0; t < 36_000; t++) {
    const [c, s] = cosSin(t / 100);
    all[2 * t] = c;
    all[2 * t + 1] = s;
  }
  let h = 0x811c9dc5;
  for (const b of new Uint8Array(all.buffer)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
