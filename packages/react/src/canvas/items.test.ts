import type { Geometry } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { inArea, planArea } from './items';

const ALL = { x: 0, y: 0, w: 10_000, h: 10_000 };

describe('what a large canvas draws', () => {
  it('draws everything while the view takes in the whole diagram', () => {
    expect(
      planArea(null, { x: -100, y: -100, w: 20_000, h: 20_000 }, ALL)
    ).toBe('keep');
  });

  it('draws the view grown by half a view, and keeps it while the view stays well inside', () => {
    const view = { x: 1000, y: 1000, w: 800, h: 600 };
    const area = planArea(null, view, ALL);
    expect(area).toEqual({ x: 600, y: 600, w: 1600, h: 1400 });
    if (!area || area === 'keep') return;
    expect(planArea(area, { ...view, x: 1050 }, ALL)).toBe('keep');
    // Within a quarter of a view of the edge: drawn again round the view.
    expect(planArea(area, { ...view, x: 1350 }, ALL)).toEqual({
      x: 950,
      y: 600,
      w: 1600,
      h: 1400,
    });
    // Zoomed out to take in the whole diagram: everything.
    expect(planArea(area, { x: -10, y: -10, w: 10_020, h: 10_020 }, ALL)).toBe(
      null
    );
  });

  it('keeps the elements with anything inside the area', () => {
    const g: Geometry = {
      nodes: [
        { id: 'in', x: 10, y: 10, w: 50, h: 30 },
        { id: 'out', x: 500, y: 500, w: 50, h: 30 },
      ],
      groups: [{ id: 'frame', x: -100, y: -100, w: 1000, h: 1000 }],
      edges: [
        {
          id: 'across',
          points: [
            { x: -300, y: 50 },
            { x: 300, y: 50 },
          ],
        },
        {
          id: 'away',
          points: [
            { x: 400, y: 400 },
            { x: 600, y: 400 },
          ],
        },
        {
          id: 'labelled',
          points: [
            { x: 400, y: 0 },
            { x: 600, y: 0 },
          ],
          label: { x: 80, y: 80, w: 30, h: 10 },
        },
      ],
      bounds: { x: -300, y: -100, w: 1000, h: 1000 },
    };
    const ids = inArea(g, { x: 0, y: 0, w: 100, h: 100 });
    expect([...ids].sort()).toEqual(['across', 'frame', 'in', 'labelled']);
  });
});
