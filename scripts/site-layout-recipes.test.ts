/* The layouts the docs build on other libraries (`site/examples`: dagre,
   d3-hierarchy, ELK run by the host, and d3-force), each run through
   `layoutDoc` as a host's own: where it puts the nodes, which lines it
   draws itself, what it does with the drawing before, and what it tells an
   editor. Each example is imported as its page shows it. */

import { describe, expect, it } from 'vitest';
import type { Geometry, Rect } from '../packages/core/src/geometry/types';
import { layoutDoc } from '../packages/core/src/layout/index';
import { testSizes } from '../packages/core/src/layout/test-sizes';
import { editingOf } from '../packages/core/src/model/editing';
import type { DiagramDoc } from '../packages/core/src/model/types';
import type {
  DefaultLayout,
  LayoutEngine,
} from '../packages/core/src/parts/layouts';
import { forceLayout } from '../site/examples/layout-d3-force/lib/force-layout';
import { tidyTreeLayout } from '../site/examples/layout-d3-hierarchy/lib/tidy-tree-layout';
import { dagreLayout } from '../site/examples/layout-dagre/lib/dagre-layout';
import { holdStill } from '../site/examples/layout-dagre/lib/hold-still';
import { elkLayout } from '../site/examples/layout-elk/lib/elk-layout';

type Link = readonly [from: string, to: string, label?: string];

function graph(names: string[], links: readonly Link[], more = {}): DiagramDoc {
  return {
    version: 1,
    nodes: names.map(id => ({ id, w: 100, h: 40 })),
    edges: links
      .filter(([from, to]) => names.includes(from) && names.includes(to))
      .map(([from, to, label]) => ({
        id: `${from}-${to}`,
        from,
        to,
        ...(label ? { label } : {}),
      })),
    ...more,
  };
}

async function laid(
  doc: DiagramDoc,
  engine: LayoutEngine,
  more: { previous?: Geometry; defaultLayout?: DefaultLayout } = {}
) {
  const out = await layoutDoc(doc, testSizes(doc), {
    layouts: [engine],
    defaultLayout: engine.name as `custom:${string}`,
    ...more,
  });
  if (!out.ok) throw new Error(out.reason);
  return out;
}

function box(g: Geometry, id: string): Rect {
  const found = g.nodes.find(n => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}

function points(g: Geometry, id: string) {
  const found = g.edges.find(e => e.id === id);
  if (!found) throw new Error(`no line ${id}`);
  return found.points;
}

/** Whether a point lies on the border of a box, within a unit. */
function onBorder(p: { x: number; y: number }, b: Rect): boolean {
  const inside =
    p.x >= b.x - 1 &&
    p.x <= b.x + b.w + 1 &&
    p.y >= b.y - 1 &&
    p.y <= b.y + b.h + 1;
  const edge =
    Math.abs(p.x - b.x) <= 1 ||
    Math.abs(p.x - b.x - b.w) <= 1 ||
    Math.abs(p.y - b.y) <= 1 ||
    Math.abs(p.y - b.y - b.h) <= 1;
  return inside && edge;
}

/** Every pair of boxes that overlap. */
function overlaps(g: Geometry): string[] {
  const out: string[] = [];
  for (const a of g.nodes)
    for (const b of g.nodes)
      if (
        a.id < b.id &&
        a.x < b.x + b.w &&
        b.x < a.x + a.w &&
        a.y < b.y + b.h &&
        b.y < a.y + a.h
      )
        out.push(`${a.id} ${b.id}`);
  return out;
}

/** How far the nodes both drawings hold moved, on average, along each
 *  axis. */
function drift(before: Geometry, after: Geometry): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let count = 0;
  for (const was of before.nodes) {
    const now = after.nodes.find(n => n.id === was.id);
    if (!now) continue;
    x += now.x - was.x;
    y += now.y - was.y;
    count++;
  }
  return { x: x / count, y: y / count };
}

