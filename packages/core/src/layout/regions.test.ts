import { describe, expect, it } from 'vitest';
import type { Geometry } from '../geometry/types';
import { asRegion } from '../model/as-region';
import type { DiagramDoc } from '../model/types';
import { layoutDoc } from './layout-doc';
import { asPlaced, seatedCorpus, sizesOf } from './test-regions';

/* A region is laid out by its own rule in its own frame and moved by its
   origin, so a mind map or a sequence diagram made into a region draws
   every box and line where the whole document does, moved by the
   region's origin. */

const SEATED = seatedCorpus();

async function laid(doc: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(doc, sizesOf(doc).sizes, { worker: false });
  if (!out.ok) throw new Error(JSON.stringify(out.notes));
  return out.geometry;
}

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Plans' },
    { id: 'a', label: 'Travel' },
    { id: 'b', label: 'Work' },
    { id: 'c', label: 'Rest' },
  ],
  edges: [
    { id: 'e1', from: 'root', to: 'a' },
    { id: 'e2', from: 'root', to: 'b' },
    { id: 'e3', from: 'a', to: 'c' },
  ],
};

const TALK: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'ann', shape: 'lifeline', label: 'Ann' },
    { id: 'bob', shape: 'lifeline', label: 'Bob' },
  ],
  edges: [
    { id: 'm1', from: 'ann', to: 'bob', variant: 'message', label: 'Hello' },
    {
      id: 'm2',
      from: 'bob',
      to: 'ann',
      variant: 'message',
      messageType: 'return',
      label: 'Hi',
    },
  ],
};

