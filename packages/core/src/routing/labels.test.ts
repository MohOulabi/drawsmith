import { describe, expect, it } from 'vitest';

import { overlaps } from '../geometry/rect';
import type { EdgePath, Rect } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc } from '../model/types';
import { placeLabels, placeMiddleLabels } from './labels';

const NONE = { nodes: [], frames: [], titles: [] };
const SIZE = { w: 40, h: 20 };
/** The placer tries spots 6 units apart along a line. */
const STEP_SLACK = 6;

function center(r: Rect | undefined) {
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
    expect(center(paths[0]?.label)).toEqual({ x: 100, y: 40 });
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
    expect(center(paths[0]?.label)).toEqual({ x: 0, y: 13 });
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

  it('keep the centre they had beside the line while it is free for a new size', () => {
    // Another edge runs 3 units above this one, so the label's spot on its
    // own line would hide it; it was placed just under the line.
    const paths = (): EdgePath[] => [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 300, y: 0 },
        ],
      },
      {
        id: 'beside',
        points: [
          { x: 0, y: -3 },
          { x: 300, y: -3 },
        ],
      },
    ];
    const keep = { x: 150, y: 13 };
    const wider = paths();
    placeMiddleLabels(
      wider,
      [{ id: 'e', size: { w: 44, h: 20 }, nearStart: false, keep }],
      NONE,
      true
    );
    expect(center(wider[0]?.label)).toEqual(keep);
    // Without the centre to keep, the same placer puts it on its line.
    const fresh = paths();
    placeMiddleLabels(
      fresh,
      [{ id: 'e', size: { w: 44, h: 20 }, nearStart: false }],
      NONE,
      true
    );
    expect(center(fresh[0]?.label)).toEqual({ x: 150, y: 0 });
  });

  it('move a kept label only as far as the nearest free spot', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 300, y: 0 },
        ],
      },
    ];
    // A node now covers the spot the label had.
    placeMiddleLabels(
      paths,
      [{ id: 'e', size: SIZE, nearStart: false, keep: { x: 150, y: 0 } }],
      { nodes: [{ x: 140, y: -30, w: 20, h: 60 }], frames: [], titles: [] },
      true
    );
    const c = center(paths[0]?.label) as { x: number; y: number };
    expect(c.y).toBe(0);
    // Just clear of the node on one side, not at the far end of the line.
    expect(Math.min(Math.abs(c.x - 117), Math.abs(c.x - 183))).toBeLessThan(
      STEP_SLACK
    );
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

  it('cross a frame border rather than cover a node when nothing is free', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 60, y: 0 },
        ],
      },
    ];
    // The frame's right border runs across every spot the label may take,
    // and the node covers the line itself.
    placeMiddleLabels(paths, [{ id: 'e', size: SIZE, nearStart: false }], {
      nodes: [{ x: 10, y: -5, w: 40, h: 10 }],
      frames: [{ x: -1000, y: -1000, w: 1030, h: 2000 }],
      titles: [],
    });
    // Just beside the line, clear of the node.
    expect(center(paths[0]?.label)).toEqual({ x: 30, y: 19 });
  });

  it('stay in the middle of the line when every place covers a node', () => {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 0 },
          { x: 60, y: 0 },
        ],
      },
    ];
    placeMiddleLabels(paths, [{ id: 'e', size: SIZE, nearStart: false }], {
      nodes: [{ x: -500, y: -500, w: 1000, h: 1000 }],
      frames: [],
      titles: [],
    });
    expect(center(paths[0]?.label)).toEqual({ x: 30, y: 0 });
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

describe("a frame title's corners", () => {
  /** One line across the top left of a titled frame, below the default
   *  room for its title, its label placed with `padding`. */
  function placed(padding?: number): Rect {
    const paths: EdgePath[] = [
      {
        id: 'e',
        points: [
          { x: 0, y: 50 },
          { x: 100, y: 50 },
        ],
      },
    ];
    placeLabels(
      {
        nodes: [],
        groups: [{ id: 'g', x: -20, y: 0, w: 400, h: 300 }],
        edges: paths,
      },
      {
        edges: [{ id: 'e', from: 'a', to: 'b' }],
        nodes: [],
        labels: new Map([['e', SIZE]]),
        titles: new Map([['g', { w: 60, h: 16 }]]),
        ...(padding === undefined
          ? {}
          : { padding: new Map([['g', { t: padding }]]) }),
      }
    );
    return paths[0]?.label as Rect;
  }
  const corner = { x: -20, y: 0, w: 92, h: 10 + 16 + 40 };

  it('are as deep as the room the frame leaves above its members', () => {
    expect(overlaps(placed(), corner)).toBe(true);
    expect(overlaps(placed(40), corner)).toBe(false);
  });
});
