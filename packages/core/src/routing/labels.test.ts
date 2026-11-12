import { describe, expect, it } from 'vitest';

import type { EdgePath, Rect } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc } from '../model/types';
import { placeMiddleLabels } from './labels';

const NONE = { nodes: [], frames: [], titles: [] };
const SIZE = { w: 40, h: 20 };

function centre(r: Rect | undefined) {
  return r && { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

describe('middle labels', () => {
  it('sit on the middle of the longest straight stretch', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 40 },
          { x: 200, y: 40 },
          { x: 200, y: 60 },
        ],
      },
    ];
    placeMiddleLabels(paths, [{ id: 'e', size: SIZE, nearStart: false }], NONE);
    expect(centre(paths[0]?.label)).toEqual({ x: 100, y: 40 });
  });

  it('sit near the start for a branch of a decision', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 200 },
        ],
      },
    ];
    placeMiddleLabels(paths, [{ id: 'e', size: SIZE, nearStart: true }], NONE);
    // Half the label's height plus the gap from the start.
    expect(centre(paths[0]?.label)).toEqual({ x: 0, y: 13 });
  });

  it('slide along the line clear of a node, a label and a frame border', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 300, y: 0 },
        ],
        fromLabel: { x: 170, y: -10, w: 20, h: 20 },
      },
    ];
    placeMiddleLabels(paths, [{ id: 'e', size: SIZE, nearStart: false }], {
      nodes: [{ x: 120, y: -30, w: 40, h: 25 }],
      frames: [{ x: 195, y: -100, w: 300, h: 200 }],
      titles: [],
    });
    const box = paths[0]?.label as Rect;
    expect(box.y + box.h / 2).toBe(0);
    // The nearest free stretch of the line, left of the node: the middle is
    // blocked by the node and the end label, the right by the frame border.
    expect(box.x + box.w).toBeLessThanOrEqual(117);
    expect(box.x + box.w).toBeGreaterThan(100);
  });

  it('keep off a line of another edge when there is a choice', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 100 },
        ],
      },
      {
        id: 'cross',
        points: [
          { x: -50, y: 50 },
          { x: 50, y: 50 },
        ],
      },
    ];
    placeMiddleLabels(paths, [{ id: 'e', size: SIZE, nearStart: false }], NONE);
    const box = paths[0]?.label as Rect;
    expect(box.y > 50 || box.y + box.h < 50).toBe(true);
  });

  it('give each branch of a decision its own label by its branch', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'q', shape: 'diamond', label: 'Ok?' },
        { id: 'a', label: 'Go on' },
        { id: 'b', label: 'Stop' },
        { id: 'c', label: 'Later' },
        { id: 'd', label: 'End' },
      ],
      edges: [
        { id: 'yes', from: 'q', to: 'a', label: 'Yes' },
        { id: 'no', from: 'q', to: 'b', label: 'No' },
        { id: 'ab', from: 'a', to: 'c' },
        { id: 'cd', from: 'c', to: 'd' },
        { id: 'bd', from: 'b', to: 'd' },
      ],
    };
    const out = await layoutDoc(doc, testSizes(doc));
    if (!out.ok) throw new Error('not laid out');
    const q = out.geometry.nodes.find(n => n.id === 'q') as Rect;
    for (const id of ['yes', 'no']) {
      const label = out.geometry.edges.find(e => e.id === id)?.label as Rect;
      // Within reach of the decision, not down by the far end.
      expect(label.y - (q.y + q.h)).toBeLessThan(40);
    }
  });
});
