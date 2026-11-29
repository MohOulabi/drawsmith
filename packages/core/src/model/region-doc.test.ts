import { describe, expect, it } from 'vitest';
import type { Sizes } from '../geometry/types';
import { fromMermaid } from '../mermaid';
import { here, readText } from '../schema/test-files';
import { asRegion } from './as-region';
import { innerDoc, kindWithin, regionDoc } from './region-doc';
import type { DiagramDoc, DiagramNode } from './types';

/* A mind map region holding a sequence region inside a plain frame, beside
   a free node, with lines inside, across and between them. */
const DOC: DiagramDoc = {
  version: 1,
  direction: 'LR',
  icons: [
    {
      id: 'dot',
      viewBox: [0, 0, 4, 4],
      paths: [{ d: 'M0 0h4v4H0z', paint: 'fill' }],
    },
  ],
  nodes: [
    { id: 'free', x: 10, y: 10 },
    { id: 'root', group: 'map' },
    { id: 'topic', group: 'map' },
    { id: 'a', shape: 'lifeline', group: 'talk' },
    { id: 'b', shape: 'lifeline', group: 'talk' },
  ],
  edges: [
    { id: 'e1', from: 'root', to: 'topic' },
    { id: 'e2', from: 'topic', to: 'a' },
    { id: 'm1', from: 'a', to: 'b', variant: 'message' },
    { id: 'e3', from: 'free', to: 'b' },
  ],
  groups: [
    { id: 'map', frame: false, layout: { name: 'radial', oneSided: true } },
    { id: 'box', group: 'map', label: 'Box' },
    {
      id: 'talk',
      group: 'box',
      layout: { name: 'sequence', direction: 'RL' },
    },
  ],
};

describe('innerDoc', () => {
  it("gives a region's rule its members, placeholders and own lines", () => {
    expect(innerDoc(DOC, 'map')).toEqual({
      version: 1,
      kind: 'mindmap',
      layout: 'radial',
      direction: 'LR',
      oneSided: true,
      icons: DOC.icons,
      nodes: [{ id: 'root' }, { id: 'topic' }, { id: 'talk', group: 'box' }],
      edges: [
        { id: 'e1', from: 'root', to: 'topic' },
        { id: 'e2', from: 'topic', to: 'talk' },
      ],
      groups: [{ id: 'box', label: 'Box' }],
    });
    expect(innerDoc(DOC, 'talk')).toEqual({
      version: 1,
      kind: 'sequence',
      direction: 'RL',
      icons: DOC.icons,
      nodes: [
        { id: 'a', shape: 'lifeline' },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm1', from: 'a', to: 'b', variant: 'message' }],
    });
  });

  it('gives the canvas the document with each top-level region holding its place', () => {
    const canvas = innerDoc(DOC, null);
    expect(canvas?.nodes).toEqual([
      { id: 'free', x: 10, y: 10 },
      { id: 'map' },
    ]);
    expect(canvas?.edges).toEqual([{ id: 'e3', from: 'free', to: 'map' }]);
    expect(canvas?.groups).toBeUndefined();
    expect(canvas?.direction).toBe('LR');
    expect(canvas?.icons).toBe(DOC.icons);
  });

  it('is read once, and the canvas of a document with no region is itself', () => {
    expect(innerDoc(DOC, 'map')).toBe(innerDoc(DOC, 'map'));
    const plain: DiagramDoc = { version: 1, nodes: [{ id: 'n' }], edges: [] };
    expect(innerDoc(plain, null)).toBe(plain);
    expect(innerDoc(DOC, 'box')).toBeUndefined();
    expect(innerDoc(DOC, 'nothing')).toBeUndefined();
  });

  it("makes a self-loop of a line from a member to its own region's group", () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [{ id: 'up', from: 'a', to: 'talk' }],
    };
    expect(innerDoc(doc, 'map')?.edges).toEqual([
      { id: 'up', from: 'talk', to: 'talk' },
    ]);
  });
});

describe('regionDoc', () => {
  const sizes: Sizes = {
    nodes: ['free', 'root', 'topic', 'a', 'b'].map(id => ({
      id,
      w: 40,
      h: 20,
    })),
    groupTitles: [{ id: 'box', w: 30, h: 16 }],
    edgeLabels: [
      { id: 'e1', label: { w: 10, h: 8 } },
      { id: 'm1', label: { w: 12, h: 8 } },
    ],
  };

  it('cuts the sizes to the region and sizes each placeholder', () => {
    const made = regionDoc(
      DOC,
      'map',
      sizes,
      new Map([['talk', { w: 200, h: 120, x: 5, y: 6 }]])
    );
    expect(made?.doc.nodes.at(-1)).toEqual({
      id: 'talk',
      group: 'box',
      w: 200,
      h: 120,
      x: 5,
      y: 6,
    });
    expect(made?.sizes).toEqual({
      nodes: [
        { id: 'root', w: 40, h: 20 },
        { id: 'topic', w: 40, h: 20 },
        { id: 'talk', w: 200, h: 120 },
      ],
      groupTitles: [{ id: 'box', w: 30, h: 16 }],
      edgeLabels: [{ id: 'e1', label: { w: 10, h: 8 } }],
    });
  });

  it('holds a collapsed region in at its collapsed box', () => {
    const shut: DiagramDoc = {
      ...DOC,
      groups: [
        { id: 'map', frame: false, layout: { name: 'radial' } },
        { id: 'box', group: 'map' },
        {
          id: 'talk',
          group: 'box',
          collapsed: true,
          layout: { name: 'sequence' },
        },
      ],
    };
    const made = regionDoc(
      shut,
      'map',
      { ...sizes, groupTitles: [{ id: 'talk', w: 138, h: 56 }] },
      new Map()
    );
    expect(made?.sizes.nodes.at(-1)).toEqual({ id: 'talk', w: 138, h: 56 });
    expect(made?.sizes.groupTitles).toEqual([]);
  });

  it('hands a document with no region back with its sizes', () => {
    const plain: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'free' }],
      edges: [],
    };
    const made = regionDoc(plain, null, sizes, new Map());
    expect(made?.doc).toBe(plain);
    expect(made?.sizes).toBe(sizes);
  });
});

