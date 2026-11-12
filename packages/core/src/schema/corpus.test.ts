import { describe, expect, it } from 'vitest';

import { here, listFiles, readText } from './test-files';
import { fastest } from './test-timing';
import { validateDoc } from './validate';

/* Every JSON file in the corpus is a version 1 document, so every one must
   validate as it stands on disk, and validation must stay fast on the
   largest of them. */

const CORPUS = here('../../../../corpus');
const FILES = [
  ...listFiles(`${CORPUS}/json`, '.json'),
  ...listFiles(`${CORPUS}/stress`, '.json'),
];

describe('the corpus', () => {
  it('has files to check', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(31);
  });

  it.each(FILES.map(f => [f.slice(CORPUS.length + 1), f]))(
    '%s validates',
    (_, file) => {
      const doc: unknown = JSON.parse(readText(file as string));
      const result = validateDoc(doc);
      expect(result.ok ? [] : result.issues).toEqual([]);
    }
  );

  it('validates the 5,000-node file in under 2 s', () => {
    const doc: unknown = JSON.parse(
      readText(`${CORPUS}/stress/deps-5000.json`)
    );
    const result = validateDoc(doc);
    // CPU time, the fastest of three runs (see test-timing.ts).
    const ms = fastest(() => validateDoc(doc), { runs: 3, warmUp: false });
    expect(result.ok).toBe(true);
    expect(ms).toBeLessThan(2_000);
  });
});
