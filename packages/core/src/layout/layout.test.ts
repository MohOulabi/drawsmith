import { describe, expect, it } from 'vitest';

import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import type { ElkGraph, ElkInstance } from './elk-types';
import { FRAME_PADDING, FRAME_TITLE_GAP } from './graph';
import { type LayoutDocResult, layoutDoc } from './layout-doc';
import { geometryProblems } from './test-checks';
import { controller } from './test-runtime';
import { testSizes } from './test-sizes';

function doc(d: Omit<DiagramDoc, 'version'>): DiagramDoc {
  return { version: 1, ...d };
}

async function geometryOf(d: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(d, testSizes(d));
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(geometryProblems(d, out.geometry)).toEqual([]);
  return out.geometry;
}

function byId<T extends { id: string }>(list: T[], id: string): T {
  const found = list.find(x => x.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

/** An ELK that must never be asked: proves no engine is loaded. */
const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

const CHAIN = doc({
  nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c' }],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'yes' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
});

describe('documents with positions', () => {
  const placed = doc({
    direction: 'LR',
    nodes: [
      { id: 'a', x: 0, y: 0, group: 'g' },
      { id: 'b', x: 300, y: 0, w: 100, h: 50, group: 'g' },
      { id: 'c', x: 300, y: 200, group: 'h' },
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b', label: 'go' },
      { id: 'ac', from: 'a', to: 'c' },
      { id: 'gh', from: 'g', to: 'h' },
    ],
    groups: [
      { id: 'g', label: 'Group' },
      { id: 'h', x: 280, y: 150, w: 200, h: 200 },
    ],
  });

  it('keeps nodes where they are and loads no engine', async () => {
    const out = await layoutDoc(placed, testSizes(placed), { elk: NO_ELK });
    expect(out.ok && out.method).toBe('positions');
    if (!out.ok) return;
    expect(byId(out.geometry.nodes, 'b')).toEqual({
      id: 'b',
      x: 300,
      y: 0,
      w: 100,
      h: 50,
    });
    expect(geometryProblems(placed, out.geometry)).toEqual([]);
  });

  it('fits a frame around its members with room for the title', async () => {
    const g = await geometryOf(placed);
    const frame = byId(g.groups, 'g');
    const title = byId(testSizes(placed).groupTitles, 'g');
    const a = byId(g.nodes, 'a');
    expect(frame.x).toBe(a.x - FRAME_PADDING);
    expect(frame.y).toBe(a.y - FRAME_TITLE_GAP * 2 - title.h);
  });

  it('draws a frame at the bounds its author gave', async () => {
    const g = await geometryOf(placed);
    expect(byId(g.groups, 'h')).toEqual({
      id: 'h',
      x: 280,
      y: 150,
      w: 200,
      h: 200,
    });
  });

  it('routes an edge straight when its ends face each other', async () => {
    const two = doc({
      direction: 'LR',
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 300, y: 0, w: 100, h: 50 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'go' }],
    });
    const g = await geometryOf(two);
    expect(byId(g.edges, 'ab').points).toEqual([
      { x: 100, y: 25 },
      { x: 300, y: 25 },
    ]);
    expect(byId(g.edges, 'ab').label).toBeDefined();
  });

  it('leaves and arrives on the sides that face each other', async () => {
    const g = await geometryOf(placed);
    const a = byId(g.nodes, 'a');
    const ab = byId(g.edges, 'ab').points;
    expect(ab[0]?.x).toBe(a.x + a.w);
    expect(ab[ab.length - 1]?.x).toBe(300);
    expect(byId(g.edges, 'ab').label).toBeDefined();
  });

  it('leaves out a drawn frame with nothing to fit, and says so', async () => {
    const d = doc({
      ...placed,
      groups: [...(placed.groups ?? []), { id: 'e', label: 'Empty' }],
    });
    const out = await layoutDoc(d, testSizes(d));
    expect(out.ok && out.geometry.groups.map(x => x.id)).toEqual(['g', 'h']);
    expect(out.notes.map(n => n.code)).toEqual(['empty-group']);
  });
});

