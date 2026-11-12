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

  it('grow without losing anything and end as a fresh drawing; only boxes that grow move their neighbours twice', async () => {
    const kinds = new Set(['class', 'er', 'state', 'architecture']);
    const { totals, lines } = await replayCorpus((_, kind) => kinds.has(kind));
    console.info(`Streamed replay\n  ${lines.join('\n  ')}`);
    for (const kind of ['class', 'state', 'architecture'])
      expect(`${kind}: ${totals.get(kind)?.twice.join(', ')}`).toBe(
        `${kind}: `
      );
    // An ER diagram that names its entities in relationships first and
    // fills them in later. Each entity's block is held back until it
    // closes, so an entity grows once; but the layout keeper holds a grown
    // box still and pushes its neighbours clear, so a box downstream of
    // several entities is pushed once by each of them. Today five entities
    // of saas-billing move more than once, at most 7 times, by at most 356.
    // Bound here so it gets no worse.
    const er = totals.get('er');
    expect(er?.most).toBeLessThanOrEqual(7);
    expect(er?.twice.every(x => x.includes('saas-billing'))).toBe(true);
    // No edge label is drawn over a node other than its own ends.
    for (const kind of kinds)
      expect(`${kind}: ${totals.get(kind)?.covered.join(', ')}`).toBe(
        `${kind}: `
      );
  }, 300_000);
});
