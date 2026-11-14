import { describe, expect, it } from 'vitest';
import { duplicate, paste } from '../commands/insert';
import { contextFor } from '../commands/model';
import type { Geometry, Sizes } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import type { DiagramDoc } from '../model/types';
import { applyOps } from '../ops/apply';
import { createEditRouter } from '../routing/edit-router';
import { shapeRegistry } from '../shapes/registry';
import { withCorners } from '../shapes/with-corners';
import { measure } from '../svg/measure/measure';
import { renderSvg } from '../svg/render/render-svg';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { prepareRender, renderDiagram } from './render';
import {
  expectedLabels,
  labelPlacesDoc,
  labelsOfPaths,
  labelsOfSvg,
  placedLabelPlacesDoc,
  sameLabels,
} from './test-label-places';

/* One rule for where a label set by hand is drawn, held across every
   drawer: the router over positions with the plain straight and curved
   lines, ELK's routes and a fresh layout, the editing router as a node
   moves and when a place changes, and the SVG string. The PNG entry, the
   command line and the editor's carried lines hold the same in their own
   packages. */

const SHAPES = withCorners(shapeRegistry(), undefined);
const MEASURER = createTableMeasurer(DEFAULT_FACES);

function sizesOf(doc: DiagramDoc): Sizes {
  return measure(doc, { shapes: SHAPES, measurer: MEASURER }).sizes;
}

async function prepared(doc: DiagramDoc, routes?: 'elk' | 'router') {
  const out = await prepareRender(JSON.stringify(doc), {
    ...(routes ? { routes } : {}),
  });
  if (out.status !== 'ok') throw new Error(out.status);
  return out;
}

function holds(
  doc: DiagramDoc,
  g: Pick<Geometry, 'nodes' | 'edges'>,
  drawn: Map<string, { x: number; y: number }>
): void {
  const want = expectedLabels(doc, g.edges, g.nodes);
  expect(want.size).toBe(doc.edges.filter(e => e.labelAt !== undefined).length);
  sameLabels(want, drawn, (ok, message) => expect(ok, message).toBe(true));
}

