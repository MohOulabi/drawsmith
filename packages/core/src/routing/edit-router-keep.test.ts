import { describe, expect, it } from 'vitest';

import type { EdgePath, Geometry, NodeBox, Rect } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Point } from '../model/types';
import { here, readText } from '../schema/test-files';
import { createEditRouter, type EditRouter } from './edit-router';
import { routeDoc } from './route-doc';
import { labelsOffLines, routingProblems } from './test-checks';

/* The editing router seeded with the paths a picture shows: an edit
   changes only the routes it has to. An edge may change when an end of it
   moved, or when its drawn route now comes closer than the clearance to a
   box that moved; every other edge keeps its points and its label. */

const CORPUS = here('../../../../corpus');
const CLEAR = 11.5;

async function architecture(): Promise<{
  doc: DiagramDoc;
  g: Geometry;
  sizes: ReturnType<typeof testSizes>;
}> {
  const read = fromMermaid(
    readText(`${CORPUS}/mermaid/flowchart/architecture.mmd`)
  );
  if (read.status !== 'ok') throw new Error('not read');
  const sizes = testSizes(read.doc);
  // ELK's routes, which the router would not draw, so the seeded router
  // is seen to keep what it is given.
  const out = await layoutDoc(read.doc, sizes, { routes: 'elk' });
  if (!out.ok) throw new Error('not laid out');
  // Positions written in, as the editor writes them.
  const at = new Map(out.geometry.nodes.map(n => [n.id, n]));
  const doc = {
    ...read.doc,
    nodes: read.doc.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: b.x, y: b.y } : n;
    }),
  };
  return { doc, g: out.geometry, sizes };
}

function seeded(
  doc: DiagramDoc,
  g: Geometry,
  sizes: ReturnType<typeof testSizes>
): EditRouter {
  return createEditRouter(doc, g, sizes, {
    drawn: { doc, boxes: g, paths: g.edges },
  });
}

function near(points: readonly Point[], r: Rect, by: number): boolean {
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1] as Point;
    const q = points[i] as Point;
    if (
      Math.max(p.x, q.x) > r.x - by &&
      Math.min(p.x, q.x) < r.x + r.w + by &&
      Math.max(p.y, q.y) > r.y - by &&
      Math.min(p.y, q.y) < r.y + r.h + by
    )
      return true;
  }
  return false;
}

/** Drags `id` by (dx, dy) over `frames` frames of one edge each, rests
 *  until nothing waits, settles and ends the edit. Gives what each part
 *  changed. */
function drag(
  r: EditRouter,
  box: NodeBox,
  dx: number,
  dy: number,
  frames = 12
): { during: Set<string>; settled: Set<string> } {
  const during = new Set<string>();
  for (let f = 1; f <= frames; f++) {
    r.move([
      {
        id: box.id,
        x: box.x + (dx * f) / frames,
        y: box.y + (dy * f) / frames,
      },
    ]);
    for (const p of r.step(() => true).changed) during.add(p.id);
  }
  for (let i = 0; i < 100; i++) {
    const s = r.step();
    for (const p of s.changed) during.add(p.id);
    if (s.done) break;
  }
  const settled = new Set(r.settle().map(p => p.id));
  r.commit();
  return { during, settled };
}

function changedIds(
  before: readonly EdgePath[],
  after: readonly EdgePath[]
): string[] {
  const was = new Map(before.map(p => [p.id, p]));
  return after
    .filter(p => JSON.stringify(p) !== JSON.stringify(was.get(p.id)))
    .map(p => p.id);
}

