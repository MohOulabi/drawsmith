// @vitest-environment happy-dom
// Class, ER, state and architecture diagrams streamed a few characters at
// a time (see test-stream.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFrames, replayCorpus } from './test-stream';

describe('class, ER, state and architecture diagrams arriving', () => {
  beforeEach(fakeFrames);
  afterEach(() => {
    vi.useRealTimers();
  });

  it('grow without losing anything, keep what is drawn in order, and end as a fresh drawing', async () => {
    const kinds = new Set(['class', 'er', 'state', 'architecture']);
    const { totals, lines } = await replayCorpus((_, kind) => kinds.has(kind));
    console.info(`Streamed replay\n  ${lines.join('\n  ')}`);
    for (const kind of ['class', 'state', 'architecture'])
      expect(`${kind}: ${totals.get(kind)?.twice.join(', ')}`).toBe(
        `${kind}: `
      );
    // An ER diagram that names its entities in relations first and fills
    // them in later. Each entity's block is held back until it closes, so
    // an entity grows once; while it does, the boxes drawn before hold
    // still and it moves itself to where it fits, unless it would jump
    // past another box, when it pushes its neighbours clear. Today 6
    // moves over 24 nodes, one entity twice; the two swaps are boxes
    // pushed past each other that way.
    const er = totals.get('er');
    expect(er?.moves).toBeLessThanOrEqual(6);
    expect(er?.most).toBeLessThanOrEqual(2);
    expect(er?.swaps.length).toBeLessThanOrEqual(2);
    for (const kind of ['class', 'state', 'architecture'])
      expect(`${kind}: ${totals.get(kind)?.swaps.join(', ')}`).toBe(
        `${kind}: `
      );
    // No edge label is drawn over a node other than its own ends.
    for (const kind of kinds)
      expect(`${kind}: ${totals.get(kind)?.covered.join(', ')}`).toBe(
        `${kind}: `
      );
  }, 300_000);
});
