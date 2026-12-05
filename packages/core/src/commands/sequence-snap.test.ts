import { describe, expect, it } from 'vitest';
import { sequenceSnap } from '../model/sequence-snap';
import type { DiagramDoc } from '../model/types';

/* B's header ends at 50; its messages are drawn at 80 and 120, a bar on
   it reaches 128, and a message between A and C at 200 is not on it. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', shape: 'lifeline', label: 'A' },
    { id: 'b', shape: 'lifeline', label: 'B' },
    { id: 'c', shape: 'lifeline', label: 'C' },
    { id: 'bar', lifeline: 'b', messageRange: { from: 0, to: 1 } },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'ask' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'pass' },
    { id: 'm2', from: 'a', to: 'c', variant: 'message', label: 'later' },
  ],
};

const DRAWN = {
  boxes: {
    b: { x: 100, y: 0, w: 80, h: 50 },
    bar: { x: 135, y: 74, w: 10, h: 54 },
  },
  lines: {
    m0: [
      { x: 40, y: 80 },
      { x: 135, y: 80 },
    ],
    m1: [
      { x: 145, y: 120 },
      { x: 260, y: 120 },
    ],
    m2: [
      { x: 40, y: 200 },
      { x: 260, y: 200 },
    ],
  },
};

const ask = (length: number) => ({ kind: 'tail', id: 'b', length }) as const;

describe('sequenceSnap for a tail', () => {
  it('keeps a length past the last thing on the lifeline, in whole units', () => {
    expect(sequenceSnap(DOC, ask(140.4), DRAWN)).toEqual({
      length: 140,
      stop: null,
    });
  });

  it('stops at the bottom of the lowest thing, named by the lowest message', () => {
    // The bar reaches 128, 78 below the header; the message there is m1.
    for (const length of [78, 40, -20])
      expect(sequenceSnap(DOC, ask(length), DRAWN)).toEqual({
        length: 78,
        stop: { y: 128, at: 'm1' },
      });
  });

  it('stops at the lowest message line when nothing is lower', () => {
    const drawn = { ...DRAWN, boxes: { b: DRAWN.boxes.b } };
    expect(sequenceSnap(DOC, ask(0), drawn)).toEqual({
      length: 70,
      stop: { y: 120, at: 'm1' },
    });
  });

  it('takes any length of at least 0 for an empty or undrawn lifeline', () => {
    const empty = { ...DOC, edges: [], nodes: DOC.nodes.slice(0, 3) };
    expect(sequenceSnap(empty, ask(-9), DRAWN)).toEqual({
      length: 0,
      stop: null,
    });
    expect(sequenceSnap(DOC, ask(12), { boxes: {}, lines: {} })).toEqual({
      length: 12,
      stop: null,
    });
  });
});

describe('sequenceSnap for a header', () => {
  const header = (drop: number) => ({ kind: 'header', id: 'b', drop }) as const;

  it('keeps a drop above the first thing on the lifeline, in whole units', () => {
    expect(sequenceSnap(DOC, header(10.4), DRAWN)).toEqual({
      drop: 10,
      stop: null,
    });
  });

  it('stops a little above the highest thing, named by it', () => {
    // The bar starts at 74, the header is 50 tall: 74 - 8 - 50 = 16.
    for (const drop of [16, 40, 400])
      expect(sequenceSnap(DOC, header(drop), DRAWN)).toEqual({
        drop: 16,
        stop: { y: 66, at: 'bar' },
      });
  });

  it('reads the top row from a header dropped already', () => {
    const dropped: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'b' ? { ...n, drop: 10 } : n)),
    };
    const drawn = {
      ...DRAWN,
      boxes: { ...DRAWN.boxes, b: { x: 100, y: 10, w: 80, h: 50 } },
    };
    expect(sequenceSnap(dropped, header(30), drawn).drop).toBe(16);
  });
});
