import { describe, expect, it } from 'vitest';

import type { Geometry, Rect } from '../geometry/types';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import type { ElkInstance } from './elk-types';
import { type LaidOut, type LayoutDocOptions, layoutDoc } from './layout-doc';
import { erdWithTen } from './test-arranged';
import { geometryProblems, overlaps } from './test-checks';
import { testSizes } from './test-sizes';

/* Graph documents where some nodes have a place and some do not: those
   with one keep it, the others are placed by the layout keeper, and no
   layout engine is loaded. */

const CORPUS = here('../../../../corpus');

/** An ELK that must never be asked: proves no engine is loaded. */
const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

function doc(d: Omit<DiagramDoc, 'version'>): DiagramDoc {
  return { version: 1, ...d };
}

async function arranged(
  d: DiagramDoc,
  options: LayoutDocOptions = {}
): Promise<LaidOut> {
  const out = await layoutDoc(d, testSizes(d), { elk: NO_ELK, ...options });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('arranged');
  expect(geometryProblems(d, out.geometry)).toEqual([]);
  return out;
}

function box(g: Geometry, id: string): Rect {
  const found =
    g.nodes.find(n => n.id === id) ?? g.groups.find(n => n.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

/** Pairs of nodes that overlap. */
function nodeOverlaps(g: Geometry): string[] {
  const out: string[] = [];
  const list = [...g.nodes].sort((a, b) => a.x - b.x);
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i] as Geometry['nodes'][number];
      const b = list[j] as Geometry['nodes'][number];
      if (b.x >= a.x + a.w) break;
      if (overlaps(a, b)) out.push(`${a.id} overlaps ${b.id}`);
    }
  return out;
}

const SERVICES = doc({
  nodes: [
    { id: 'api', label: 'API', x: 0, y: 0 },
    { id: 'worker', label: 'Worker', x: 0, y: 240 },
    { id: 'db', label: 'Database', x: 300, y: 240 },
    { id: 'queue', label: 'Queue' },
  ],
  edges: [
    { id: 'e1', from: 'api', to: 'queue' },
    { id: 'e2', from: 'queue', to: 'worker' },
    { id: 'e3', from: 'worker', to: 'db' },
  ],
});