describe('kindWithin', () => {
  it('names the kind a region draws, or the document’s own', () => {
    expect(kindWithin(DOC, 'map')).toBe('mindmap');
    expect(kindWithin(DOC, 'box')).toBe('mindmap');
    expect(kindWithin(DOC, 'talk')).toBe('sequence');
    expect(kindWithin(DOC, undefined)).toBeUndefined();
    expect(kindWithin({ ...DOC, kind: 'network' }, 'nothing')).toBe('network');
  });
});

/* The message indices of two sequence diagrams made into regions of one
   document count every message of the document; each region's rule must
   still be given its own diagram's indices. */
describe('two sequence regions in one document', () => {
  const read = (name: string): DiagramDoc => {
    const out = fromMermaid(
      readText(here(`../../../../corpus/mermaid/sequence/${name}.mmd`))
    );
    if (out.status !== 'ok') throw new Error(name);
    return out.doc;
  };
  const first = asRegion(read('checkout-payment'));
  const second = asRegion(read('travel-booking-saga'));
  const count = (d: DiagramDoc) =>
    d.edges.filter(e => e.variant === 'message').length;
  /* `doc` with every id under `prefix` and its message indices moved past
     `offset` messages, as adding it after another diagram does. */
  const moved = (
    doc: DiagramDoc,
    prefix: string,
    offset: number
  ): DiagramDoc => {
    const id = (x: string) => `${prefix}${x}`;
    const node = (n: DiagramNode): DiagramNode => {
      const out: DiagramNode = { ...n, id: id(n.id) };
      if (n.group !== undefined) out.group = id(n.group);
      if (n.lifeline !== undefined) out.lifeline = id(n.lifeline);
      if (n.lifelineTo !== undefined) out.lifelineTo = id(n.lifelineTo);
      if (n.createAt !== undefined) out.createAt = n.createAt + offset;
      if (n.destroyAt !== undefined) out.destroyAt = n.destroyAt + offset;
      if (n.messageRange)
        out.messageRange = {
          from: n.messageRange.from + offset,
          to: n.messageRange.to + offset,
        };
      if (n.branches)
        out.branches = n.branches.map(b => ({ ...b, at: b.at + offset }));
      return out;
    };
    return {
      ...doc,
      nodes: doc.nodes.map(node),
      edges: doc.edges.map(e => ({
        ...e,
        id: id(e.id),
        from: id(e.from),
        to: id(e.to),
      })),
      groups: (doc.groups ?? []).map(g => ({
        ...g,
        id: id(g.id),
        ...(g.group !== undefined ? { group: id(g.group) } : {}),
      })),
    };
  };
  const a = moved(first, 'a.', 0);
  const both: DiagramDoc = {
    version: 1,
    kind: 'free',
    nodes: [...a.nodes, ...moved(second, 'b.', count(first)).nodes],
    edges: [...a.edges, ...moved(second, 'b.', count(first)).edges],
    groups: [
      ...(a.groups ?? []),
      ...(moved(second, 'b.', count(first)).groups ?? []),
    ],
  };

  it('uses the indices it remaps', () => {
    const ranged = (d: DiagramDoc) =>
      d.nodes.filter(
        n => n.messageRange || n.branches || n.createAt !== undefined
      );
    expect(ranged(first).length).toBeGreaterThan(0);
    expect(ranged(second).length).toBeGreaterThan(0);
    expect(second.nodes.some(n => n.branches)).toBe(true);
  });

  it("gives each region's rule its own diagram's indices", () => {
    const alone = moved(second, 'b.', 0);
    expect(innerDoc(both, 'b.region:1')).toEqual(innerDoc(alone, 'b.region:1'));
    expect(innerDoc(both, 'a.region:1')).toEqual(innerDoc(a, 'a.region:1'));
  });

  it("gives back the diagram's own nodes", () => {
    const alone = moved(second, 'b.', 0);
    const inner = innerDoc(both, 'b.region:1');
    expect(inner?.nodes).toEqual(
      alone.nodes.map(({ group, ...n }) =>
        group === 'b.region:1' ? n : { ...n, group }
      )
    );
  });
});
