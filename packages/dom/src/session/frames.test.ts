import type { DiagramDoc, Rect } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { fitFrame, frameTree } from './frames';

const BOXES = new Map<string, Rect>([
  ['a', { x: 100, y: 100, w: 80, h: 40 }],
  ['b', { x: 260, y: 100, w: 80, h: 40 }],
]);

function doc(padding?: number): DiagramDoc {
  return {
    version: 1,
    nodes: [
      { id: 'a', group: 'g' },
      { id: 'b', group: 'g' },
    ],
    edges: [],
    groups: [
      { id: 'g', ...(padding === undefined ? {} : { style: { padding } }) },
    ],
  };
}

describe('a frame fitted while things move', () => {
  it("leaves the group's own padding round its members, as layout does", () => {
    const tree = frameTree(doc(30), []);
    expect(fitFrame(tree, 'g', BOXES)).toEqual({
      x: 70,
      y: 70,
      w: 300,
      h: 100,
    });
  });

  it('leaves the default room without one', () => {
    const tree = frameTree(doc(), []);
    expect(fitFrame(tree, 'g', BOXES)).toEqual({
      x: 84,
      y: 84,
      w: 272,
      h: 72,
    });
  });

  it("leaves the theme's padding where the group gives none, its own winning", () => {
    expect(fitFrame(frameTree(doc(), [], 30), 'g', BOXES)).toEqual({
      x: 70,
      y: 70,
      w: 300,
      h: 100,
    });
    expect(fitFrame(frameTree(doc(4), [], 30), 'g', BOXES)).toEqual({
      x: 96,
      y: 96,
      w: 248,
      h: 48,
    });
  });
});