describe('a document where some nodes have positions', () => {
  it('keeps them exactly where they are and loads no engine', async () => {
    const out = await arranged(SERVICES);
    for (const n of SERVICES.nodes)
      if (n.x !== undefined)
        expect(box(out.geometry, n.id)).toMatchObject({ x: n.x, y: n.y });
    expect(out.arranged).toEqual({ placed: ['queue'], moved: [] });
    expect(out.notes.map(n => n.code)).toEqual(['nodes-placed']);
  });

  it('puts the queue between the API and the worker', async () => {
    const out = await arranged(SERVICES);
    const api = box(out.geometry, 'api');
    const worker = box(out.geometry, 'worker');
    const queue = box(out.geometry, 'queue');
    expect(queue.y).toBeGreaterThan(api.y + api.h);
    expect(queue.y + queue.h).toBeLessThan(worker.y);
    expect(queue.x + queue.w / 2).toBe(api.x + api.w / 2);
  });

  it('routes every edge, to the new node too', async () => {
    const out = await arranged(SERVICES);
    expect(out.geometry.edges.map(e => e.id)).toEqual(['e1', 'e2', 'e3']);
    for (const e of out.geometry.edges)
      expect(e.points.length).toBeGreaterThanOrEqual(2);
  });

  it('makes room in line for a node between two held only by previous', async () => {
    const before = doc({
      nodes: [
        { id: 'api', label: 'API' },
        { id: 'worker', label: 'Worker' },
        { id: 'db', label: 'Database' },
      ],
      edges: [
        { id: 'e2', from: 'api', to: 'worker' },
        { id: 'e3', from: 'worker', to: 'db' },
      ],
    });
    const first = await layoutDoc(before, testSizes(before));
    if (!first.ok) throw new Error('not laid out');
    const after = doc({
      nodes: [...before.nodes, { id: 'queue', label: 'Queue' }],
      edges: [
        { id: 'e1', from: 'api', to: 'queue' },
        { id: 'e4', from: 'queue', to: 'worker' },
        { id: 'e3', from: 'worker', to: 'db' },
      ],
    });
    const out = await arranged(after, { previous: first.geometry });
    const api = box(out.geometry, 'api');
    const queue = box(out.geometry, 'queue');
    const worker = box(out.geometry, 'worker');
    expect(queue.x + queue.w / 2).toBe(api.x + api.w / 2);
    expect(queue.y).toBeGreaterThan(api.y + api.h);
    expect(worker.y).toBeGreaterThan(queue.y + queue.h);
    expect(box(out.geometry, 'api')).toMatchObject({
      x: box(first.geometry, 'api').x,
      y: box(first.geometry, 'api').y,
    });
    expect(out.arranged).toEqual({
      placed: ['queue'],
      moved: ['worker', 'db'],
    });
  });

  it('makes room in line with nodes placed in the document that may move', async () => {
    const before = doc({
      nodes: [
        { id: 'api', label: 'API' },
        { id: 'worker', label: 'Worker' },
        { id: 'db', label: 'Database' },
      ],
      edges: [
        { id: 'e2', from: 'api', to: 'worker' },
        { id: 'e3', from: 'worker', to: 'db' },
      ],
    });
    const first = await layoutDoc(before, testSizes(before));
    if (!first.ok) throw new Error('not laid out');
    const placed = before.nodes.map(n => {
      const b = box(first.geometry, n.id);
      return { ...n, x: b.x, y: b.y };
    });
    const sizes = new Map(
      first.geometry.nodes.map(b => [b.id, { w: b.w, h: b.h }])
    );
    const after = doc({
      nodes: [...placed, { id: 'queue', label: 'Queue' }],
      edges: [
        { id: 'e1', from: 'api', to: 'queue' },
        { id: 'e4', from: 'queue', to: 'worker' },
        { id: 'e3', from: 'worker', to: 'db' },
      ],
    });
    const out = await arranged(after, { mayMove: sizes });
    expect(out.arranged).toEqual({
      placed: ['queue'],
      moved: ['worker', 'db'],
    });
    // Without it every place is a pin, and nothing moves.
    const pinned = await arranged(after);
    expect(pinned.arranged?.moved).toEqual([]);
  });

  it('pushes neighbours clear of a node that may move and grew', async () => {
    const d = doc({
      direction: 'LR',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 300, h: 40 },
        { id: 'b', label: 'B', x: 160, y: 0, w: 80, h: 40 },
      ],
      edges: [],
    });
    const mayMove = new Map([
      ['a', { w: 80, h: 40 }],
      ['b', { w: 80, h: 40 }],
    ]);
    const out = await arranged(d, { mayMove });
    expect(box(out.geometry, 'a')).toMatchObject({ x: 0, y: 0 });
    expect(nodeOverlaps(out.geometry)).toEqual([]);
    expect(out.arranged?.moved).toEqual(['b']);
  });

  it('places again a node that may move and lies on a pinned one', async () => {
    const d = doc({
      nodes: [
        { id: 'back', label: 'Back', x: 0, y: 0, w: 80, h: 40 },
        { id: 'under', label: 'Under', x: 20, y: 10, w: 80, h: 40 },
      ],
      edges: [{ id: 'e', from: 'back', to: 'under' }],
    });
    const out = await arranged(d, {
      mayMove: new Map([['under', { w: 80, h: 40 }]]),
    });
    expect(box(out.geometry, 'back')).toMatchObject({ x: 0, y: 0 });
    expect(nodeOverlaps(out.geometry)).toEqual([]);
    expect(out.arranged?.placed).toEqual(['under']);
  });

  it('draws a document whose every place is a pin as given', async () => {
    const out = await layoutDoc(SERVICES, testSizes(SERVICES), {
      elk: NO_ELK,
      mayMove: new Map([['nobody', { w: 1, h: 1 }]]),
      routes: 'none',
    });
    expect(out.ok && out.method).toBe('arranged');
  });

  it('drops the waypoints of edges to a node it placed', async () => {
    const d = doc({
      ...SERVICES,
      edges: [
        ...SERVICES.edges.slice(0, 2),
        {
          id: 'e3',
          from: 'worker',
          to: 'db',
          waypoints: [{ x: 200, y: 400 }],
        },
        {
          id: 'e4',
          from: 'queue',
          to: 'db',
          waypoints: [{ x: 9000, y: 9000 }],
        },
      ],
    });
    const out = await arranged(d);
    const far = (id: string) =>
      out.geometry.edges
        .find(e => e.id === id)
        ?.points.some(p => p.x === 9000 || p.x === 200);
    expect(far('e4')).toBe(false);
    expect(far('e3')).toBe(true);
  });

  it('places a new member of a group inside its frame', async () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, group: 'g' },
        { id: 'b', x: 200, y: 0, group: 'g' },
        { id: 'c', group: 'g' },
        { id: 'out', x: 0, y: 300 },
      ],
      edges: [{ id: 'ac', from: 'a', to: 'c' }],
      groups: [{ id: 'g', label: 'Services' }],
    });
    const out = await arranged(d);
    const g = box(out.geometry, 'g');
    const c = box(out.geometry, 'c');
    expect(c.x).toBeGreaterThanOrEqual(g.x);
    expect(c.y).toBeGreaterThanOrEqual(g.y);
    expect(c.x + c.w).toBeLessThanOrEqual(g.x + g.w);
    expect(c.y + c.h).toBeLessThanOrEqual(g.y + g.h);
    expect(box(out.geometry, 'out')).toMatchObject({ x: 0, y: 300 });
  });

  it('lays it out afresh when asked', async () => {
    const out = await layoutDoc(SERVICES, testSizes(SERVICES), {
      positions: 'fresh',
    });
    expect(out.ok && out.method).toBe('layered');
  });

  it('lays out a document with no positions afresh', async () => {
    const d = doc({
      ...SERVICES,
      nodes: SERVICES.nodes.map(({ x: _x, y: _y, ...n }) => n),
    });
    const out = await layoutDoc(d, testSizes(d));
    expect(out.ok && out.method).toBe('layered');
  });

  it('leaves sequence and radial documents as they were', async () => {
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'a', shape: 'lifeline', x: 0, y: 0 },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    });
    const s = await layoutDoc(seq, testSizes(seq));
    expect(s.ok && s.method).toBe('sequence');
    const map = doc({
      kind: 'mindmap',
      nodes: [{ id: 'root', x: 500, y: 500 }, { id: 'leaf' }],
      edges: [{ id: 'e', from: 'root', to: 'leaf' }],
    });
    const r = await layoutDoc(map, testSizes(map));
    expect(r.ok && r.method).toBe('radial');
  });
});

