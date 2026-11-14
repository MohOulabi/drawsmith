import type { DiagramDoc, Geometry } from '@drawsmith/core';
import { shapeRegistry } from '@drawsmith/core';
import { layoutDoc } from '@drawsmith/core/layout';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { buildScene, measure } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import { corpusFiles } from '../../diagram/test-files';
import { carryPath, straightPath } from './carry';
import { itemShift, Picture } from './picture';

const shapes = shapeRegistry();

/* Moving a node in a picture must give the frames layout gives the moved
   document, and the scene a full build gives the moved geometry: the
   editor redraws a few items each frame, and what it shows must be what
   opening the saved document would show. */

const measurer = createTableMeasurer(DEFAULT_FACES);

async function laidOut(doc: DiagramDoc): Promise<Geometry> {
  const m = measure(doc, { shapes, measurer });
  const out = await layoutDoc(doc, m.sizes, { shapes, worker: false });
  if (!out.ok) throw new Error('not laid out');
  return out.geometry;
}

function placed(doc: DiagramDoc, g: Geometry): DiagramDoc {
  const at = new Map(g.nodes.map(n => [n.id, n]));
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: Math.round(b.x), y: Math.round(b.y) } : n;
    }),
  };
}

const GROUPED = corpusFiles('mermaid', '.mmd').filter(
  ([name, text]) => name.includes('/flowchart/') && text.includes('subgraph')
);

// Laying out a few corpus files takes a second or two on a busy machine.
describe('a picture as nodes move', { timeout: 60_000 }, () => {
  it('has grouped samples to try', () => {
    expect(GROUPED.length).toBeGreaterThan(2);
  });

  it('fits frames as layout does, and draws what a full build draws', async () => {
    for (const [name, text] of GROUPED) {
      const read = fromMermaid(text);
      if (read.status !== 'ok') continue;
      const doc = placed(read.doc, await laidOut(read.doc));
      const geometry = await laidOut(doc);
      const measured = measure(doc, { shapes, measurer });
      const picture = new Picture(doc, measured, geometry, { shapes }, true);
      // Move every third node in a group by an awkward offset.
      const moving = new Set(
        doc.nodes.filter((n, i) => n.group && i % 3 === 0).map(n => n.id)
      );
      const moved: DiagramDoc = {
        ...doc,
        nodes: doc.nodes.map(n =>
          moving.has(n.id)
            ? { ...n, x: (n.x ?? 0) + 37, y: (n.y ?? 0) - 23 }
            : n
        ),
      };
      const m = picture.move(moved);
      expect(m.ids.size, name).toBeGreaterThan(0);
      const expected = await laidOut(moved);
      expect(picture.geometry.groups, name).toEqual(expected.groups);
      expect(picture.geometry.nodes, name).toEqual(expected.nodes);
      // Edges are the router's business; take layout's, and the scene
      // redrawn item by item must match a full build.
      const all = new Set([...m.ids, ...picture.setPaths(expected.edges)]);
      picture.redraw(all);
      const full = buildScene(moved, measured, picture.geometry, { shapes });
      const items = picture.scene.items.filter(i => i.part !== 'background');
      expect(items, name).toEqual(
        full.items.filter(i => i.part !== 'background')
      );
    }
  });
});

describe('edges carried without routing', () => {
  const path = {
    id: 'e',
    points: [
      { x: 0, y: 0 },
      { x: 0, y: 50 },
      { x: 100, y: 50 },
      { x: 100, y: 100 },
    ],
    label: { x: 40, y: 40, w: 20, h: 10 },
  };

  it('move whole when both ends move together', () => {
    const out = carryPath(path, { x: 5, y: 5 }, { x: 5, y: 5 });
    expect(out.points).toEqual(
      path.points.map(p => ({ x: p.x + 5, y: p.y + 5 }))
    );
    expect(out.label).toEqual({ x: 45, y: 45, w: 20, h: 10 });
  });

  it('keep every stretch level or upright when one end moves', () => {
    const out = carryPath(path, null, { x: 10, y: 20 });
    expect(out.points).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 50 },
      { x: 110, y: 50 },
      { x: 110, y: 120 },
    ]);
    // And come back exactly.
    expect(carryPath(out, null, { x: -10, y: -20 }).points).toEqual(
      path.points
    );
  });

  it('draw a new edge from box edge to box edge', () => {
    const out = straightPath(
      'n',
      { x: 0, y: 0, w: 100, h: 50 },
      { x: 300, y: 0, w: 100, h: 50 }
    );
    expect(out.points).toEqual([
      { x: 100, y: 25 },
      { x: 300, y: 25 },
    ]);
  });
});