const SHOP: Link[] = [
  ['Web', 'API', 'calls'],
  ['API', 'Orders'],
  ['Orders', 'Billing'],
  ['Orders', 'Queue'],
  ['Billing', 'Queue'],
  ['Queue', 'Web'],
  ['API', 'Search'],
];
const FIVE = ['Web', 'API', 'Orders', 'Billing', 'Queue'];

describe('moving a fresh layout to where the drawing before was', () => {
  it('gives the average move of the nodes both hold', () => {
    const previous = {
      nodes: [
        { id: 'a', x: 100, y: 50, w: 10, h: 10 },
        { id: 'b', x: 200, y: 70, w: 10, h: 10 },
        { id: 'gone', x: 900, y: 900, w: 10, h: 10 },
      ],
      groups: [],
      edges: [],
      bounds: { x: 0, y: 0, w: 0, h: 0 },
    };
    const places = new Map([
      ['a', { x: 0, y: 0 }],
      ['b', { x: 120, y: 0 }],
      ['new', { x: 500, y: 500 }],
    ]);
    expect(holdStill(places, previous)).toEqual({ dx: 90, dy: 60 });
  });

  it('moves nothing without a drawing before, or with none of its nodes', () => {
    const places = new Map([['a', { x: 5, y: 5 }]]);
    expect(holdStill(places, undefined)).toEqual({ dx: 0, dy: 0 });
    expect(
      holdStill(places, {
        nodes: [{ id: 'other', x: 1, y: 1, w: 1, h: 1 }],
        groups: [],
        edges: [],
        bounds: { x: 0, y: 0, w: 0, h: 0 },
      })
    ).toEqual({ dx: 0, dy: 0 });
  });
});