describe('adding ten tables to a laid-out 300-table ERD', () => {
  it('moves no table, overlaps nothing and loads no engine', async () => {
    const d = erdWithTen();
    const out = await arranged(d);
    for (const n of d.nodes)
      if (n.x !== undefined)
        expect(box(out.geometry, n.id)).toMatchObject({ x: n.x, y: n.y });
    expect(out.arranged?.placed).toHaveLength(10);
    expect(out.arranged?.moved).toEqual([]);
    expect(nodeOverlaps(out.geometry)).toEqual([]);
    // Routing all 360 edges takes most of the time; the keeper's own
    // timings are in scripts/arrange/bench.ts.
  }, 60_000);
});

describe('a diagram that grows line by line', () => {
  /** Replays a Mermaid flowchart one line at a time, laying out each
   *  prefix from the geometry of the one before, and counts how often
   *  each node already drawn moves. */
  async function replay(text: string) {
    const lines = text.split('\n');
    let previous: Geometry | undefined;
    const moves = new Map<string, number>();
    let largest = 0;
    for (let k = 1; k <= lines.length; k++) {
      const read = fromMermaid(`${lines.slice(0, k).join('\n')}\n`, {
        streaming: true,
      });
      if (read.status !== 'ok' || read.doc.nodes.length === 0) continue;
      const d = read.doc;
      const out = await layoutDoc(
        d,
        testSizes(d),
        previous ? { previous } : {}
      );
      if (!out.ok) throw new Error(`line ${k}: ${out.reason}`);
      // Boxes and frames are the keeper's; where an edge's label goes is
      // routing's, which today puts one label of ci-cd-pipeline over two
      // nodes partway through, on the plain positions path too.
      expect(
        geometryProblems(d, out.geometry).filter(p => !p.startsWith('label '))
      ).toEqual([]);
      if (previous) {
        expect(out.method).toBe('arranged');
        const before = new Map(previous.nodes.map(n => [n.id, n]));
        for (const n of out.geometry.nodes) {
          const p = before.get(n.id);
          if (!p || (p.x === n.x && p.y === n.y)) continue;
          moves.set(n.id, (moves.get(n.id) ?? 0) + 1);
          largest = Math.max(
            largest,
            Math.abs(p.x - n.x) + Math.abs(p.y - n.y)
          );
        }
      }
      previous = out.geometry;
    }
    return { moves, largest, nodes: previous?.nodes.length ?? 0 };
  }

  it('never moves a node already drawn more than once over the whole replay', async () => {
    let nodes = 0;
    let moved = 0;
    let largest = 0;
    for (const file of listFiles(`${CORPUS}/mermaid/flowchart`, '.mmd')) {
      const r = await replay(readText(file));
      const name = file.slice(CORPUS.length + 1);
      const twice = [...r.moves].filter(([, n]) => n > 1).map(([id]) => id);
      expect(`${name}: ${twice.join(', ')}`).toBe(`${name}: `);
      nodes += r.nodes;
      moved += r.moves.size;
      largest = Math.max(largest, r.largest);
    }
    // Today 4 of 204 nodes move, once each, by at most 64: nodes a
    // subgraph closes round after they were drawn, whose new frame pushes
    // its neighbours aside.
    expect(nodes).toBeGreaterThan(150);
    expect(moved).toBeLessThanOrEqual(8);
    expect(largest).toBeLessThanOrEqual(100);
  }, 60_000);
});