describe('an editing router seeded with drawn paths', () => {
  it('keeps every drawn path as it is', async () => {
    const { doc, g, sizes } = await architecture();
    // The first picture may hold another routing's paths than the router's.
    expect(routeDoc(doc, g, sizes)).not.toEqual(g.edges);
    expect(seeded(doc, g, sizes).paths()).toEqual(g.edges);
  });

  it('changes no path when a box that touches nothing moves', async () => {
    const { doc, g, sizes } = await architecture();
    const right = Math.max(...g.nodes.map(n => n.x + n.w));
    const lone: NodeBox = { id: 'lone', x: right + 300, y: 0, w: 100, h: 40 };
    const doc2 = {
      ...doc,
      nodes: [...doc.nodes, { id: 'lone', x: lone.x, y: lone.y }],
    };
    const g2 = { ...g, nodes: [...g.nodes, lone] };
    const r = seeded(doc2, g2, sizes);
    const { during, settled } = drag(r, lone, 60, 80);
    expect([...during, ...settled]).toEqual([]);
    expect(r.paths()).toEqual(g.edges);
  });

  it('changes only the edges at a moved box and those it comes near, and keeps labels on their lines', async () => {
    const { doc, g, sizes } = await architecture();
    for (const id of ['AUTH', 'ORD', 'PAY', 'GW', 'Q']) {
      const r = seeded(doc, g, sizes);
      const box = g.nodes.find(n => n.id === id) as NodeBox;
      const { during, settled } = drag(r, box, 120, 60);
      const moved = { ...box, x: box.x + 120, y: box.y + 60 };
      const allowed = new Set(
        doc.edges
          .filter(e => {
            const was = g.edges.find(p => p.id === e.id) as EdgePath;
            return (
              e.from === id || e.to === id || near(was.points, moved, CLEAR)
            );
          })
          .map(e => e.id)
      );
      const changed = changedIds(g.edges, r.paths());
      expect(
        changed.filter(c => !allowed.has(c)),
        id
      ).toEqual([]);
      // The settle on drop touches only what the drag changed.
      expect(
        [...settled].filter(c => !during.has(c)),
        id
      ).toEqual([]);
      const after: Geometry = {
        ...g,
        nodes: g.nodes.map(n => (n.id === id ? moved : n)),
        edges: r.paths(),
      };
      const movedDoc = {
        ...doc,
        nodes: doc.nodes.map(n =>
          n.id === id ? { ...n, x: moved.x, y: moved.y } : n
        ),
      };
      expect(routingProblems(movedDoc, after), id).toEqual([]);
      expect(labelsOffLines(after), id).toEqual([]);
    }
  });

  it('gives a crossed edge back its route and label once the box has gone', async () => {
    const { doc, g, sizes } = await architecture();
    const q = g.nodes.find(n => n.id === 'Q') as NodeBox;
    const target = g.edges.find(p => p.id === 'link:8') as EdgePath;
    // A small box that is set down on the middle of order.created's line
    // and carried back to where it was.
    const a = target.points[0] as Point;
    const b = target.points[1] as Point;
    const lone: NodeBox = { id: 'lone', x: q.x, y: q.y + 400, w: 30, h: 20 };
    const doc2 = {
      ...doc,
      nodes: [...doc.nodes, { id: 'lone', x: lone.x, y: lone.y }],
    };
    const g2 = { ...g, nodes: [...g.nodes, lone] };
    const r = seeded(doc2, g2, sizes);
    const on = { x: (a.x + b.x) / 2 - 15, y: (a.y + b.y) / 2 - 10 };
    r.move([{ id: 'lone', ...on }]);
    while (!r.step().done) {
      // Until it has been rerouted round the box.
    }
    expect(changedIds(g.edges, r.paths())).toContain('link:8');
    r.move([{ id: 'lone', x: lone.x, y: lone.y }]);
    r.step();
    r.settle();
    r.commit();
    expect(r.paths()).toEqual(g.edges);
  });

  it('settles nothing that was not marked', async () => {
    const { doc, g, sizes } = await architecture();
    const r = seeded(doc, g, sizes);
    const box = g.nodes.find(n => n.id === 'NOTIF') as NodeBox;
    r.move([{ id: 'NOTIF', x: box.x - 20, y: box.y + 30 }]);
    const touched = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const s = r.step();
      for (const p of s.changed) touched.add(p.id);
      if (s.done) break;
    }
    for (const p of r.settle()) expect(touched.has(p.id), p.id).toBe(true);
    // A second settle with nothing new changes nothing.
    expect(r.settle()).toEqual([]);
  });

  it('keeps the ends of the other edges on a shared side', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'h', x: 0, y: 100, w: 120, h: 160 },
        { id: 't1', x: 400, y: 0 },
        { id: 't2', x: 400, y: 150 },
        { id: 't3', x: 400, y: 300 },
      ],
      edges: [
        { id: 'e1', from: 'h', to: 't1' },
        { id: 'e2', from: 'h', to: 't2' },
        { id: 'e3', from: 'h', to: 't3' },
      ],
    };
    const sizes = testSizes(doc);
    const out = await layoutDoc(doc, sizes, {});
    if (!out.ok) throw new Error('not laid out');
    const g = out.geometry;
    const r = seeded(doc, g, sizes);
    const t2 = g.nodes.find(n => n.id === 't2') as NodeBox;
    drag(r, t2, 0, 40, 4);
    const after = new Map(r.paths().map(p => [p.id, p]));
    for (const id of ['e1', 'e3'])
      expect(after.get(id), id).toEqual(g.edges.find(p => p.id === id));
    const e2 = after.get('e2') as EdgePath;
    const h = g.nodes.find(n => n.id === 'h') as NodeBox;
    // Still on the right side of h, apart from the ends that stayed.
    expect((e2.points[0] as Point).x).toBeCloseTo(h.x + h.w);
    for (const id of ['e1', 'e3']) {
      const end = after.get(id)?.points[0] as Point;
      expect(Math.abs(end.y - (e2.points[0] as Point).y)).toBeGreaterThan(7);
    }
  });
});

