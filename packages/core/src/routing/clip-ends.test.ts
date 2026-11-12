import { describe, expect, it } from 'vitest';

import type { Rect } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { geometryProblems } from '../layout/test-checks';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc, Point } from '../model/types';
import { BUILTIN_DEFINITIONS } from '../shapes/builtins';
import { distanceToOutline, flattenPath } from '../shapes/outline';
import { clipEnds } from './clip-ends';

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const OFFSETS = [0.02, 0.1, 0.25, 0.5, 0.75, 0.9, 0.98];

function outlineAt(name: string, box: Rect) {
  const def = BUILTIN_DEFINITIONS.find(d => d.name === name);
  const d = def?.outline(box.w, box.h, { id: 'n', shape: name as never }) ?? '';
  return flattenPath(d).map(p =>
    p.map(q => ({ x: q.x + box.x, y: q.y + box.y }))
  );
}

/** A route arriving square on at `side` of `box`, `f` of the way along it,
 *  with a bend 30 units out (or straight, with `straight`). */
function arriving(
  box: Rect,
  side: (typeof SIDES)[number],
  f: number,
  straight: boolean
): Point[] {
  let end: Point;
  let out: Point;
  if (side === 'top' || side === 'bottom') {
    const x = box.x + f * box.w;
    const y = side === 'top' ? box.y : box.y + box.h;
    end = { x, y };
    out = { x, y: side === 'top' ? y - 30 : y + 30 };
  } else {
    const y = box.y + f * box.h;
    const x = side === 'left' ? box.x : box.x + box.w;
    end = { x, y };
    out = { x: side === 'left' ? x - 30 : x + 30, y };
  }
  if (straight) return [out, end];
  const across =
    side === 'top' || side === 'bottom'
      ? { x: out.x - 40, y: out.y }
      : { x: out.x, y: out.y - 40 };
  return [across, out, end];
}

function orthogonal(points: Point[]): boolean {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    if (a.x !== b.x && a.y !== b.y) return false;
  }
  return true;
}

describe('edge ends on outlines', () => {
  for (const def of BUILTIN_DEFINITIONS) {
    it(`meet the outline of ${def.name} from every side`, () => {
      const box = { x: 100, y: 100, w: def.size.w, h: def.size.h };
      const polys = outlineAt(def.name, box);
      const misses: string[] = [];
      for (const side of SIDES)
        for (const f of OFFSETS)
          for (const straight of [false, true]) {
            const route = arriving(box, side, f, straight);
            const clipped = clipEnds(route, undefined, polys);
            const end = clipped[clipped.length - 1] as Point;
            const what = `${side} ${f}${straight ? ' straight' : ''}`;
            if (distanceToOutline(polys, end) > 0.5)
              misses.push(`${what}: off the outline`);
            if (!orthogonal(clipped)) misses.push(`${what}: not orthogonal`);
            // The first point, on the far end, never moves.
            if (clipped[0]?.x !== route[0]?.x || clipped[0]?.y !== route[0]?.y)
              misses.push(`${what}: moved the other end`);
          }
      expect(misses).toEqual([]);
    });
  }

  it('moves an end on a straight line in or out, and nothing else', () => {
    const diamond = outlineAt('diamond', { x: 0, y: 0, w: 100, h: 80 });
    expect(
      clipEnds(
        [
          { x: 50, y: -30 },
          { x: 50, y: 0 },
        ],
        undefined,
        diamond
      )
    ).toEqual([
      { x: 50, y: -30 },
      { x: 50, y: 0 },
    ]);
    // Off centre, the end goes down to the slanted side.
    expect(
      clipEnds(
        [
          { x: 75, y: -30 },
          { x: 75, y: 0 },
        ],
        undefined,
        diamond
      )
    ).toEqual([
      { x: 75, y: -30 },
      { x: 75, y: 20 },
    ]);
    // An end past the corner of the box's line slides in, with its bend.
    const slid = clipEnds(
      [
        { x: 0, y: -50 },
        { x: 120, y: -50 },
        { x: 120, y: 0 },
      ],
      undefined,
      outlineAt('circle', { x: 0, y: 0, w: 100, h: 100 })
    );
    expect(slid[1]?.x).toBe(slid[2]?.x);
    expect(slid[2]?.x).toBe(99);
  });

  it('leaves ends on groups alone', () => {
    const route = [
      { x: 0, y: 0 },
      { x: 0, y: 10 },
    ];
    expect(clipEnds(route, undefined, undefined)).toEqual(route);
  });
});

describe('every built-in shape through layout', () => {
  // A lifeline makes the document a sequence diagram, which is not laid out.
  for (const def of BUILTIN_DEFINITIONS.filter(d => d.name !== 'lifeline')) {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'hub', shape: def.name as never },
        { id: 'a' },
        { id: 'b' },
        { id: 'c' },
      ],
      edges: [
        { id: 'in1', from: 'a', to: 'hub' },
        { id: 'in2', from: 'b', to: 'hub' },
        { id: 'out1', from: 'hub', to: 'c', label: 'yes' },
        { id: 'out2', from: 'hub', to: 'a' },
        { id: 'loop', from: 'hub', to: 'hub' },
        { id: 'side', from: 'b', to: 'hub', toPort: 'left' },
      ],
    };
    it(`ends every edge on ${def.name}'s outline, laid out and placed`, async () => {
      for (const direction of ['TB', 'LR'] as const) {
        const d = { ...doc, direction };
        const out = await layoutDoc(d, testSizes(d));
        if (!out.ok) throw new Error('not laid out');
        expect(geometryProblems(d, out.geometry)).toEqual([]);
        // The same positions again, as a placed document.
        const placed: DiagramDoc = {
          ...d,
          nodes: d.nodes.map(n => {
            const box = out.geometry.nodes.find(b => b.id === n.id) as Rect;
            return { ...n, x: box.x, y: box.y };
          }),
        };
        const again = await layoutDoc(placed, testSizes(placed));
        if (!again.ok) throw new Error('not placed');
        expect(geometryProblems(placed, again.geometry)).toEqual([]);
      }
    });
  }
});