describe('a region laid out by its own rule', () => {
  it('reads mind maps and sequence diagrams from the corpus', () => {
    expect(SEATED.length).toBeGreaterThan(4);
  });

  it.each(SEATED)(
    '%s draws as the whole document, moved by its origin',
    async (_, doc) => {
      const whole = await laid(doc);
      const region = asRegion(doc);
      const parts = await laid(region);
      const box = parts.regions?.[0];
      expect(box).toBeDefined();
      if (!box) return;
      const { regions: _r, ...drawn } = parts;
      expect(drawn).toEqual(asPlaced(doc, whole, box.origin));
      // The origin is a whole point, and the box holds all the region draws.
      expect(Number.isInteger(box.origin.x)).toBe(true);
      expect(Number.isInteger(box.origin.y)).toBe(true);
      const b = asPlaced(doc, whole, box.origin).bounds;
      expect([box.x, box.y, box.w, box.h]).toEqual([b.x, b.y, b.w, b.h]);
    },
    30_000
  );

  it('places a region at the origin it stores', async () => {
    const region = asRegion(MAP);
    const placed: DiagramDoc = {
      ...region,
      groups: (region.groups ?? []).map(g =>
        g.id === 'region:1' ? { ...g, x: 400, y: 300, w: 1, h: 1 } : g
      ),
    };
    const whole = await laid(MAP);
    const g = await laid(placed);
    expect(g.regions?.[0]?.origin).toEqual({ x: 400, y: 300 });
    // The root's centre is at the origin.
    const root = g.nodes.find(n => n.id === 'root');
    expect(root && root.x + root.w / 2).toBe(400);
    expect(root && root.y + root.h / 2).toBe(300);
    const { regions: _r, ...drawn } = g;
    expect(drawn).toEqual(asPlaced(MAP, whole, { x: 400, y: 300 }));
  });

  it('takes a sequence region at its full height, stems included', async () => {
    const g = await laid(asRegion(TALK));
    const box = g.regions?.[0];
    const ann = g.nodes.find(n => n.id === 'ann');
    expect(box && ann).toBeTruthy();
    if (!box || !ann) return;
    expect(ann.stem).toBeGreaterThan(0);
    expect(box.y + box.h).toBeGreaterThanOrEqual(
      ann.y + ann.h + (ann.stem ?? 0)
    );
    expect(box.h).toBeGreaterThan(ann.h * 2);
  });

  it('places free nodes beside a region and strips its placeholder', async () => {
    const region = asRegion(MAP);
    const doc: DiagramDoc = {
      ...region,
      nodes: [
        ...region.nodes,
        { id: 'start', label: 'Start', x: -400, y: 0 },
        { id: 'next', label: 'Next' },
      ],
      edges: [
        ...region.edges,
        { id: 'f1', from: 'start', to: 'next' },
        { id: 'f2', from: 'next', to: 'b' },
      ],
    };
    const out = await layoutDoc(doc, sizesOf(doc).sizes, { worker: false });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.method).toBe('arranged');
    const ids = out.geometry.nodes.map(n => n.id);
    expect(ids).toEqual(['root', 'a', 'b', 'c', 'start', 'next']);
    expect(out.arranged?.placed).toEqual(['next']);
    expect(out.notes.every(n => n.id !== 'region:1')).toBe(true);
    expect(out.geometry.regions?.map(r => r.id)).toEqual(['region:1']);
    // The map is drawn as on its own, moved by its origin.
    const whole = await laid(MAP);
    const origin = out.geometry.regions?.[0]?.origin ?? { x: 0, y: 0 };
    const moved = asPlaced(MAP, whole, origin);
    for (const n of moved.nodes)
      expect(out.geometry.nodes.find(m => m.id === n.id)).toEqual(n);
    // The free node keeps its place.
    expect(out.geometry.nodes.find(n => n.id === 'start')?.x).toBe(-400);
    // Two regions: each is moved by its own origin.
    const both = await laid({
      ...doc,
      nodes: [
        ...doc.nodes,
        { id: 'p', shape: 'lifeline', label: 'P', group: 'talk' },
        { id: 'q', shape: 'lifeline', label: 'Q', group: 'talk' },
      ],
      edges: [
        ...doc.edges,
        { id: 'pq', from: 'p', to: 'q', variant: 'message', label: 'Ping' },
      ],
      groups: [
        ...(doc.groups ?? []),
        { id: 'talk', frame: false, layout: { name: 'sequence' } },
      ],
    });
    expect(both.regions?.map(r => r.id)).toEqual(['region:1', 'talk']);
  });

  it('leaves the canvas’s lines out with routes none', async () => {
    const region = asRegion(MAP);
    const doc: DiagramDoc = {
      ...region,
      nodes: [
        ...region.nodes,
        { id: 'start', label: 'Start', x: -400, y: 0 },
        { id: 'end', label: 'End', x: -400, y: 200 },
      ],
      edges: [
        ...region.edges,
        { id: 'f1', from: 'start', to: 'end' },
        { id: 'f2', from: 'end', to: 'b' },
      ],
      groups: (region.groups ?? []).map(g => ({ ...g, x: 0, y: 0 })),
    };
    const sizes = sizesOf(doc).sizes;
    const all = await layoutDoc(doc, sizes, { worker: false });
    const own = await layoutDoc(doc, sizes, { worker: false, routes: 'none' });
    expect(all.ok && own.ok).toBe(true);
    if (!all.ok || !own.ok) return;
    expect(own.geometry.edges.map(e => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(own.geometry.nodes).toEqual(all.geometry.nodes);
    expect(own.geometry.regions).toEqual(all.geometry.regions);
    for (const e of own.geometry.edges)
      expect(e).toEqual(all.geometry.edges.find(a => a.id === e.id));
  });

  it('keeps a document with no seating region on its own path', async () => {
    const plain: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b' }],
      groups: [{ id: 'g', layout: { name: 'tree' } }],
    };
    const g = await laid(plain);
    expect(g.regions).toBeUndefined();
  });

  it('draws a region kept from the last layout as a fresh layout does', async () => {
    const map = asRegion(MAP);
    const doc: DiagramDoc = {
      ...map,
      nodes: [...map.nodes, { id: 'free', label: 'Free', x: -300, y: 0 }],
      groups: (map.groups ?? []).map(g => ({ ...g, x: 0, y: 0, w: 1, h: 1 })),
    };
    const fresh = (d: DiagramDoc) =>
      JSON.parse(JSON.stringify(d)) as DiagramDoc;
    const run = async (d: DiagramDoc) => {
      const out = await layoutDoc(d, sizesOf(d).sizes, { worker: false });
      if (!out.ok) throw new Error('not laid out');
      return out.geometry;
    };
    await run(doc);
    // The free node moves: the region is kept, and draws the same.
    const moved: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'free' ? { ...n, x: -280 } : n)),
    };
    expect(await run(moved)).toEqual(await run(fresh(moved)));
    // A topic is relabelled: the region is laid out again.
    const topic = map.nodes.find(n => n.group !== undefined && n.id !== 'free');
    const relabelled: DiagramDoc = {
      ...moved,
      nodes: moved.nodes.map(n =>
        n === topic ? { ...n, label: `${n.label} with more words` } : n
      ),
    };
    const after = await run(relabelled);
    expect(after).toEqual(await run(fresh(relabelled)));
    expect(after).not.toEqual(await run(moved));
  });
});