describe('an editing router given the picture from before an edit', () => {
  it('routes a new edge round the paths that stay', async () => {
    const { doc, g } = await architecture();
    const next: DiagramDoc = {
      ...doc,
      edges: [...doc.edges, { id: 'new', from: 'W', to: 'AUTH' }],
    };
    const sizes2 = testSizes(next);
    const r = createEditRouter(next, g, sizes2, {
      drawn: { doc, boxes: g, paths: g.edges },
    });
    const paths = r.paths();
    expect(changedIds(g.edges, paths)).toEqual(['new']);
    const after = { ...g, edges: paths };
    expect(routingProblems(next, after)).toEqual([]);
    expect(labelsOffLines(after)).toEqual([]);
  });

  it('changes only the edges a resize has to change', async () => {
    const { doc, g, sizes } = await architecture();
    const box = g.nodes.find(n => n.id === 'AUTH') as NodeBox;
    const grown = { ...box, w: box.w + 40, h: box.h + 30 };
    const next: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'AUTH' ? { ...n, w: grown.w, h: grown.h } : n
      ),
    };
    const g2 = { ...g, nodes: g.nodes.map(n => (n.id === 'AUTH' ? grown : n)) };
    const r = createEditRouter(next, g2, sizes, {
      drawn: { doc, boxes: g, paths: g.edges },
    });
    const allowed = new Set(
      doc.edges
        .filter(e => {
          const was = g.edges.find(p => p.id === e.id) as EdgePath;
          return (
            e.from === 'AUTH' ||
            e.to === 'AUTH' ||
            near(was.points, grown, CLEAR)
          );
        })
        .map(e => e.id)
    );
    const changed = changedIds(g.edges, r.paths());
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.filter(c => !allowed.has(c))).toEqual([]);
    expect(labelsOffLines({ ...g2, edges: r.paths() })).toEqual([]);
  });

  it('keeps every path of a deleted edge’s neighbours', async () => {
    const { doc, g, sizes } = await architecture();
    const next = { ...doc, edges: doc.edges.filter(e => e.id !== 'link:4') };
    const r = createEditRouter(next, g, sizes, {
      drawn: { doc, boxes: g, paths: g.edges },
    });
    expect(r.paths()).toEqual(g.edges.filter(p => p.id !== 'link:4'));
  });

  it('keeps a label where it was when only its size changes, while it fits there', async () => {
    const { doc, sizes } = await architecture();
    // The router's routes, in which order.created runs 3 units under
    // another edge and its label sits just below its line.
    const out = await layoutDoc(doc, sizes, { routes: 'router' });
    if (!out.ok) throw new Error('not laid out');
    const g = out.geometry;
    const id = doc.edges.find(e => e.label === 'order.created')?.id as string;
    const was = g.edges.find(p => p.id === id)?.label as Rect;
    const centre = { x: was.x + was.w / 2, y: was.y + was.h / 2 };
    for (const grow of [2, 30]) {
      const bigger = {
        ...sizes,
        edgeLabels: sizes.edgeLabels.map(l =>
          l.id === id && l.label
            ? { ...l, label: { w: l.label.w + grow, h: l.label.h + 2 } }
            : l
        ),
      };
      const r = createEditRouter(doc, g, bigger, {
        drawn: { doc, boxes: g, paths: g.edges },
      });
      const now = r.paths().find(p => p.id === id)?.label as Rect;
      expect(now.w).toBe(was.w + grow);
      // Centred on the same point, within the rounding of a box's corner.
      expect(Math.abs(now.x + now.w / 2 - centre.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(now.y + now.h / 2 - centre.y)).toBeLessThanOrEqual(0.5);
      // Every other path is as it was.
      expect(changedIds(g.edges, r.paths())).toEqual([id]);
    }
  });

  it('places the labels of a line being reshaped where they are after the drop', async () => {
    // A decision whose two ways out are labelled near it.
    const read = fromMermaid(`flowchart LR
  cart[Cart] --> checkout[Checkout]
  checkout --> paid{Paid?}
  pick[Pick and pack] --> ship[Ship]
  release[Release stock] --> email[Email buyer]
  paid -->|yes| pick
  paid -->|no| release
`);
    if (read.status !== 'ok') throw new Error('not read');
    const sizes = testSizes(read.doc);
    const out = await layoutDoc(read.doc, sizes, {});
    if (!out.ok) throw new Error('not laid out');
    const g = out.geometry;
    const at = new Map(g.nodes.map(n => [n.id, n]));
    const doc = {
      ...read.doc,
      nodes: read.doc.nodes.map(n => {
        const b = at.get(n.id);
        return b ? { ...n, x: b.x, y: b.y } : n;
      }),
    };
    const edge = doc.edges.find(e => e.label === 'no');
    if (!edge) throw new Error('no labelled edge');
    const was = g.edges.find(p => p.id === edge.id) as EdgePath;
    const s = was.points[0] as Point;
    const e = was.points.at(-1) as Point;
    const moved: boolean[] = [];
    // A step put in the line past its label, as a middle handle makes one:
    // the label stays, and the drop gives what the drag showed.
    for (const [x, by] of [
      [620, 16],
      [620, 30],
    ] as const) {
      const r = createEditRouter(doc, g, sizes, {
        drawn: { doc, boxes: g, paths: g.edges },
      });
      const points = [
        s,
        { x, y: s.y },
        { x, y: e.y + by },
        { x: e.x, y: e.y + by },
      ];
      const live = r.labelled(edge.id, points) as EdgePath;
      r.reshape([{ ...edge, waypoints: points.slice(1, -1) }]);
      for (let i = 0; i < 50 && !r.step().done; i++);
      r.settle();
      const after = r.paths().find(p => p.id === edge.id) as EdgePath;
      expect(after.points).toEqual(live.points);
      expect(after.label).toEqual(live.label);
      moved.push(JSON.stringify(live.label) !== JSON.stringify(was.label));
      r.commit();
    }
    expect(moved).toEqual([false, false]);
  });
});