describe('the dagre layout of the docs', () => {
  const engine = dagreLayout({ ranksep: 60, nodesep: 40 });

  it('lays the document out in layers, as the host’s default layout', async () => {
    const out = await laid(graph(FIVE, SHOP), engine);
    expect(out.method).toBe('custom:dagre');
    const g = out.geometry;
    // Each call goes down a layer, and a layer is `ranksep` below the last.
    // The line with a label has a layer of its own for the label.
    expect(box(g, 'Orders').y - box(g, 'API').y).toBe(100);
    expect(box(g, 'Billing').y).toBeGreaterThan(box(g, 'Orders').y);
    expect(box(g, 'Queue').y).toBeGreaterThan(box(g, 'Billing').y);
    expect(overlaps(g)).toEqual([]);
  });

  it('follows the document’s direction', async () => {
    const out = await laid(graph(FIVE, SHOP, { direction: 'LR' }), engine);
    const g = out.geometry;
    expect(box(g, 'Orders').x).toBeGreaterThan(box(g, 'API').x);
    expect(box(g, 'Orders').y).toBe(box(g, 'API').y);
  });

  it('passes dagre’s own options on', async () => {
    const close = await laid(graph(FIVE, SHOP), engine);
    const wide = await laid(graph(FIVE, SHOP), dagreLayout({ ranksep: 120 }));
    const rise = (g: Geometry) => box(g, 'Orders').y - box(g, 'API').y;
    expect(rise(wide.geometry) - rise(close.geometry)).toBe(60);
  });

  it('draws every line along dagre’s points, with room for its label', async () => {
    const doc = graph(FIVE, SHOP);
    const g = (await laid(doc, engine)).geometry;
    expect(g.edges.map(e => e.id)).toEqual(doc.edges.map(e => e.id));
    for (const edge of doc.edges) {
      const line = points(g, edge.id);
      // dagre ends each line on the boxes of its two nodes.
      expect(onBorder(line[0] as never, box(g, edge.from))).toBe(true);
      expect(onBorder(line.at(-1) as never, box(g, edge.to))).toBe(true);
    }
    // The line back up to the start goes round through points only dagre
    // gives, which the router would not.
    expect(points(g, 'Queue-Web').length).toBeGreaterThan(4);
    const label = g.edges.find(e => e.id === 'Web-API')?.label;
    expect(label?.h).toBe(20);
    expect(label?.w).toBeGreaterThan(20);
    // The label sits between the two layers, clear of both boxes.
    expect(label?.y).toBeGreaterThanOrEqual(box(g, 'Web').y + 40);
    expect((label?.y ?? 0) + 20).toBeLessThanOrEqual(box(g, 'API').y);
  });

  it('leaves a line to a frame to the router', async () => {
    const doc: DiagramDoc = {
      ...graph(['a', 'b', 'c'], [['a', 'b']]),
      groups: [{ id: 'frame', label: 'Frame' }],
    };
    doc.nodes = doc.nodes.map(n =>
      n.id === 'c' ? { ...n, group: 'frame' } : n
    );
    doc.edges.push({ id: 'to-frame', from: 'a', to: 'frame' });
    const out = await laid(doc, engine);
    expect(out.method).toBe('custom:dagre');
    expect(points(out.geometry, 'to-frame').length).toBeGreaterThan(1);
  });

  it('stays where the drawing before was when a node arrives', async () => {
    const first = await laid(graph(FIVE, SHOP), engine);
    const next = graph([...FIVE, 'Search'], SHOP);
    const fresh = await laid(next, engine);
    const grown = await laid(next, engine, { previous: first.geometry });
    // Laid out afresh, the new node pushes the others along.
    expect(Math.abs(drift(first.geometry, fresh.geometry).x)).toBeGreaterThan(
      20
    );
    // Grown from the drawing before, they are on average where they were.
    const kept = drift(first.geometry, grown.geometry);
    expect(Math.abs(kept.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(kept.y)).toBeLessThanOrEqual(0.5);
    // The lines moved with the nodes.
    const line = points(grown.geometry, 'API-Orders');
    expect(onBorder(line[0] as never, box(grown.geometry, 'API'))).toBe(true);
  });

  it('is edited as a plain diagram is', () => {
    expect(
      editingOf(graph(FIVE, SHOP), null, {
        layouts: [engine],
        defaultLayout: 'custom:dagre',
      })
    ).toEqual({
      byPosition: true,
      bySize: true,
      model: 'custom:dagre',
      drawnAs: null,
      bends: true,
      ends: true,
    });
  });
});

describe('the d3-hierarchy layout of the docs', () => {
  const TEAM: Link[] = [
    ['Lead', 'Design'],
    ['Lead', 'Build'],
    ['Lead', 'Support'],
    ['Design', 'Research'],
    ['Build', 'Web'],
    ['Build', 'Apps'],
  ];
  const PEOPLE = [
    'Lead',
    'Design',
    'Build',
    'Support',
    'Research',
    'Web',
    'Apps',
  ];
  const engine = tidyTreeLayout();
  const middle = (g: Geometry, id: string) => box(g, id).x + box(g, id).w / 2;

  it('puts each node in the row of its depth, parents over their children', async () => {
    const out = await laid(graph(PEOPLE, TEAM), engine);
    expect(out.method).toBe('custom:tidy-tree');
    expect(out.notes).toEqual([]);
    const g = out.geometry;
    const rows = PEOPLE.map(id => box(g, id).y - box(g, 'Lead').y);
    // A row is a node's height and the gap between rows below the last.
    expect(rows).toEqual([0, 104, 104, 104, 208, 208, 208]);
    expect(middle(g, 'Build')).toBe((middle(g, 'Web') + middle(g, 'Apps')) / 2);
    expect(middle(g, 'Lead')).toBe(
      (middle(g, 'Design') + middle(g, 'Support')) / 2
    );
    expect(overlaps(g)).toEqual([]);
  });

  it('draws each branch itself, from under the parent to the top of the child', async () => {
    const g = (await laid(graph(PEOPLE, TEAM), engine)).geometry;
    const line = points(g, 'Lead-Design');
    const lead = box(g, 'Lead');
    const design = box(g, 'Design');
    expect(line[0]).toEqual({ x: lead.x + 50, y: lead.y + 40 });
    expect(line.at(-1)).toEqual({ x: design.x + 50, y: design.y });
    // It turns half a gap below the parent's row.
    expect(line[1]?.y).toBe(lead.y + 40 + 32);
    expect(line[2]?.y).toBe(lead.y + 40 + 32);
  });

  it('puts every leaf in the last row as a cluster', async () => {
    const g = (
      await laid(graph(PEOPLE, TEAM), tidyTreeLayout({ kind: 'cluster' }))
    ).geometry;
    const leaves = ['Support', 'Research', 'Web', 'Apps'].map(
      id => box(g, id).y
    );
    expect(new Set(leaves).size).toBe(1);
    expect(leaves[0]).toBeGreaterThan(box(g, 'Design').y);
    // The branch to a leaf two rows down turns before the row between,
    // so it passes over no box there.
    const line = points(g, 'Lead-Support');
    expect(line[1]?.y).toBe(box(g, 'Lead').y + 40 + 32);
    expect(line[1]?.y).toBeLessThan(box(g, 'Design').y);
  });

  it('follows the document’s direction', async () => {
    const across = (
      await laid(graph(PEOPLE, TEAM, { direction: 'LR' }), engine)
    ).geometry;
    expect(box(across, 'Design').x).toBeGreaterThan(box(across, 'Lead').x);
    expect(box(across, 'Design').x).toBe(box(across, 'Build').x);
    const up = (await laid(graph(PEOPLE, TEAM, { direction: 'BT' }), engine))
      .geometry;
    expect(box(up, 'Design').y).toBeLessThan(box(up, 'Lead').y);
    const line = points(up, 'Lead-Design');
    expect(line[0]?.y).toBe(box(up, 'Lead').y);
    expect(line.at(-1)?.y).toBe(box(up, 'Design').y + 40);
  });

  it('lays out a document that is not a tree, and says which lines it left', async () => {
    const doc = graph(PEOPLE, [
      ...TEAM,
      // A second parent, and a line back to the root.
      ['Research', 'Web'],
      ['Apps', 'Lead'],
    ]);
    const out = await laid(doc, engine);
    expect(out.method).toBe('custom:tidy-tree');
    // The tree is the one the first lines make.
    const tree = await laid(graph(PEOPLE, TEAM), engine);
    expect(out.geometry.nodes).toEqual(tree.geometry.nodes);
    // The other two lines are the router's, and the layout says so.
    expect(points(out.geometry, 'Research-Web').length).toBeGreaterThan(1);
    expect(points(out.geometry, 'Apps-Lead').length).toBeGreaterThan(1);
    expect(out.notes).toEqual([
      {
        code: 'custom-layout-note',
        severity: 'warning',
        message:
          'This document is not a tree. Lines that are no branch of it, left to the router: 2 of 8.',
      },
    ]);
  });

  it('lays out several trees, and a ring with no way in', async () => {
    const doc = graph(
      ['a', 'b', 'c', 'd', 'e', 'alone'],
      [
        ['a', 'b'],
        // A ring: no line comes into it from outside.
        ['c', 'd'],
        ['d', 'e'],
        ['e', 'c'],
      ]
    );
    const out = await laid(doc, engine);
    expect(out.method).toBe('custom:tidy-tree');
    const g = out.geometry;
    // Three roots in one row: `a`, `alone`, and `c`, the ring's first node.
    expect(box(g, 'alone').y).toBe(box(g, 'a').y);
    expect(box(g, 'c').y).toBe(box(g, 'a').y);
    expect(box(g, 'd').y).toBeGreaterThan(box(g, 'c').y);
    expect(box(g, 'e').y).toBeGreaterThan(box(g, 'd').y);
    expect(overlaps(g)).toEqual([]);
  });

  it('is the layout of org charts only, when the host says so by kind', async () => {
    const more = { defaultLayout: { org: 'custom:tidy-tree' } as const };
    const org = await laid(graph(PEOPLE, TEAM, { kind: 'org' }), engine, more);
    expect(org.method).toBe('custom:tidy-tree');
    const flow = await laid(
      graph(PEOPLE, TEAM, { kind: 'flowchart' }),
      engine,
      more
    );
    expect(flow.method).toBe('layered');
  });

  it('stays where the drawing before was when a node arrives', async () => {
    const first = await laid(graph(PEOPLE, TEAM), engine);
    const next = graph([...PEOPLE, 'Brand'], [...TEAM, ['Design', 'Brand']]);
    const grown = await laid(next, engine, { previous: first.geometry });
    const kept = drift(first.geometry, grown.geometry);
    expect(Math.abs(kept.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(kept.y)).toBeLessThanOrEqual(0.5);
  });

  it('tells an editor that it sets every place and draws every line', () => {
    expect(
      editingOf(graph(PEOPLE, TEAM), null, {
        layouts: [engine],
        defaultLayout: 'custom:tidy-tree',
      })
    ).toEqual({
      byPosition: false,
      bySize: false,
      model: 'custom:tidy-tree',
      drawnAs: null,
      bends: false,
      ends: true,
    });
  });
});

describe('the ELK layout of the docs', () => {
  const NET: Link[] = [
    ['Gateway', 'Router'],
    ['Router', 'Switch A'],
    ['Router', 'Switch B'],
    ['Switch A', 'Web'],
    ['Switch B', 'Database'],
    ['Web', 'Database'],
  ];
  const MACHINES = [
    'Gateway',
    'Router',
    'Switch A',
    'Switch B',
    'Web',
    'Database',
  ];
  const stress = elkLayout({
    'elk.algorithm': 'stress',
    'elk.stress.desiredEdgeLength': '190',
  });

  it('lays out with an algorithm the built-in layout does not use', async () => {
    const out = await laid(graph(MACHINES, NET), stress);
    expect(out.method).toBe('custom:elk');
    expect(out.notes).toEqual([]);
    expect(overlaps(out.geometry)).toEqual([]);
    // Not in layers: the ends of a line are about the asked length apart,
    // whichever way the line runs.
    const g = out.geometry;
    for (const [from, to] of NET) {
      const a = box(g, from);
      const b = box(g, to);
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      expect(apart).toBeGreaterThan(120);
      expect(apart).toBeLessThan(260);
    }
  });

  it('draws the lines ELK routed, from box to box', async () => {
    const doc = graph(MACHINES, NET);
    const g = (await laid(doc, stress)).geometry;
    for (const edge of doc.edges) {
      const line = points(g, edge.id);
      expect(onBorder(line[0] as never, box(g, edge.from))).toBe(true);
      expect(onBorder(line.at(-1) as never, box(g, edge.to))).toBe(true);
    }
  });

  it('gives another picture for other options', async () => {
    const doc = graph(MACHINES, NET);
    const tree = await laid(doc, elkLayout({ 'elk.algorithm': 'mrtree' }));
    expect(tree.method).toBe('custom:elk');
    expect(overlaps(tree.geometry)).toEqual([]);
    const other = await laid(doc, stress);
    expect(tree.geometry.nodes).not.toEqual(other.geometry.nodes);
    // A tree in rows: the router is above both switches, which are level.
    const g = tree.geometry;
    expect(box(g, 'Switch A').y).toBe(box(g, 'Switch B').y);
    expect(box(g, 'Router').y).toBeLessThan(box(g, 'Switch A').y);
  });

  it('is laid out layered, with a note, when ELK refuses the graph', async () => {
    // ELK's radial algorithm takes trees only, and a line back to the
    // gateway closes a ring.
    const ring = graph(MACHINES, [...NET, ['Database', 'Gateway']]);
    const out = await laid(ring, elkLayout({ 'elk.algorithm': 'radial' }));
    expect(out.method).toBe('layered');
    expect(out.notes.map(n => n.code)).toEqual(['custom-layout-failed']);
    expect(out.notes[0]?.message).toContain('not a tree');
  });

  it('stays where the drawing before was when a node arrives', async () => {
    const first = await laid(graph(MACHINES, NET), stress);
    const next = graph(
      [...MACHINES, 'Backup'],
      [...NET, ['Switch B', 'Backup']]
    );
    const grown = await laid(next, stress, { previous: first.geometry });
    const kept = drift(first.geometry, grown.geometry);
    expect(Math.abs(kept.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(kept.y)).toBeLessThanOrEqual(0.5);
  });

  it('is edited as a plain diagram is', () => {
    expect(
      editingOf(graph(MACHINES, NET), null, {
        layouts: [stress],
        defaultLayout: 'custom:elk',
      })
    ).toEqual({
      byPosition: true,
      bySize: true,
      model: 'custom:elk',
      drawnAs: null,
      bends: true,
      ends: true,
    });
  });
});

describe('the d3-force layout of the docs', () => {
  const KNOWS: Link[] = [
    ['Ana', 'Ben'],
    ['Ana', 'Cleo'],
    ['Ben', 'Cleo'],
    ['Cleo', 'Dev'],
    ['Dev', 'Eli'],
    ['Eli', 'Fay'],
    ['Dev', 'Fay'],
  ];
  const FIRST = ['Ana', 'Ben', 'Cleo', 'Dev', 'Eli'];
  const engine = forceLayout();

  it('settles with no box over another, the same way every time', async () => {
    const doc = graph(FIRST, KNOWS);
    const out = await laid(doc, engine);
    expect(out.method).toBe('custom:force');
    expect(overlaps(out.geometry)).toEqual([]);
    const again = await laid(doc, engine);
    expect(again.geometry).toEqual(out.geometry);
  });

  it('draws each line straight from box to box', async () => {
    const doc = graph(FIRST, KNOWS);
    const g = (await laid(doc, engine)).geometry;
    for (const edge of doc.edges) {
      const line = points(g, edge.id);
      expect(line.length).toBe(2);
      expect(onBorder(line[0] as never, box(g, edge.from))).toBe(true);
      expect(onBorder(line[1] as never, box(g, edge.to))).toBe(true);
    }
  });

  it('starts from the drawing before, so what was drawn moves less', async () => {
    const first = await laid(graph(FIRST, KNOWS), engine);
    const next = graph([...FIRST, 'Gus'], [...KNOWS, ['Ana', 'Gus']]);
    /** How far the nodes drawn first moved, all together. */
    const moved = (g: Geometry) =>
      FIRST.reduce(
        (sum, id) =>
          sum +
          Math.hypot(
            box(g, id).x - box(first.geometry, id).x,
            box(g, id).y - box(first.geometry, id).y
          ),
        0
      );
    const grown = await laid(next, engine, { previous: first.geometry });
    const fresh = await laid(next, engine);
    expect(overlaps(grown.geometry)).toEqual([]);
    // Laid out afresh, the five end up somewhere else. Grown from the
    // drawing before, they move less than half as far.
    expect(moved(grown.geometry)).toBeLessThan(moved(fresh.geometry) / 2);
    // The new node came to rest about a line's length from its neighbour.
    const gus = box(grown.geometry, 'Gus');
    const ana = box(grown.geometry, 'Ana');
    const apart = Math.hypot(gus.x - ana.x, gus.y - ana.y);
    expect(apart).toBeGreaterThan(100);
    expect(apart).toBeLessThan(260);
  });

  it('is edited as a plain diagram is', () => {
    expect(
      editingOf(graph(FIRST, KNOWS), null, {
        layouts: [engine],
        defaultLayout: 'custom:force',
      })
    ).toEqual({
      byPosition: true,
      bySize: true,
      model: 'custom:force',
      drawnAs: null,
      bends: true,
      ends: true,
    });
  });
});