describe('layered layout', () => {
  it('flows top to bottom by default and left to right when asked', async () => {
    const tb = await geometryOf(CHAIN);
    expect(byId(tb.nodes, 'b').y).toBeGreaterThan(byId(tb.nodes, 'a').y);
    const lr = await geometryOf({ ...CHAIN, direction: 'LR' });
    expect(byId(lr.nodes, 'b').x).toBeGreaterThan(byId(lr.nodes, 'a').x);
    const rl = await geometryOf({ ...CHAIN, direction: 'RL' });
    expect(byId(rl.nodes, 'b').x).toBeLessThan(byId(rl.nodes, 'a').x);
    const bt = await geometryOf({ ...CHAIN, direction: 'BT' });
    expect(byId(bt.nodes, 'b').y).toBeLessThan(byId(bt.nodes, 'a').y);
  });

  it('ignores positions when some nodes have none and asked to', async () => {
    const d = doc({
      ...CHAIN,
      nodes: [{ id: 'a', x: 5000, y: 5000 }, ...CHAIN.nodes.slice(1)],
    });
    const out = await layoutDoc(d, testSizes(d), { positions: 'fresh' });
    expect(out.ok && out.method).toBe('layered');
    expect(out.ok && byId(out.geometry.nodes, 'a').x).toBeLessThan(1000);
  });

  it('keeps positions when some nodes have none', async () => {
    const d = doc({
      ...CHAIN,
      nodes: [{ id: 'a', x: 5000, y: 5000 }, ...CHAIN.nodes.slice(1)],
    });
    const out = await layoutDoc(d, testSizes(d), { elk: NO_ELK });
    expect(out.ok && out.method).toBe('arranged');
    expect(out.ok && byId(out.geometry.nodes, 'a').x).toBe(5000);
  });

  it('gives every label a box', async () => {
    const d = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        {
          id: 'e',
          from: 'a',
          to: 'b',
          label: 'mid',
          fromLabel: '1',
          toLabel: '0..*',
        },
      ],
    });
    const e = byId((await geometryOf(d)).edges, 'e');
    expect(e.label && e.fromLabel && e.toLabel).toBeTruthy();
  });

  it('keeps members inside nested frames, with edges to groups', async () => {
    const d = doc({
      nodes: [
        { id: 'a', group: 'inner' },
        { id: 'b', group: 'outer' },
        { id: 'c' },
      ],
      edges: [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'c', to: 'inner', label: 'into' },
        { id: 'e3', from: 'outer', to: 'a' },
      ],
      groups: [
        { id: 'outer', label: 'Outer' },
        { id: 'inner', label: 'Inner', group: 'outer' },
      ],
    });
    const g = await geometryOf(d);
    expect(g.groups.map(x => x.id)).toEqual(['outer', 'inner']);
    expect(g.edges.map(x => x.id)).toEqual(['e1', 'e2', 'e3']);
  });

  it('draws self-loops on nodes and groups', async () => {
    const d = doc({
      nodes: [{ id: 'a', group: 'g' }, { id: 'b' }],
      edges: [
        { id: 'aa', from: 'a', to: 'a', label: 'retry' },
        { id: 'gg', from: 'g', to: 'g' },
        { id: 'ab', from: 'a', to: 'b' },
      ],
      groups: [{ id: 'g', label: 'G' }],
    });
    const g = await geometryOf(d);
    expect(byId(g.edges, 'aa').points.length).toBeGreaterThanOrEqual(3);
    expect(byId(g.edges, 'gg').points.length).toBeGreaterThanOrEqual(3);
  });

  it('leaves a side named in a port where the author put it', async () => {
    const d = doc({
      direction: 'LR',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'e', from: 'a', to: 'b', fromPort: 'bottom', toPort: 'top' },
      ],
    });
    const g = await geometryOf(d);
    const a = byId(g.nodes, 'a');
    const b = byId(g.nodes, 'b');
    const pts = byId(g.edges, 'e').points;
    expect(pts[0]?.y).toBe(a.y + a.h);
    expect(pts[pts.length - 1]?.y).toBe(b.y);
  });

  it('leaves hidden nodes out, and edges to them', async () => {
    const d = doc({
      nodes: [{ id: 'a' }, { id: 'b', hidden: true }, { id: 'c' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'ac', from: 'a', to: 'c' },
      ],
    });
    const g = await geometryOf(d);
    expect(g.nodes.map(n => n.id)).toEqual(['a', 'c']);
    expect(g.edges.map(e => e.id)).toEqual(['ac']);
  });

  it('lets a hidden edge shape the layout without drawing it', async () => {
    const d = doc({
      direction: 'LR',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b', hidden: true, label: 'x' }],
    });
    const g = await geometryOf(d);
    expect(g.edges).toEqual([]);
    expect(byId(g.nodes, 'b').x).toBeGreaterThan(byId(g.nodes, 'a').x + 100);
    // Without the edge the two are separate components, stacked.
    const apart = await geometryOf({ ...d, edges: [] });
    expect(byId(apart.nodes, 'b').x).toBe(byId(apart.nodes, 'a').x);
  });

  it('lays out a group that is not drawn as a cluster, without a frame', async () => {
    const d = doc({
      nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
      edges: [{ id: 'e', from: 'c', to: 'a' }],
      groups: [{ id: 'g', label: 'G', frame: false }],
    });
    const g = await geometryOf(d);
    expect(g.groups).toEqual([]);
  });

  it('notes nodes it had no size for', async () => {
    const out = await layoutDoc(CHAIN, {
      nodes: [],
      groupTitles: [],
      edgeLabels: [],
    });
    expect(out.ok).toBe(true);
    expect(out.notes.map(n => n.code)).toEqual(['missing-size']);
  });

  it('gives an empty document empty geometry', async () => {
    const d = doc({ nodes: [], edges: [] });
    const out = await layoutDoc(d, testSizes(d));
    expect(out).toEqual({
      ok: true,
      method: 'positions',
      geometry: {
        nodes: [],
        groups: [],
        edges: [],
        bounds: { x: 0, y: 0, w: 0, h: 0 },
      },
      notes: [],
    });
  });

  it('never changes its input', async () => {
    const d = doc({
      ...CHAIN,
      groups: [{ id: 'g', label: 'G' }],
      nodes: CHAIN.nodes.map(n => ({ ...n, group: 'g' })),
    });
    const before = JSON.stringify(d);
    const sizes = testSizes(d);
    const sizesBefore = JSON.stringify(sizes);
    await layoutDoc(d, sizes);
    expect(JSON.stringify(d)).toBe(before);
    expect(JSON.stringify(sizes)).toBe(sizesBefore);
  });

  it('puts the bounds round everything', async () => {
    const g = await geometryOf(CHAIN);
    const all: Rect[] = [...g.nodes, ...g.groups];
    for (const r of all) {
      expect(r.x).toBeGreaterThanOrEqual(g.bounds.x);
      expect(r.x + r.w).toBeLessThanOrEqual(g.bounds.x + g.bounds.w + 0.01);
    }
  });
});