describe('items drawn moved by a transform', () => {
  it('draw what only moved as it was, moved, and build it again on tidying', async () => {
    const read = fromMermaid(
      [
        'flowchart LR',
        '  subgraph g1[Group]',
        '    a[Alpha] --> b[Beta]',
        '  end',
        '  b --> c[Gamma]',
        '  c -- label --> d[Delta]',
        '  a --> d',
      ].join('\n')
    );
    if (read.status !== 'ok') throw new Error('no doc');
    const doc = placed(read.doc, await laidOut(read.doc));
    const geometry = await laidOut(doc);
    const measured = measure(doc, { shapes, measurer });
    const picture = new Picture(doc, measured, geometry, { shapes }, true);
    const before = new Map(
      picture.scene.items.map(i => [`${i.part}:${i.id}`, i])
    );
    // c and d move together; b and a stay.
    const moved: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'c' || n.id === 'd'
          ? { ...n, x: (n.x ?? 0) + 40, y: (n.y ?? 0) + 30 }
          : n
      ),
    };
    const m = picture.move(moved);
    const rebuild = new Set(picture.carryShifted(m, new Set()));
    // The edge between the two moved nodes moved whole; the ones with one
    // moved end are built again.
    expect(rebuild.has('link:2')).toBe(false);
    expect(rebuild.has('link:1')).toBe(true);
    expect(rebuild.has('link:3')).toBe(true);
    expect(picture.shifted).toBe(true);
    const node = picture.scene.items.find(
      i => i.part === 'node' && i.id === 'c'
    );
    const shift = node && itemShift(node);
    expect(shift?.base).toBe(before.get('node:c'));
    expect([shift?.x, shift?.y]).toEqual([40, 30]);
    // The same picture, as records any renderer draws.
    expect(node?.elements[0]).toMatchObject({
      type: 'g',
      transform: 'translate(40 30)',
    });
    const label = picture.scene.items.find(
      i => i.part === 'edge-label' && i.id === 'link:2'
    );
    expect(label && itemShift(label)?.x).toBe(40);
    picture.redraw(rebuild);
    // Moving back draws them as they were built.
    const back = picture.move(doc);
    picture.carryShifted(back, new Set());
    expect(
      picture.scene.items.find(i => i.part === 'node' && i.id === 'c')
    ).toBe(before.get('node:c'));
    // Tidying builds again what is drawn moved, as a full build would.
    picture.carryShifted(picture.move(moved), new Set());
    expect(picture.tidy()).toBe(true);
    expect(picture.shifted).toBe(false);
    picture.redraw(new Set(['link:1', 'link:3']));
    // The background and view box follow the bounds, which a drop sets.
    const full = buildScene(moved, measured, picture.geometry, { shapes });
    const drawn = picture.scene.items.filter(i => i.part !== 'background');
    expect(drawn).toEqual(full.items.filter(i => i.part !== 'background'));
  });
});

describe('a fixed end carried without routing', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', x: 0, y: 0, w: 120, h: 60, shape: 'circle' },
      { id: 'b', x: 300, y: 200, w: 120, h: 60 },
    ],
    edges: [
      {
        id: 'e',
        from: 'a',
        to: 'b',
        fromPort: 'bottom',
        fromAt: 0.1,
        toPort: 'top',
        toAt: 0.25,
      },
    ],
  };

  it('goes to its point at the box the node has now, as every drawer puts it', async () => {
    const geometry = await laidOut(doc);
    const measured = measure(doc, { shapes, measurer });
    const picture = new Picture(doc, measured, geometry, { shapes }, true);
    for (const next of [
      { x: 40, y: 20, w: 120, h: 60 },
      { x: 40, y: 20, w: 200, h: 90 },
    ]) {
      const moved: DiagramDoc = {
        ...doc,
        nodes: doc.nodes.map(n => (n.id === 'a' ? { ...n, ...next } : n)),
      };
      // A resized node is measured again, as the session does.
      const again = measure(moved, { shapes, measurer });
      const text = again.nodes.find(t => t.id === 'a');
      picture.carry(
        picture.move(moved, n =>
          text ? { size: { w: n.w ?? 0, h: n.h ?? 0 }, text } : null
        ).deltas
      );
      const want = await laidOut(moved);
      const drawn = picture.edge('e')?.points ?? [];
      const routed = want.edges.find(p => p.id === 'e')?.points ?? [];
      expect(drawn[0]).toEqual(routed[0]);
      expect(drawn.at(-1)).toEqual(routed.at(-1));
    }
  });
});
