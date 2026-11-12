// What identifies an input, so that the same input is never drawn twice:
// on one page as the host re-renders, and across the server and the browser
// when the server drew it first.

/** A key that changes only when the input does: the text itself, or the
 *  document's JSON, so a host that rebuilds an equal document on every
 *  render does not lay it out again. */
export function inputKey(source: string | undefined, doc: unknown): string {
  if (typeof source === 'string') return `m${source}`;
  if (doc === undefined || doc === null) return 'none';
  if (typeof doc === 'string') return `j${doc}`;
  try {
    return `d${JSON.stringify(doc)}`;
  } catch {
    // Something JSON cannot write (a cycle): coerceDoc says what it makes
    // of it. Each new object is a new input.
    return `o${Math.random()}`;
  }
}

/** FNV-1a over UTF-16 code units from a given seed, as 8 hex digits. */
function fnv(s: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** A short fingerprint of an input, sent with a drawing made on the server
 *  so the browser can tell it was made from the input it has, without
 *  sending the input twice. Two 32-bit hashes, 64 bits in all. */
export function inputFingerprint(
  source: string | undefined,
  doc: unknown
): string {
  const key = inputKey(source, doc);
  return `${fnv(key, 0x811c9dc5)}${fnv(key, 0x050c5d1f)}${key.length.toString(16)}`;
}