describe('labels through a move', () => {
  it('keep their centre while that spot is still on the line and free', async () => {
    // A long line down from a to b with a label in its middle: b moved
    // further down leaves the label's spot on the longer line, where the
    // middle would now be lower.
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
        { id: 'b', label: 'B', x: 0, y: 400, w: 120, h: 60 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'goes on to' }],
    };
    const sizes = testSizes(doc);
    const out = await layoutDoc(doc, sizes);
    if (!out.ok) throw new Error('not laid out');
    const g = out.geometry;
    const was = g.edges[0]?.label as Rect;
    const r = seeded(doc, g, sizes);
    drag(r, g.nodes.find(n => n.id === 'b') as NodeBox, 0, 40);
    const now = r.paths()[0]?.label as Rect;
    expect(now.x + now.w / 2).toBe(was.x + was.w / 2);
    expect(now.y + now.h / 2).toBe(was.y + was.h / 2);
  });

  it('go with their line when both its ends move together', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
        { id: 'b', label: 'B', x: 0, y: 400, w: 120, h: 60 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'goes on to' }],
    };
    const sizes = testSizes(doc);
    const out = await layoutDoc(doc, sizes);
    if (!out.ok) throw new Error('not laid out');
    const g = out.geometry;
    const was = g.edges[0]?.label as Rect;
    const r = seeded(doc, g, sizes);
    const [a, b] = g.nodes as [NodeBox, NodeBox];
    for (let f = 1; f <= 4; f++) {
      r.move([
        { id: a.id, x: a.x + 50 * f, y: a.y },
        { id: b.id, x: b.x + 50 * f, y: b.y },
      ]);
      r.step();
    }
    r.settle();
    r.commit();
    const now = r.paths()[0]?.label as Rect;
    expect(now.x).toBe(was.x + 200);
    expect(now.y).toBe(was.y);
  });
});
