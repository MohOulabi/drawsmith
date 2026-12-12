import { describe, expect, it } from 'vitest';

import type { EdgePath, Rect } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc, Point } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import { drawnLine, END_ROOM, labelCenter, labelPlaceAt } from './label-place';
import { placeLabels } from './labels';

const SIZE = { w: 40, h: 20 };

function close(p: Point, q: Point): void {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
}

const STRAIGHT: Point[] = [
  { x: 0, y: 0 },
  { x: 200, y: 0 },
];
/** Right 100, down 100, right 100: three stretches, 300 long. */
const ELBOW: Point[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 200, y: 100 },
];

describe('labelCenter', () => {
  it('puts the centre at the fraction of a straight line', () => {
    close(labelCenter(STRAIGHT, 'straight', { at: 0.5 }, SIZE), {
      x: 100,
      y: 0,
    });
    close(labelCenter(STRAIGHT, 'orthogonal', { at: 0.3 }, SIZE), {
      x: 60,
      y: 0,
    });
  });

  it('moves it to the left of the direction of travel for a positive offset', () => {
    // Travelling right, left is up the page.
    close(labelCenter(STRAIGHT, 'straight', { at: 0.5, offset: 12 }, SIZE), {
      x: 100,
      y: -12,
    });
    close(labelCenter(STRAIGHT, 'straight', { at: 0.5, offset: -12 }, SIZE), {
      x: 100,
      y: 12,
    });
    // Travelling left, left is down the page.
    const back = [...STRAIGHT].reverse();
    close(labelCenter(back, 'straight', { at: 0.5, offset: 12 }, SIZE), {
      x: 100,
      y: 12,
    });
  });

  it('measures along every stretch, square to the one that holds it', () => {
    // On the first stretch.
    close(labelCenter(ELBOW, 'orthogonal', { at: 0.2, offset: 5 }, SIZE), {
      x: 60,
      y: -5,
    });
    // On the middle stretch, travelling down: left is to the right.
    close(labelCenter(ELBOW, 'orthogonal', { at: 0.5, offset: 5 }, SIZE), {
      x: 105,
      y: 50,
    });
    // On the last stretch.
    close(labelCenter(ELBOW, 'orthogonal', { at: 0.8, offset: -5 }, SIZE), {
      x: 140,
      y: 105,
    });
    // Exactly on a corner: the stretch it ends.
    close(labelCenter(ELBOW, 'orthogonal', { at: 1 / 3, offset: 5 }, SIZE), {
      x: 100,
      y: -5,
    });
  });

  it('measures a curve along the curve as drawn', () => {
    const points: Point[] = [
      { x: 0, y: 0 },
      { x: 200, y: 120 },
    ];
    const line = drawnLine(points, 'curved');
    expect(line.length).toBeGreaterThan(2);
    // The middle of an S-curve between two points is the middle of its
    // ends, by symmetry.
    close(labelCenter(points, 'curved', { at: 0.5 }, SIZE), { x: 100, y: 60 });
    // Every other place lies on the drawn curve.
    const p = labelCenter(points, 'curved', { at: 0.3 }, SIZE);
    const back = labelPlaceAt(points, 'curved', p);
    expect(back.at).toBeCloseTo(0.3, 6);
    expect(back.offset).toBeCloseTo(0, 6);
    // And a curve through three points passes through the middle one.
    const three: Point[] = [
      { x: 0, y: 0 },
      { x: 100, y: 60 },
      { x: 200, y: 0 },
    ];
    const q = labelCenter(three, 'curved', { at: 0.5 }, SIZE);
    close(q, { x: 100, y: 60 });
  });

  it('keeps the box clear of each end, and a short line holds it in the middle', () => {
    // Half the width plus the room at each end.
    const room = SIZE.w / 2 + END_ROOM;
    close(labelCenter(STRAIGHT, 'straight', { at: 0 }, SIZE), {
      x: room,
      y: 0,
    });
    close(labelCenter(STRAIGHT, 'straight', { at: 1 }, SIZE), {
      x: 200 - room,
      y: 0,
    });
    const short: Point[] = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ];
    close(labelCenter(short, 'straight', { at: 0.1, offset: 4 }, SIZE), {
      x: 15,
      y: -4,
    });
  });

  it('moves a label that would cover a node aside by the least, at the same fraction', () => {
    // A node just below the line where the label would sit.
    const node: Rect = { x: 80, y: 4, w: 40, h: 30 };
    const c = labelCenter(STRAIGHT, 'straight', { at: 0.5 }, SIZE, [node]);
    // Above the line, its bottom at the node's top or above.
    expect(c.x).toBe(100);
    expect(c.y + SIZE.h / 2).toBeLessThanOrEqual(node.y);
    expect(c.y).toBeGreaterThan(-SIZE.h);
    // A node just above clears it the other way.
    const above: Rect = { x: 80, y: -34, w: 40, h: 30 };
    const d = labelCenter(STRAIGHT, 'straight', { at: 0.5 }, SIZE, [above]);
    expect(d.y - SIZE.h / 2).toBeGreaterThanOrEqual(above.y + above.h);
    // One that covers nothing stays as given.
    close(
      labelCenter(STRAIGHT, 'straight', { at: 0.5 }, SIZE, [
        { x: 0, y: 200, w: 10, h: 10 },
      ]),
      {
        x: 100,
        y: 0,
      }
    );
  });
});