describe('what layered layout does not draw', () => {
  it('lays out sequence diagrams without an engine', async () => {
    const d = doc({
      kind: 'sequence',
      nodes: [
        { id: 'a', shape: 'lifeline' },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    });
    const out = await layoutDoc(d, testSizes(d), { elk: NO_ELK });
    expect(out).toMatchObject({ ok: true, method: 'sequence' });
    expect(out.notes).toEqual([]);
  });

  it('lays out radial layouts and mind maps round their root', async () => {
    for (const d of [
      doc({ ...CHAIN, layout: 'radial' }),
      doc({ ...CHAIN, kind: 'mindmap' }),
    ]) {
      const out = await layoutDoc(d, testSizes(d), { elk: NO_ELK });
      expect(out.ok && out.method).toBe('radial');
      expect(out.notes).toEqual([]);
    }
  });

  it('lays out a mind map that asks for layered layout layered', async () => {
    const d = doc({ ...CHAIN, kind: 'mindmap', layout: 'layered' });
    const out = await layoutDoc(d, testSizes(d));
    expect(out.ok && out.method).toBe('layered');
  });
});

describe('custom layouts', () => {
  const custom = doc({ ...CHAIN, layout: 'custom:acme/row' });

  it('runs the host layout of that name', async () => {
    const row: LayoutEngine = {
      name: 'custom:acme/row',
      run: async (d, o) => {
        expect(o.sizes.nodes).toHaveLength(3);
        d.nodes.forEach((n, i) => {
          n.x = i * 200;
          n.y = 0;
        });
        return { doc: d };
      },
    };
    const out = await layoutDoc(custom, testSizes(custom), {
      layouts: [row],
    });
    expect(out.ok && out.method).toBe('custom:acme/row');
    expect(out.ok && out.geometry.nodes.map(n => n.x)).toEqual([0, 200, 400]);
    expect(custom.nodes[0]?.x).toBeUndefined();
  });

  it('falls back to layered when the engine is missing, fails or leaves nodes out', async () => {
    const layouts: LayoutEngine[] = [
      {
        name: 'custom:acme/broken',
        run: async () => {
          throw new Error('boom');
        },
      },
      { name: 'custom:acme/lazy', run: async d => ({ doc: d }) },
    ];
    const cases: [string, string][] = [
      ['custom:acme/none', 'custom-layout-missing'],
      ['custom:acme/broken', 'custom-layout-failed'],
      ['custom:acme/lazy', 'custom-layout-incomplete'],
    ];
    for (const [name, code] of cases) {
      const d = doc({ ...CHAIN, layout: name as DiagramDoc['layout'] });
      const out = await layoutDoc(d, testSizes(d), { layouts });
      expect(out.ok && out.method).toBe('layered');
      expect(out.notes.map(n => n.code)).toEqual([code]);
    }
  });

  it('fails, naming each problem, with a list it cannot use', async () => {
    const run: LayoutEngine['run'] = async d => ({ doc: d });
    const out = await layoutDoc(custom, testSizes(custom), {
      layouts: [
        { name: 'layered', run },
        { name: 'custom:acme/row', run },
        { name: 'custom:acme/row', run },
      ],
    });
    expect(out.ok).toBe(false);
    expect(out.notes[0]?.message).toContain('layouts[0]: the name "layered"');
    expect(out.notes[0]?.message).toContain(
      'layouts[2]: custom:acme/row appears twice'
    );
  });
});

describe('cancelling and failing', () => {
  it('stops before starting when the signal has already fired', async () => {
    const c = controller();
    c.abort();
    const out = await layoutDoc(CHAIN, testSizes(CHAIN), {
      signal: c.signal,
      elk: NO_ELK,
    });
    expect(out).toMatchObject({ ok: false, reason: 'aborted' });
  });

  it('gives up on a layout that is superseded halfway', async () => {
    const c = controller();
    const never: ElkInstance = {
      layout: () => new Promise<ElkGraph>(() => {}),
    };
    const pending: Promise<LayoutDocResult> = layoutDoc(
      CHAIN,
      testSizes(CHAIN),
      {
        signal: c.signal,
        elk: never,
      }
    );
    c.abort();
    expect(await pending).toMatchObject({ ok: false, reason: 'aborted' });
  });

  it('reports an engine that fails instead of throwing', async () => {
    const failing: ElkInstance = {
      layout: async () => {
        throw new Error('out of memory');
      },
    };
    const out = await layoutDoc(CHAIN, testSizes(CHAIN), { elk: failing });
    expect(out).toMatchObject({ ok: false, reason: 'failed' });
    expect(out.notes[0]?.message).toContain('out of memory');
  });

  it('uses an ELK instance the host passes', async () => {
    const seen: ElkGraph[] = [];
    const local = await import('elkjs/lib/elk.bundled.js');
    const real = new local.default();
    const spy: ElkInstance = {
      layout: graph => {
        seen.push(graph);
        return real.layout(graph as never) as unknown as Promise<ElkGraph>;
      },
    };
    const out = await layoutDoc(CHAIN, testSizes(CHAIN), { elk: spy });
    expect(out.ok).toBe(true);
    expect(seen).toHaveLength(1);
  });
});
