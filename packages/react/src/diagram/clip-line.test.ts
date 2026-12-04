import type { SceneElement } from '@drawsmith/core/svg';
import { describe, expect, it } from 'vitest';
import { clipEdgeElements, clipLineData } from './clip-line';

const BOX = { x: 0, y: 0, w: 100, h: 100 };

describe('clipLineData', () => {
  it('keeps the stretch of a long line inside the box', () => {
    expect(clipLineData('M-1000,50 L1000,50', BOX)).toEqual([
      { d: 'M0,50 L100,50', start: 1000 },
    ]);
  });

  it('keeps a line inside the box as it is', () => {
    expect(clipLineData('M10,10 L50,10 L50,90', BOX)).toEqual([
      { d: 'M10,10 L50,10 L50,90', start: 0 },
    ]);
  });

  it('splits a line that leaves the box and comes back', () => {
    const runs = clipLineData('M50,50 L50,500 L60,500 L60,50', BOX);
    expect(runs?.map(r => r.d)).toEqual(['M50,50 L50,100', 'M60,100 L60,50']);
    expect(runs?.[1]?.start).toBe(450 + 10 + 400);
  });

  it('keeps a rounded corner inside the box whole', () => {
    expect(
      clipLineData('M50,-500 L50,42 Q50,50 58,50 L500,50', BOX)?.map(r => r.d)
    ).toEqual(['M50,0 L50,42 Q50,50 58,50 L100,50']);
  });

  it('leaves out a line that misses the box, and refuses other paths', () => {
    expect(clipLineData('M200,200 L300,300', BOX)).toEqual([]);
    expect(clipLineData('M0,0 L10,10 Z', BOX)).toBeUndefined();
    expect(clipLineData('m0,0 l10,10', BOX)).toBeUndefined();
  });
});

describe('clipEdgeElements', () => {
  it('cuts lines, keeps the dash phase, and drops far arrowheads', () => {
    const elements: SceneElement[] = [
      {
        type: 'path',
        d: 'M-1000,50 L1000,50',
        fill: 'none',
        stroke: 'var(--drawsmith-edge)',
        strokeDasharray: '6 4',
      },
      { type: 'path', d: 'M1000,50 L990,45 L990,55 Z', fill: 'x', stroke: 'x' },
      {
        type: 'path',
        d: 'M-1000,50 L-990,45 L-990,55 Z',
        fill: 'x',
        stroke: 'x',
      },
    ];
    const out = clipEdgeElements(elements, BOX);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({
      d: 'M0,50 L100,50',
      strokeDashoffset: -1000,
    });
    // Closed shapes are not cut; these are small and kept whole.
    expect(out.slice(1)).toEqual(elements.slice(1));
    const near = clipEdgeElements(
      [{ type: 'path', d: 'M150,50 L120,50', fill: 'none', stroke: 'x' }],
      BOX
    );
    expect(near).toEqual([]);
  });

  it("adds the cut to a line's own dash offset", () => {
    const out = clipEdgeElements(
      [
        {
          type: 'path',
          d: 'M-1000,50 L1000,50',
          fill: 'none',
          stroke: 'x',
          strokeDasharray: '6 4',
          strokeDashoffset: 3,
        },
      ],
      BOX
    );
    expect(out[0]).toMatchObject({ strokeDashoffset: -997 });
  });
});