describe('labelPlaceAt', () => {
  it('gives back the place a centre was put at', () => {
    for (const place of [
      { at: 0.2, offset: 7 },
      { at: 0.5, offset: -9 },
      { at: 0.75, offset: 0 },
    ]) {
      const c = labelCenter(ELBOW, 'orthogonal', place, SIZE);
      const back = labelPlaceAt(ELBOW, 'orthogonal', c);
      expect(back.at).toBeCloseTo(place.at, 6);
      expect(back.offset).toBeCloseTo(place.offset, 6);
    }
  });
});

describe('a set label among automatic ones', () => {
  it('is drawn where it is set, and the others keep clear of it', () => {
    const g: { nodes: []; groups: []; edges: EdgePath[] } = {
      nodes: [],
      groups: [],
      edges: [
        { id: 'a', points: STRAIGHT.map(p => ({ ...p })) },
        { id: 'b', points: STRAIGHT.map(p => ({ ...p })) },
      ],
    };
    placeLabels(g, {
      edges: [
        { id: 'a', from: 'x', to: 'y' },
        { id: 'b', from: 'x', to: 'y', labelAt: 0.5 },
      ],
      nodes: [],
      labels: new Map([
        ['a', SIZE],
        ['b', SIZE],
      ]),
      titles: new Map(),
    });
    const [a, b] = g.edges as [EdgePath, EdgePath];
    expect(b.label).toEqual({ x: 80, y: -10, w: 40, h: 20 });
    // The automatic label would have taken the middle; it is placed round
    // the set one instead.
    const al = a.label as Rect;
    const bl = b.label as Rect;
    const overlap =
      al.x < bl.x + bl.w &&
      bl.x < al.x + al.w &&
      al.y < bl.y + bl.h &&
      bl.y < al.y + al.h;
    expect(overlap).toBe(false);
  });

  it('ignores an offset without a place, as the format says', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0 },
        { id: 'b', label: 'B', x: 400, y: 0 },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b', label: 'go', labelOffset: 30 }],
    };
    const plain: DiagramDoc = {
      ...doc,
      edges: [{ id: 'e', from: 'a', to: 'b', label: 'go' }],
    };
    const shapes = shapeRegistry();
    const one = await layoutDoc(doc, testSizes(doc, shapes), { shapes });
    const two = await layoutDoc(plain, testSizes(plain, shapes), { shapes });
    if (!one.ok || !two.ok) throw new Error('not laid out');
    expect(one.geometry.edges[0]?.label).toEqual(two.geometry.edges[0]?.label);
  });

  it('keeps its fraction when its line is routed again', async () => {
    const shapes = shapeRegistry();
    const at = (bx: number) => {
      const doc: DiagramDoc = {
        version: 1,
        nodes: [
          { id: 'a', label: 'A', x: 0, y: 0 },
          { id: 'b', label: 'B', x: bx, y: 160 },
        ],
        edges: [
          {
            id: 'e',
            from: 'a',
            to: 'b',
            label: 'go',
            labelAt: 0.25,
            labelOffset: 10,
          },
        ],
      };
      return layoutDoc(doc, testSizes(doc, shapes), { shapes });
    };
    for (const bx of [300, 500]) {
      const out = await at(bx);
      if (!out.ok) throw new Error('not laid out');
      const path = out.geometry.edges[0];
      if (!path?.label) throw new Error('no label');
      const c = {
        x: path.label.x + path.label.w / 2,
        y: path.label.y + path.label.h / 2,
      };
      const back = labelPlaceAt(path.points, 'orthogonal', c);
      expect(back.at).toBeCloseTo(0.25, 2);
      expect(back.offset).toBeCloseTo(10, 1);
    }
  });
});