describe('a label set by hand, for every drawer', () => {
  it('the router over positions, the plain lines, and the SVG string', async () => {
    const doc = placedLabelPlacesDoc();
    const out = await prepared(doc);
    holds(doc, out.geometry, labelsOfPaths(out.geometry.edges));
    holds(doc, out.geometry, labelsOfSvg(renderSvg(out.scene)));
    const svg = await renderDiagram(JSON.stringify(doc));
    if (svg.status !== 'ok') throw new Error(svg.status);
    holds(doc, out.geometry, labelsOfSvg(svg.svg));
  });

  it('is drawn beside its line where it would cover a node', async () => {
    const doc = placedLabelPlacesDoc();
    const out = await prepared(doc);
    const label = out.geometry.edges.find(e => e.id === 'ad')?.label;
    if (!label) throw new Error('no label');
    for (const n of out.geometry.nodes)
      expect(
        label.x < n.x + n.w &&
          n.x < label.x + label.w &&
          label.y < n.y + n.h &&
          n.y < label.y + label.h,
        n.id
      ).toBe(false);
  });

  it('keeps automatic labels off a set one', async () => {
    const doc = placedLabelPlacesDoc();
    const out = await prepared(doc);
    const boxes = out.geometry.edges.filter(e => e.label);
    const set = new Set(
      doc.edges.filter(e => e.labelAt !== undefined).map(e => e.id)
    );
    for (const a of boxes)
      for (const b of boxes) {
        if (a === b || set.has(a.id) || !set.has(b.id)) continue;
        const p = a.label;
        const q = b.label;
        if (!p || !q) continue;
        expect(
          p.x < q.x + q.w &&
            q.x < p.x + p.w &&
            p.y < q.y + q.h &&
            q.y < p.y + p.h,
          `${a.id} over ${b.id}`
        ).toBe(false);
      }
  });

  it('ELK’s routes, and a fresh layout', async () => {
    const doc = labelPlacesDoc();
    const elk = await prepared(doc, 'elk');
    holds(doc, elk.geometry, labelsOfPaths(elk.geometry.edges));
    holds(doc, elk.geometry, labelsOfSvg(renderSvg(elk.scene)));
    const auto = await layoutDoc(doc, sizesOf(doc), {
      shapes: SHAPES,
      worker: false,
    });
    if (!auto.ok) throw new Error(auto.reason);
    holds(doc, auto.geometry, labelsOfPaths(auto.geometry.edges));
  });

  it('the editing router, as a node moves and moves back', async () => {
    const doc = placedLabelPlacesDoc();
    const out = await prepared(doc);
    const sizes = sizesOf(doc);
    const r = createEditRouter(doc, out.geometry, sizes, { shapes: SHAPES });
    holds(doc, out.geometry, labelsOfPaths(r.paths()));
    const nodes = out.geometry.nodes.map(n =>
      n.id === 'b' ? { ...n, x: n.x + 60, y: n.y - 30 } : n
    );
    const box = nodes.find(n => n.id === 'b');
    if (!box) throw new Error('no b');
    r.move([{ id: 'b', x: box.x, y: box.y }]);
    r.step();
    holds(doc, { nodes, edges: r.paths() }, labelsOfPaths(r.paths()));
    r.settle();
    holds(doc, { nodes, edges: r.paths() }, labelsOfPaths(r.paths()));
    r.commit();
    // Bent by hand: the label keeps its fraction of the new line.
    const bent = r.labelled('ab', [
      { x: 64, y: 28 },
      { x: 200, y: 28 },
      { x: 200, y: -80 },
      { x: box.x, y: -80 },
      { x: box.x, y: box.y },
    ]);
    if (!bent) throw new Error('not labelled');
    holds(
      { ...doc, edges: doc.edges.filter(e => e.id === 'ab') },
      { nodes, edges: [bent] },
      labelsOfPaths([bent])
    );
  });

  it('the editing router, when a place changes or is given back', async () => {
    const doc = placedLabelPlacesDoc();
    const out = await prepared(doc);
    const next: DiagramDoc = {
      ...doc,
      edges: doc.edges.map(e =>
        e.id === 'ab' ? { ...e, labelAt: 0.7, labelOffset: -20 } : e
      ),
    };
    const r = createEditRouter(next, out.geometry, sizesOf(next), {
      shapes: SHAPES,
      drawn: { doc, boxes: out.geometry, paths: out.geometry.edges },
    });
    holds(next, out.geometry, labelsOfPaths(r.paths()));
    // Given back: placed by the placer, round the others, not where it
    // was set and not kept where it was drawn.
    const back: DiagramDoc = {
      ...doc,
      edges: doc.edges.map(e => {
        if (e.id !== 'ab') return e;
        const { labelAt: _a, labelOffset: _o, ...rest } = e;
        return rest;
      }),
    };
    const s = createEditRouter(back, out.geometry, sizesOf(back), {
      shapes: SHAPES,
      drawn: { doc, boxes: out.geometry, paths: out.geometry.edges },
    });
    const was = out.geometry.edges.find(p => p.id === 'ab')?.label;
    const now = s.paths().find(p => p.id === 'ab');
    expect(now?.label).toBeDefined();
    expect(now?.label).not.toEqual(was);
    // On its own line, as the placer puts an automatic label.
    const l = now?.label;
    if (!l || !now) throw new Error('no label');
    const c = { x: l.x + l.w / 2, y: l.y + l.h / 2 };
    const on = now.points.some((p, i) => {
      const q = now.points[i + 1];
      return (
        !!q &&
        Math.min(p.x, q.x) - 0.5 <= c.x &&
        c.x <= Math.max(p.x, q.x) + 0.5 &&
        Math.min(p.y, q.y) - 0.5 <= c.y &&
        c.y <= Math.max(p.y, q.y) + 0.5
      );
    });
    expect(on).toBe(true);
  });
});

describe('a label set by hand through its line’s changes', () => {
  it('is kept by duplicating and pasting', () => {
    const doc = placedLabelPlacesDoc();
    const ids = ['a', 'b', 'ab'];
    const dup = duplicate(contextFor(doc), { ids });
    const added = dup.ops.flatMap(o =>
      o.op === 'add' && o.edge ? [o.edge] : []
    );
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ labelAt: 0.3, labelOffset: 14 });
    const edge = doc.edges.find(e => e.id === 'ab');
    if (!edge) throw new Error('no ab');
    const pasted = paste(contextFor(doc), {
      elements: {
        nodes: doc.nodes.filter(n => n.id === 'a' || n.id === 'b'),
        edges: [edge],
        groups: [],
      },
    });
    const out = applyOps(doc, pasted.ops);
    if (!out.ok) throw new Error('not applied');
    const copies = out.doc.edges.filter(
      e => e.id !== 'ab' && e.label === 'left'
    );
    expect(copies[0]).toMatchObject({ labelAt: 0.3, labelOffset: 14 });
  });

  it('stays at its fraction of a line that ends on a collapsed frame', async () => {
    const doc = placedLabelPlacesDoc();
    const folded: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'b' ? { ...n, group: 'g' } : n)),
      groups: [{ id: 'g', label: 'G', collapsed: true }],
    };
    const out = await prepared(folded);
    holds(folded, out.geometry, labelsOfPaths(out.geometry.edges));
  });
});
