// @vitest-environment happy-dom
// Sequence diagrams and mind maps streamed a few characters at a time
// (see test-stream.ts). Each drawing grows from the one on screen: a
// lifeline keeps its column and a branch its side and place, so what is
// drawn moves only to make room, and never past another node.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeFrames, replayCorpus } from './test-stream';

describe('sequence diagrams and mind maps arriving', () => {
  beforeEach(fakeFrames);
  afterEach(() => {
    vi.useRealTimers();
  });

  it('grow without losing anything, keep what is drawn in order, and end as a fresh drawing', async () => {
    const { totals, lines } = await replayCorpus(
      (_, kind) => kind === 'sequence' || kind === 'mindmap'
    );
    console.info(`Streamed replay\n  ${lines.join('\n  ')}`);
    const sequence = totals.get('sequence');
    const mindmap = totals.get('mindmap');
    expect(sequence?.files).toBeGreaterThan(6);
    expect(mindmap?.files).toBeGreaterThan(2);
    // Nothing drawn passes another.
    expect(sequence?.swaps).toEqual([]);
    expect(mindmap?.swaps).toEqual([]);
    // A lifeline moves only when a message beside it needs more room than
    // the gaps after it can give, and a fragment is drawn once its first
    // message comes: today 7 moves over 64 nodes, none of a node twice,
    // the longest 38 with labels set in Fustat (24 when they were set in
    // Inter Arabic).
    expect(sequence?.moves).toBeLessThanOrEqual(7);
    expect(sequence?.twice).toEqual([]);
    expect(sequence?.farthest).toBeLessThanOrEqual(38);
    // A mind map read in order grows below its last node: one node moves,
    // once, by 15, clearing a taller first child.
    expect(mindmap?.moves).toBeLessThanOrEqual(1);
    expect(mindmap?.twice).toEqual([]);
    // The fresh layout at the end gives each gap between lifelines what it
    // needs, and balances a mind map's sides afresh: that is the one
    // larger move, made once.
    expect(sequence?.jump).toBeLessThanOrEqual(420);
    expect(mindmap?.jump).toBeLessThanOrEqual(1460);
    // No edge label is drawn over a node other than its own ends.
    expect(sequence?.covered).toEqual([]);
    expect(mindmap?.covered).toEqual([]);
  }, 300_000);
});
