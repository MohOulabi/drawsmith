/* The layout the docs give a reader to copy (`site/examples/custom-layout/lib/grid-layout.ts`),
   run through `layoutDoc` as a host's own: its places, the lines it draws
   itself, the lines it leaves to the router, and a diagram that grows from
   the drawing before. The example is imported as the page shows it. */

import { describe, expect, it } from 'vitest';
import { layoutDoc } from '../packages/core/src/layout/index';
import { testSizes } from '../packages/core/src/layout/test-sizes';
import { editingOf } from '../packages/core/src/model/editing';
import type { DiagramDoc } from '../packages/core/src/model/types';
import { gridLayout } from '../site/examples/custom-layout/lib/grid-layout';

const GRID = [gridLayout({ columns: 3, cell: { w: 200, h: 100 } })];
const OPTIONS = { layouts: GRID, defaultLayout: 'custom:grid' } as const;

function steps(...names: string[]): DiagramDoc {
  return {
    version: 1,
    nodes: names.map(id => ({ id, w: 100, h: 40 })),
    edges: [
      ...names.slice(1).map((id, i) => ({
        id: `${names[i]}-${id}`,
        from: names[i] as string,
        to: id,
      })),
      { id: 'back', from: names.at(-1) as string, to: names[0] as string },
    ],
  };
}

async function laid(doc: DiagramDoc, more = {}) {
  const out = await layoutDoc(doc, testSizes(doc), { ...OPTIONS, ...more });
  if (!out.ok) throw new Error(out.reason);
  return out;
}

describe('the grid layout of the docs', () => {
  it('places every node in its cell, as the host’s default layout', async () => {
    const out = await laid(steps('a', 'b', 'c', 'd'));
    expect(out.method).toBe('custom:grid');
    expect(out.geometry.nodes.map(n => [n.id, n.x, n.y])).toEqual([
      ['a', 50, 30],
      ['b', 250, 30],
      ['c', 450, 30],
      ['d', 50, 130],
    ]);
  });

  it('draws lines between neighbours itself and leaves the rest to the router', async () => {
    const out = await laid(steps('a', 'b', 'c', 'd'));
    const points = (id: string) =>
      out.geometry.edges.find(e => e.id === id)?.points;
    // Straight from side to facing side, exactly as the layout gave them.
    expect(points('a-b')).toEqual([
      { x: 150, y: 50 },
      { x: 250, y: 50 },
    ]);
    expect(points('b-c')).toEqual([
      { x: 350, y: 50 },
      { x: 450, y: 50 },
    ]);
    // `d` is under `a`, so the grid draws the line back up as well, and
    // the router draws the one from `c` across to `d`.
    expect(points('back')).toEqual([
      { x: 100, y: 130 },
      { x: 100, y: 70 },
    ]);
    expect(points('c-d')?.length).toBeGreaterThan(1);
    expect(out.notes).toEqual([
      {
        code: 'custom-layout-note',
        severity: 'warning',
        message: 'The grid drew 3 of 4 lines itself. The router drew the rest.',
      },
    ]);
  });

  it('grows from the drawing before: kept nodes keep their cells', async () => {
    const first = await laid(steps('a', 'b', 'c', 'd'));
    // `b` goes and `e` arrives.
    const next = steps('a', 'c', 'd', 'e');
    const grown = await laid(next, { previous: first.geometry });
    expect(grown.geometry.nodes.map(n => [n.id, n.x, n.y])).toEqual([
      ['a', 50, 30],
      ['c', 450, 30],
      ['d', 50, 130],
      // The cell `b` left is the first free one.
      ['e', 250, 30],
    ]);
    // Laid out afresh, everything closes up.
    const fresh = await laid(next);
    expect(fresh.geometry.nodes.map(n => n.x)).toEqual([50, 250, 450, 50]);
  });

  it('says what an editor may offer', () => {
    expect(editingOf(steps('a', 'b'), null, OPTIONS)).toEqual({
      byPosition: false,
      bySize: false,
      model: 'custom:grid',
      drawnAs: null,
      bends: false,
      ends: true,
    });
  });
});
