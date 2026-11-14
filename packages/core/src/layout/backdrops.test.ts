import { describe, expect, it } from 'vitest';
import type { Geometry, NodeBox } from '../geometry/types';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { routeDoc } from '../routing';
import { type LayoutDocResult, layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

/* Layout leaves a backdrop where it is and lays the rest out as if it were
   not there. */

const SHEET: DiagramNode = {
  id: 'sheet',
  label: 'Sheet',
  x: -40,
  y: -40,
  w: 900,
  h: 700,
  backdrop: true,
};

async function laid(doc: DiagramDoc): Promise<Geometry> {
  const r: LayoutDocResult = await layoutDoc(doc, testSizes(doc), {
    worker: false,
  });
  if (!r.ok) throw new Error(`layout failed: ${JSON.stringify(r.notes)}`);
  return r.geometry;
}

function box(g: Geometry, id: string): NodeBox | undefined {
  return g.nodes.find(n => n.id === id);
}

function without(g: Geometry, id: string): Geometry {
  return {
    ...g,
    nodes: g.nodes.filter(n => n.id !== id),
    edges: g.edges.filter(e => !e.id.includes(id)),
  };
}

const CHAIN: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'Start' },
    { id: 'b', label: 'Middle' },
    { id: 'c', label: 'End' },
    { id: 'd', label: 'Side' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'bd', from: 'b', to: 'd' },
  ],
};

function withSheet(doc: DiagramDoc, sheet: DiagramNode = SHEET): DiagramDoc {
  return { ...doc, nodes: [sheet, ...doc.nodes] };
}

describe('layout and backdrops', () => {
  it('a fresh layered layout lays the rest out as if it were not there', async () => {
    const plain = await laid(CHAIN);
    const g = await laid(withSheet(CHAIN));
    expect(box(g, 'sheet')).toEqual({
      id: 'sheet',
      x: -40,
      y: -40,
      w: 900,
      h: 700,
    });
    expect(without(g, 'sheet').nodes).toEqual(plain.nodes);
    expect(without(g, 'sheet').edges).toEqual(plain.edges);
  });

  it('a backdrop is never a root of a tree', async () => {
    const org: DiagramDoc = { ...CHAIN, kind: 'org' };
    const plain = await laid(org);
    const g = await laid(withSheet(org));
    expect(without(g, 'sheet').nodes).toEqual(plain.nodes);
  });

  it('nor of a mind map', async () => {
    const map: DiagramDoc = { ...CHAIN, kind: 'mindmap' };
    const plain = await laid(map);
    const g = await laid(withSheet(map));
    expect(without(g, 'sheet').nodes).toEqual(plain.nodes);
    expect(box(g, 'sheet')?.x).toBe(-40);
  });

  it('the keeper places new nodes without keeping clear of one', async () => {
    const some: DiagramDoc = {
      ...CHAIN,
      nodes: CHAIN.nodes.map((n, i) =>
        i < 2 ? { ...n, x: i * 200, y: 0 } : n
      ),
    };
    const plain = await laid(some);
    const g = await laid(withSheet(some));
    expect(without(g, 'sheet').nodes).toEqual(plain.nodes);
  });

  it('an edge that ends on one is routed to its outline', async () => {
    const doc: DiagramDoc = {
      ...withSheet(CHAIN),
      edges: [...CHAIN.edges, { id: 'to-sheet', from: 'd', to: 'sheet' }],
    };
    const g = await laid(doc);
    const path = g.edges.find(e => e.id === 'to-sheet');
    expect(path?.points.length).toBeGreaterThanOrEqual(2);
    const plain = await laid(CHAIN);
    for (const e of plain.edges)
      expect(g.edges.find(p => p.id === e.id)).toEqual(e);
  });

  it('one without a position is put at the origin, with a note', async () => {
    const doc = withSheet(CHAIN, {
      id: 'sheet',
      w: 300,
      h: 200,
      backdrop: true,
    });
    const r = await layoutDoc(doc, testSizes(doc), { worker: false });
    expect(r.ok && box(r.geometry, 'sheet')).toMatchObject({ x: 0, y: 0 });
    expect(r.notes.map(n => n.code)).toContain('backdrop-unplaced');
  });

  it('a frame fitted round its members takes one that is a member', async () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [{ id: 'f', label: 'Frame' }],
      nodes: [
        { id: 'a', x: 100, y: 100, w: 80, h: 40, group: 'f' },
        { ...SHEET, x: 0, y: 0, w: 400, h: 300, group: 'f' },
      ],
      edges: [],
    };
    const g = await laid(doc);
    const f = g.groups.find(x => x.id === 'f');
    expect(f && f.x < 0 && f.x + f.w > 400 && f.y + f.h > 300).toBe(true);
  });
});

describe('routing and backdrops', () => {
  it('lines pass straight over one and labels sit on it', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 200, w: 80, h: 40 },
        { id: 'mid', x: 200, y: 100, w: 200, h: 240, backdrop: true },
        { id: 'b', x: 600, y: 200, w: 80, h: 40 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'over' }],
    };
    const sizes = testSizes(doc);
    const boxes = {
      nodes: doc.nodes.map(n => ({
        id: n.id,
        x: n.x as number,
        y: n.y as number,
        w: n.w as number,
        h: n.h as number,
      })),
      groups: [],
    };
    const [ab] = routeDoc(doc, boxes, sizes);
    expect(ab?.points).toEqual([
      { x: 80, y: 220 },
      { x: 600, y: 220 },
    ]);
    const l = ab?.label;
    expect(l && l.x + l.w > 200 && l.x < 400).toBe(true);
    // As an ordinary node it is gone round.
    const solid = {
      ...doc,
      nodes: doc.nodes.map(n => ({ ...n, backdrop: false })),
    };
    const [round] = routeDoc(solid, boxes, sizes);
    expect(round?.points.length).toBeGreaterThan(2);
  });
});
