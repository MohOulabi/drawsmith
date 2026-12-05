/* A host's layout is given what a built-in is, and what it returns is drawn
   on the same terms: its own routes as they are, the rest by the edge
   router, its notes among the layout's, and a document that names no
   layout laid out by the host's default. */

import { describe, expect, it } from 'vitest';

import type { EdgePath, Geometry } from '../geometry/types';
import { editingOf } from '../model/editing';
import { layoutOf } from '../model/layout-of';
import type { DiagramDoc, Id } from '../model/types';
import type { LayoutEngine, LayoutOptions } from '../parts/layouts';
import { layoutDoc } from './layout-doc';
import { radialLayout } from './radial';
import { mindMap } from './radial/test-maps';
import { testSizes } from './test-sizes';

function doc(d: Omit<DiagramDoc, 'version'>): DiagramDoc {
  return { version: 1, ...d };
}

const THREE = doc({
  nodes: [
    { id: 'a', w: 100, h: 40 },
    { id: 'b', w: 100, h: 40 },
    { id: 'c', w: 100, h: 40 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'next' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'ac', from: 'a', to: 'c' },
  ],
});

/** Nodes in a row, 200 apart, and whatever else `more` returns. */
function row(
  more: (
    d: DiagramDoc,
    o: LayoutOptions
  ) => Omit<Awaited<ReturnType<LayoutEngine['run']>>, 'doc'> = () => ({}),
  name = 'custom:row'
): LayoutEngine {
  return {
    name,
    async run(d, o) {
      const was = new Map(o.previous?.nodes.map(n => [n.id, n]));
      let next = Math.max(-200, ...[...was.values()].map(n => n.x)) + 200;
      const nodes = d.nodes.map(n => {
        const kept = was.get(n.id);
        if (kept) return { ...n, x: kept.x, y: kept.y };
        const placed = { ...n, x: next, y: 0 };
        next += 200;
        return placed;
      });
      return { doc: { ...d, nodes }, ...more(d, o) };
    },
  };
}

async function laid(
  d: DiagramDoc,
  layouts: LayoutEngine[],
  more: Parameters<typeof layoutDoc>[2] = {}
) {
  const out = await layoutDoc(d, testSizes(d), { layouts, ...more });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return out;
}

