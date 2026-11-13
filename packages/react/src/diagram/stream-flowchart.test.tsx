// @vitest-environment happy-dom
// Flowcharts streamed a few characters at a time, as a model's reply
// arrives (see test-stream.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFrames, replayCorpus } from './test-stream';

describe('flowcharts arriving a few characters at a time', () => {
  beforeEach(fakeFrames);
  afterEach(() => {
    vi.useRealTimers();
  });

  // Every chunk is drawn before the next arrives, so this is the most
  // drawings a stream can cause.
  it('grow without losing anything, move no node twice, and end as a fresh drawing', async () => {
    const { totals, lines } = await replayCorpus(
      (_, kind) => kind === 'flowchart'
    );
    console.info(`Streamed replay\n  ${lines.join('\n  ')}`);
    const t = totals.get('flowchart');
    expect(t?.files).toBeGreaterThan(20);
    expect(t?.twice).toEqual([]);
    // Today 10 of 245 nodes move, once each, by at most 97: nodes that a
    // subgraph closes round after they were drawn.
    expect(t?.moved).toBeLessThanOrEqual(16);
    // Nothing drawn passes another.
    expect(t?.swaps).toEqual([]);
    // No edge label is drawn over a node other than its own ends.
    expect(t?.covered).toEqual([]);
  }, 300_000);
});
