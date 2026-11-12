import { describe, expect, it } from 'vitest';

import { here, listFiles, readText } from '../schema/test-files';
import { fastest } from '../schema/test-timing';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';
import { mulberry32, pick } from './test-docs';

const CORPUS = here('../../../../corpus');
const FILES = [
  ...listFiles(`${CORPUS}/json`, '.json'),
  ...listFiles(`${CORPUS}/stress`, '.json'),
].map(f => [f.slice(CORPUS.length + 1), f] as [string, string]);

describe('the corpus', () => {
  it('has files to check', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(31);
  });

  /* Every corpus file is a valid version 1 document, so it comes back
     exactly as written, with nothing to report. */
  it.each(FILES)('%s comes back unchanged', (_, file) => {
    const doc: unknown = JSON.parse(readText(file));
    const result = coerceDoc(doc);
    expect(result.notes).toEqual([]);
    expect(result.doc).toEqual(doc);
  });
});

/** A version 1 document the size of the largest stress file: 5,000 nodes,
 *  about 7,500 edges, 100 nested groups. */
function large(messy: boolean): unknown {
  const rand = mulberry32(5_000);
  const groups = Array.from({ length: 100 }, (_, i) => ({
    id: `g${i}`,
    label: `Group ${i}`,
    ...(i > 0 && rand() < 0.5 ? { parent: `g${Math.floor(rand() * i)}` } : {}),
  }));
  const nodes = Array.from({ length: 5_000 }, (_, i) => ({
    id: `svc-${i}`,
    label: `Service ${i}`,
    shape: pick(rand, ['rect', 'round', 'cylinder', 'diamond']),
    ...(rand() < 0.5 ? { x: i * 10, y: (i % 70) * 40 } : {}),
    ...(rand() < 0.3 ? { group: `g${Math.floor(rand() * 100)}` } : {}),
    ...(rand() < 0.2 ? { style: { color: 'teal', fontWeight: 600 } } : {}),
  }));
  const edges = Array.from({ length: 7_500 }, (_, i) => {
    const from = `svc-${Math.floor(rand() * 5_000)}`;
    const to = `svc-${Math.floor(rand() * 5_000)}`;
    if (messy)
      return i % 3 === 0
        ? `${from} -> ${to}`
        : { source: from, target: to, text: `${i}` };
    return { id: `dep-${i}`, from, to, label: `${i}` };
  });
  return messy
    ? { nodes, edges, groups }
    : { version: 1, kind: 'network', nodes, edges, groups };
}

// Times are CPU time, the fastest of five runs (see schema/test-timing.ts).
// Building the large documents takes seconds on a busy machine.
describe('scale', { timeout: 60_000 }, () => {
  it('coerces a valid 5,000-node document in under 300 ms', () => {
    const doc = large(false);
    expect(validateDoc(doc).ok).toBe(true);
    const result = coerceDoc(doc);
    const ms = fastest(() => coerceDoc(doc), { warmUp: false });
    expect(result.notes).toEqual([]);
    expect(result.doc).toEqual(doc);
    expect(ms).toBeLessThan(300);
  });

  it('coerces a messy 5,000-node document in under 300 ms', () => {
    const doc = large(true);
    const result = coerceDoc(doc);
    const ms = fastest(() => coerceDoc(doc), { warmUp: false });
    expect(validateDoc(result.doc).ok).toBe(true);
    expect(result.doc.edges).toHaveLength(7_500);
    expect(ms).toBeLessThan(300);
  });
});
