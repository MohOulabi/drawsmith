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

  it('grows a stack read from the right to the left for its title, as layout seats it', () => {
    const stacked = (direction?: 'RL'): DiagramDoc => ({
      ...doc(),
      ...(direction ? { direction } : {}),
      groups: [{ id: 'g', label: 'Wide', layout: { name: 'stack' } }],
    });
    const title = [{ id: 'g', w: 400, h: 20 }];
    const ltr = fitFrame(frameTree(stacked(), title), 'g', BOXES);
    const rtl = fitFrame(frameTree(stacked('RL'), title), 'g', BOXES);
    if (!ltr || !rtl) throw new Error('no frame');
    expect(rtl.w).toBe(ltr.w);
    expect(rtl.w).toBeGreaterThan(272);
    expect(ltr.x).toBe(84);
    // Its right side stays the room's width past the last member.
    expect(rtl.x + rtl.w).toBe(356);
    // A plain group is fitted from the left either way.
    const plain = { ...doc(), direction: 'RL' as const };
    expect(fitFrame(frameTree(plain, title), 'g', BOXES)?.x).toBe(84);
  });
});
