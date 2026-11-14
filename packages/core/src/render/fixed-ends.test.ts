import { describe, expect, it } from 'vitest';

import type { Geometry, Sizes } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import type { DiagramDoc, Point } from '../model/types';
import { createEditRouter } from '../routing/edit-router';
import { DEFAULT_STROKE, headWidth } from '../routing/ends';
import { measure } from '../svg/measure/measure';
import { renderSvg } from '../svg/render/render-svg';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { prepareRender, renderDiagram } from './render';
import {
  endsOfPaths,
  endsOfSvg,
  expectedEnds,
  FIXED_SHAPES,
  fixedEndsDoc,
  placedFixedEndsDoc,
  TAG,
} from './test-fixed-ends';

/* One rule for where a fixed end is drawn, held across every drawer: the
   router over positions, the plain lines, ELK's routes and a fresh layout
   that chooses between them, the editing router before and after a node
   moves and when a place changes, and the SVG string. The PNG entry, the
   command line and the editor's carried lines hold the same in their own
   packages. */

const OPTIONS = { shapes: [TAG] };
const MEASURER = createTableMeasurer(DEFAULT_FACES);

function sizesOf(doc: DiagramDoc): Sizes {
  return measure(doc, { shapes: FIXED_SHAPES, measurer: MEASURER }).sizes;
}

async function prepared(doc: DiagramDoc, routes?: 'elk' | 'router') {
  const out = await prepareRender(JSON.stringify(doc), {
    ...OPTIONS,
    ...(routes ? { routes } : {}),
  });
  if (out.status !== 'ok') throw new Error(out.status);
  return out;
}

function holds(
  doc: DiagramDoc,
  geometry: Pick<Geometry, 'nodes'>,
  drawn: Map<string, [Point, Point]>
): void {
  const want = expectedEnds(doc, geometry.nodes);
  expect(want.size).toBe(doc.edges.length);
  for (const [id, ends] of want) expect(drawn.get(id), id).toEqual(ends);
}

describe('a fixed end, for every drawer', () => {
  it('the router over positions, and the SVG string', async () => {
    const doc = placedFixedEndsDoc();
    const out = await prepared(doc);
    holds(doc, out.geometry, endsOfPaths(out.geometry.edges));
    holds(doc, out.geometry, endsOfSvg(renderSvg(out.scene)));
    const svg = await renderDiagram(JSON.stringify(doc), OPTIONS);
    if (svg.status !== 'ok') throw new Error(svg.status);
    holds(doc, out.geometry, endsOfSvg(svg.svg));
  });

  it.each(['straight', 'curved'] as const)(
    'the plain %s line',
    async routing => {
      const doc = placedFixedEndsDoc(routing);
      const out = await prepared(doc);
      holds(doc, out.geometry, endsOfPaths(out.geometry.edges));
    }
  );

  it('ELK’s routes, and a fresh layout, which takes the router’s', async () => {
    const doc = fixedEndsDoc();
    const elk = await prepared(doc, 'elk');
    holds(doc, elk.geometry, endsOfPaths(elk.geometry.edges));
    holds(doc, elk.geometry, endsOfSvg(renderSvg(elk.scene)));
    const auto = await layoutDoc(doc, sizesOf(doc), {
      shapes: FIXED_SHAPES,
      worker: false,
    });
    if (!auto.ok) throw new Error(auto.reason);
    expect(auto.routes).toBe('router');
    holds(doc, auto.geometry, endsOfPaths(auto.geometry.edges));
  });

  it('the editing router, as a node moves and moves back', async () => {
    const doc = placedFixedEndsDoc();
    const out = await prepared(doc);
    const sizes = sizesOf(doc);
    const r = createEditRouter(doc, out.geometry, sizes, {
      shapes: FIXED_SHAPES,
    });
    holds(doc, out.geometry, endsOfPaths(r.paths()));
    const nodes = out.geometry.nodes.map(n =>
      n.id === 'diamond' ? { ...n, x: n.x + 46, y: n.y - 18 } : n
    );
    const box = nodes.find(n => n.id === 'diamond');
    if (!box) throw new Error('no diamond');
    r.move([{ id: 'diamond', x: box.x, y: box.y }]);
    r.step();
    holds(doc, { nodes }, endsOfPaths(r.paths()));
    r.settle();
    holds(doc, { nodes }, endsOfPaths(r.paths()));
    const back = out.geometry.nodes.find(n => n.id === 'diamond');
    if (!back) throw new Error('no diamond');
    r.move([{ id: 'diamond', x: back.x, y: back.y }]);
    r.settle();
    r.commit();
    holds(doc, out.geometry, endsOfPaths(r.paths()));
    // A router made for the picture as it was drawn, after an undo, keeps
    // the ends where they are.
    const again = createEditRouter(doc, out.geometry, sizes, {
      shapes: FIXED_SHAPES,
      drawn: { doc, boxes: out.geometry, paths: out.geometry.edges },
    });
    holds(doc, out.geometry, endsOfPaths(again.paths()));
  });

  it('the editing router, when a place changes', async () => {
    const doc = placedFixedEndsDoc();
    const out = await prepared(doc);
    const next: DiagramDoc = {
      ...doc,
      edges: doc.edges.map(e => (e.id === 'b' ? { ...e, fromAt: 0.1 } : e)),
    };
    const r = createEditRouter(next, out.geometry, sizesOf(next), {
      shapes: FIXED_SHAPES,
      drawn: { doc, boxes: out.geometry, paths: out.geometry.edges },
    });
    holds(next, out.geometry, endsOfPaths(r.paths()));
    // A place set through `reshape`, as a gesture would hand it on.
    const s = createEditRouter(doc, out.geometry, sizesOf(doc), {
      shapes: FIXED_SHAPES,
    });
    s.reshape(next.edges.filter(e => e.id === 'b'));
    s.step();
    s.settle();
    holds(next, out.geometry, endsOfPaths(s.paths()));
  });
});

describe('heads sharing the middle of a side', () => {
  const doc = (count: number, head?: 'triangle'): DiagramDoc => ({
    version: 1,
    kind: 'class',
    nodes: [
      { id: 'base', label: 'Animal' },
      ...['dog', 'cat', 'cow'].slice(0, count).map(id => ({ id, label: id })),
    ],
    edges: ['dog', 'cat', 'cow'].slice(0, count).map(id => ({
      id: `to-${id}`,
      from: 'base',
      to: id,
      fromPort: 'bottom' as const,
      toPort: 'top' as const,
      toHead: 'none' as const,
      ...(head ? { fromHead: head } : {}),
    })),
  });

  it.each([2, 3])(
    'keeps %i triangles clear by their width, by ELK and by the router',
    async count => {
      const width = headWidth('triangle', DEFAULT_STROKE) as number;
      for (const routes of ['elk', 'router'] as const) {
        for (const head of ['triangle', undefined] as const) {
          const out = await prepared(doc(count, head), routes);
          const xs = out.geometry.edges
            .map(e => (e.points[0] as Point).x)
            .sort((a, b) => a - b);
          expect(xs).toHaveLength(count);
          for (let k = 1; k < xs.length; k++) {
            const gap = (xs[k] as number) - (xs[k - 1] as number);
            // Heads: half of each, then the spacing, so their drawn boxes
            // keep 8 between them. Plain tails: the router's 16 as before,
            // and ELK's own row, which is wider than the spacing.
            if (head) expect(gap).toBeCloseTo(width + 8, 1);
            else if (routes === 'router') expect(gap).toBeCloseTo(16, 1);
            else expect(gap).toBeGreaterThanOrEqual(8);
          }
        }
      }
    }
  );
});