function edge(g: Geometry, id: Id): EdgePath {
  const found = g.edges.find(e => e.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

describe('what a host layout is given', () => {
  it('gets the drawing before, and grows from it', async () => {
    const d = { ...THREE, layout: 'custom:row' as const };
    const first = await laid(d, [row()]);
    expect(first.geometry.nodes.map(n => n.x)).toEqual([0, 200, 400]);
    // `b` is gone and `z` is new: the kept nodes stay, the new one follows.
    const next = doc({
      layout: 'custom:row',
      nodes: [d.nodes[0], d.nodes[2], { id: 'z', w: 100, h: 40 }] as never,
      edges: [],
    });
    const seen: (Geometry | undefined)[] = [];
    const grown = await laid(
      next,
      [
        row((_d, o) => {
          seen.push(o.previous);
          return {};
        }),
      ],
      { previous: first.geometry }
    );
    expect(seen).toEqual([first.geometry]);
    expect(grown.geometry.nodes.map(n => [n.id, n.x])).toEqual([
      ['a', 0],
      ['c', 400],
      ['z', 600],
    ]);
    const fresh = await laid(next, [row()]);
    expect(fresh.geometry.nodes.map(n => n.x)).toEqual([0, 200, 400]);
  });

  it('draws a node at a size it gives, and at the size measured else', async () => {
    const d = { ...THREE, layout: 'custom:row' as const };
    const tall: LayoutEngine = {
      name: 'custom:row',
      async run(given, o) {
        const out = await row().run(given, o);
        const nodes = out.doc.nodes.map(n =>
          n.id === 'b' ? { ...n, h: 300 } : n
        );
        return { ...out, doc: { ...out.doc, nodes } };
      },
    };
    const out = await laid(d, [tall]);
    expect(out.geometry.nodes.map(n => [n.id, n.w, n.h])).toEqual([
      ['a', 100, 40],
      ['b', 100, 300],
      ['c', 100, 40],
    ]);
  });

  it('reads the direction from the document', async () => {
    let seen: DiagramDoc['direction'];
    const d = {
      ...THREE,
      layout: 'custom:row' as const,
      direction: 'RL' as const,
    };
    await laid(d, [
      row(given => {
        seen = given.direction;
        return {};
      }),
    ]);
    expect(seen).toBe('RL');
  });
});

describe('routes of a layout’s own', () => {
  const d = { ...THREE, layout: 'custom:row' as const };
  const own: EdgePath = {
    id: 'ab',
    points: [
      { x: 100, y: 20 },
      { x: 150, y: -30.004 },
      { x: 200, y: 20 },
    ],
  };

  it('uses them as given and routes every other line', async () => {
    const all = await laid(d, [row()]);
    const out = await laid(d, [row(() => ({ edges: [own] }))]);
    expect(out.method).toBe('custom:row');
    // In document order, the layout's own first, rounded and no more.
    expect(out.geometry.edges.map(e => e.id)).toEqual(['ab', 'bc', 'ac']);
    expect(edge(out.geometry, 'ab').points).toEqual([
      { x: 100, y: 20 },
      { x: 150, y: -30 },
      { x: 200, y: 20 },
    ]);
    // The router drew the others, as it does with no route given.
    expect(edge(out.geometry, 'bc').points).toEqual(
      edge(all.geometry, 'bc').points
    );
    expect(edge(out.geometry, 'ac').points.length).toBeGreaterThan(1);
    expect(out.notes).toEqual([]);
  });

  it('sets a label the route leaves out half way along it', async () => {
    const out = await laid(d, [row(() => ({ edges: [own] }))]);
    const size = testSizes(d).edgeLabels[0]?.label as { w: number; h: number };
    const label = edge(out.geometry, 'ab').label;
    // Half way along the two equal stretches is the bend.
    expect(label).toEqual({
      x: 150 - size.w / 2,
      y: -30 - size.h / 2,
      w: size.w,
      h: size.h,
    });
    const given = { x: 1, y: 2, w: size.w, h: size.h };
    const placed = await laid(d, [
      row(() => ({ edges: [{ ...own, label: given }] })),
    ]);
    expect(edge(placed.geometry, 'ab').label).toEqual(given);
  });

  it('loads no router when the layout draws every line', async () => {
    const every = (dd: DiagramDoc): EdgePath[] =>
      dd.edges.map(e => ({
        id: e.id,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      }));
    const out = await laid(d, [row(dd => ({ edges: every(dd) }))]);
    for (const e of out.geometry.edges)
      expect(e.points).toEqual([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ]);
  });

  it('passes a route that cannot be drawn to the router, with a note', async () => {
    const out = await laid(d, [
      row(() => ({
        edges: [
          { id: 'ab', points: [{ x: 0, y: 0 }] },
          {
            id: 'bc',
            points: [
              { x: 0, y: 0 },
              { x: Number.NaN, y: 1 },
            ],
          },
          // Not a line of the document: passed over.
          { id: 'nope', points: [] },
        ],
      })),
    ]);
    expect(out.geometry.edges.map(e => e.id)).toEqual(['ab', 'bc', 'ac']);
    expect(out.notes.map(n => n.code)).toEqual(['custom-route-unusable']);
    expect(out.notes[0]?.message).toContain('2 routes');
  });
});

describe('notes of a layout’s own', () => {
  it('joins them to the layout’s notes as custom-layout-note', async () => {
    const d = { ...THREE, layout: 'custom:row' as const };
    const out = await laid(d, [
      row(() => ({
        notes: [
          { message: 'Three in a row.' },
          { message: 'About a.', id: 'a' },
          { message: 'A known code.', code: 'empty-group' },
          { message: 'Not a code of the engine.', code: 'acme' },
        ],
      })),
    ]);
    expect(out.notes).toEqual([
      { code: 'custom-layout-note', message: 'Three in a row.' },
      { code: 'custom-layout-note', message: 'About a.', id: 'a' },
      { code: 'empty-group', message: 'A known code.' },
      { code: 'custom-layout-note', message: 'Not a code of the engine.' },
    ]);
  });
});

describe('a host’s default layout', () => {
  const layouts = [row()];

  it('lays out documents that name none, of every kind or of one', async () => {
    const all = await laid(THREE, layouts, { defaultLayout: 'custom:row' });
    expect(all.method).toBe('custom:row');
    const flow = { ...THREE, kind: 'flowchart' as const };
    const byKind = { flowchart: 'custom:row' } as const;
    expect((await laid(flow, layouts, { defaultLayout: byKind })).method).toBe(
      'custom:row'
    );
    // A kind the host did not list keeps the engine's choice.
    const map = { ...THREE, kind: 'mindmap' as const, edges: [] };
    expect((await laid(map, layouts, { defaultLayout: byKind })).method).toBe(
      'radial'
    );
  });

  it('never overrides a document’s own layout, or a sequence diagram', async () => {
    const own = { ...THREE, layout: 'tree' as const, edges: [] };
    expect(
      (await laid(own, layouts, { defaultLayout: 'custom:row' })).method
    ).toBe('tree');
    const sequence = doc({
      kind: 'sequence',
      nodes: [
        { id: 'a', shape: 'lifeline' },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    });
    expect(
      (await laid(sequence, layouts, { defaultLayout: 'custom:row' })).method
    ).toBe('sequence');
  });

  it('may be a built-in, and stands in for layered', async () => {
    const out = await laid({ ...THREE, edges: [] }, [], {
      defaultLayout: 'tree',
    });
    expect(out.method).toBe('tree');
    // A mind map told to be a graph is one.
    const map = mindMap(8);
    const asRow = await laid(map, layouts, {
      defaultLayout: { mindmap: 'custom:row' },
    });
    expect(asRow.method).toBe('custom:row');
  });

  it('falls back to layered, with a note, when the layout was not given', async () => {
    const out = await laid(THREE, [], { defaultLayout: 'custom:row' });
    expect(out.method).toBe('layered');
    expect(out.notes.map(n => n.code)).toEqual(['custom-layout-missing']);
  });

  it('is what layoutOf and editingOf answer with', () => {
    const host = {
      layouts: [{ ...row(), editing: { byPosition: false, bends: false } }],
      defaultLayout: { flowchart: 'custom:row' },
    } as const;
    const flow = { ...THREE, kind: 'flowchart' as const };
    expect(layoutOf(flow)).toBe('layered');
    expect(layoutOf(flow, host)).toBe('custom:row');
    expect(layoutOf({ ...flow, layout: 'radial' }, host)).toBe('radial');
    expect(editingOf(flow, null, host)).toEqual({
      byPosition: false,
      model: 'custom:row',
      bends: false,
      ends: true,
    });
    // One that says nothing is edited as a plain diagram is.
    expect(editingOf(flow, null, { ...host, layouts: [row()] })).toEqual({
      byPosition: true,
      model: 'custom:row',
      bends: true,
      ends: true,
    });
    expect(editingOf(flow, null)).toEqual({
      byPosition: true,
      model: null,
      bends: true,
      ends: true,
    });
  });
});

describe('a built-in on the same terms', () => {
  it('gives what layoutDoc gives when run as a host’s layout', async () => {
    const map = mindMap(40);
    const sizes = testSizes(map);
    const builtIn = await layoutDoc(map, sizes);
    // The radial layout under a host's name, for a document that asks for
    // it by that name: nothing but the contract passes between them.
    const hosted: LayoutEngine = { ...radialLayout, name: 'custom:radial' };
    const asked = await layoutDoc({ ...map, layout: 'custom:radial' }, sizes, {
      layouts: [hosted],
    });
    expect(asked.ok && asked.method).toBe('custom:radial');
    expect(asked.ok && asked.geometry).toEqual(builtIn.ok && builtIn.geometry);
  });

  it('leaves folded branches without a position', async () => {
    const map = mindMap(20);
    const folded = {
      ...map,
      nodes: map.nodes.map(n =>
        n.id === 'n1' ? { ...n, collapsed: true } : n
      ),
    };
    const out = await layoutDoc(folded, testSizes(folded));
    expect(out.ok && out.method).toBe('radial');
    expect(out.ok && out.geometry.nodes.length).toBeLessThan(20);
  });
});
