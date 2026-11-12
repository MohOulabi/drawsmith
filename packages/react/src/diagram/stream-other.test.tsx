// @vitest-environment happy-dom
// Sequence diagrams and mind maps streamed a few characters at a time
// (see test-stream.ts). Their layouts keep no earlier places, so nodes do
// move as text arrives; the counts are reported, and the rest is held.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFrames, replayCorpus } from './test-stream';

describe('sequence diagrams and mind maps arriving', () => {
  beforeEach(fakeFrames);
  afterEach(() => {
    vi.useRealTimers();
  });

  it('grow without losing anything and end as a fresh drawing', async () => {
    const { totals, lines } = await replayCorpus(
      (_, kind) => kind === 'sequence' || kind === 'mindmap'
    );
    console.info(`Streamed replay\n  ${lines.join('\n  ')}`);
    expect(totals.get('sequence')?.files).toBeGreaterThan(6);
    expect(totals.get('mindmap')?.files).toBeGreaterThan(2);
    // No edge label is drawn over a node other than its own ends.
    expect(totals.get('sequence')?.covered).toEqual([]);
    expect(totals.get('mindmap')?.covered).toEqual([]);
  }, 300_000);
});
