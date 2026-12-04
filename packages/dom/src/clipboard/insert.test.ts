import { type DiagramDoc, shapeRegistry } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { layoutDoc } from '@drawsmith/core/layout';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { measure } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import { addBeside, replaceDoc } from './insert';

/* A mind map or a sequence diagram added beside a diagram arrives as one
   region: its members take no place of their own, the region keeps its
   origin and size, and a second sequence diagram's notes and bars count
   its own messages. */

const FLOW: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 200, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function read(text: string): DiagramDoc {
  const out = fromMermaid(text);
  if (out.status !== 'ok') throw new Error(out.status);
  return out.doc;
}

const context = { worker: false as const };

describe('a diagram that seats its nodes, added beside', () => {
  it('arrives as one region beside a flowchart, as one step', async () => {
    const store = createDiagramStore({ doc: FLOW });
    const map = read('mindmap\n  Root\n    One\n    Two\n');
    const out = await addBeside(store, map, context);
    expect(out?.status).toBe('ok');
    const doc = store.getState().doc;
    const region = doc.groups?.find(g => g.layout?.name === 'radial');
    expect(region).toBeDefined();
    expect(region?.frame).toBe(false);
    for (const k of ['x', 'y', 'w', 'h'] as const)
      expect(region?.[k]).toBeTypeOf('number');
    // Right of the flowchart.
    expect(region?.x ?? 0).toBeGreaterThan(320);
    const members = doc.nodes.filter(n => n.group === region?.id);
    expect(members).toHaveLength(3);
    expect(members.every(n => n.x === undefined)).toBe(true);
    expect(doc.kind).toBe('flowchart');
    expect(store.getState().history.undo).toHaveLength(1);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc).toEqual(FLOW);
  });

  it('puts a second one clear of the first', async () => {
    const store = createDiagramStore({ doc: FLOW });
    await addBeside(
      store,
      read('mindmap\n  Root\n    One\n    Two\n'),
      context
    );
    await addBeside(
      store,
      read('sequenceDiagram\n  A->>B: one\n  B-->>A: two\n'),
      context
    );
    const doc = store.getState().doc;
    const measurer = createTableMeasurer(DEFAULT_FACES);
    const shapes = shapeRegistry();
    const sizes = measure(doc, { shapes, measurer }).sizes;
    const out = await layoutDoc(doc, sizes, { shapes, worker: false });
    if (!out.ok) throw new Error('not laid out');
    const [a, b] = out.geometry.regions ?? [];
    if (!a || !b) throw new Error('two regions are not drawn');
    const apart =
      a.x + a.w <= b.x ||
      b.x + b.w <= a.x ||
      a.y + a.h <= b.y ||
      b.y + b.h <= a.y;
    expect(apart).toBe(true);
  });

  it('puts a kanban board beside a flowchart, not over it', async () => {
    const store = createDiagramStore({ doc: FLOW });
    const board: DiagramDoc = {
      version: 1,
      groups: [
        {
          id: 'board',
          frame: false,
          layout: { name: 'stack', axis: 'across', gap: 32 },
        },
        {
          id: 'todo',
          group: 'board',
          label: 'To do',
          layout: { name: 'stack' },
        },
        {
          id: 'done',
          group: 'board',
          label: 'Done',
          layout: { name: 'stack' },
        },
      ],
      nodes: [
        { id: 'one', label: 'One', group: 'todo' },
        { id: 'two', label: 'Two', group: 'done' },
      ],
      edges: [],
    };
    await addBeside(store, board, context);
    const doc = store.getState().doc;
    const added = doc.groups?.find(g => g.id === 'board');
    for (const k of ['x', 'y', 'w', 'h'] as const)
      expect(added?.[k]).toBeTypeOf('number');
    const measurer = createTableMeasurer(DEFAULT_FACES);
    const shapes = shapeRegistry();
    const sizes = measure(doc, { shapes, measurer }).sizes;
    const out = await layoutDoc(doc, sizes, { shapes, worker: false });
    if (!out.ok) throw new Error('not laid out');
    // Every column stands right of the flowchart.
    const columns = out.geometry.groups.filter(g =>
      ['todo', 'done'].includes(g.id)
    );
    expect(columns).toHaveLength(2);
    for (const c of columns) expect(c.x).toBeGreaterThan(320);
  });

  it('counts a second sequence diagram past the first one’s messages', async () => {
    const text =
      'sequenceDiagram\n  A->>B: one\n  activate B\n  B->>A: two\n  deactivate B\n  Note over A: n\n';
    const store = createDiagramStore({ doc: FLOW });
    await addBeside(store, read(text), context);
    await addBeside(store, read(text), context);
    const doc = store.getState().doc;
    const regions = (doc.groups ?? []).filter(
      g => g.layout?.name === 'sequence'
    );
    expect(regions).toHaveLength(2);
    const second = regions[1]?.id;
    const messages = doc.edges.filter(e => e.variant === 'message');
    expect(messages).toHaveLength(4);
    const ranges = doc.nodes
      .filter(n => n.group === second && n.messageRange)
      .map(n => n.messageRange);
    expect(ranges).toEqual([
      { from: 2, to: 3 },
      { from: 3, to: 4 },
    ]);
  });
});

describe('a sequence diagram put in place of the diagram', () => {
  it('arrives as one region whose lifelines and messages hold no place', async () => {
    const store = createDiagramStore({ doc: FLOW });
    const seq = read(
      [
        'sequenceDiagram',
        '  actor U as User',
        '  box Shop',
        '    participant W as Web',
        '    participant A as API',
        '  end',
        '  U->>W: open',
        '  W->>+A: load',
        '  loop every second',
        '    A->>A: poll',
        '  end',
        '  A-->>-W: done',
        '  Note over W,A: cached',
      ].join('\n')
    );
    const out = await replaceDoc(store, seq, context);
    expect(out.status).toBe('ok');
    const doc = store.getState().doc;
    const region = doc.groups?.find(g => g.layout?.name === 'sequence');
    expect(region).toBeDefined();
    for (const k of ['x', 'y', 'w', 'h'] as const)
      expect(region?.[k]).toBeTypeOf('number');
    expect(
      doc.nodes.filter(n => n.x !== undefined || n.y !== undefined)
    ).toEqual([]);
    expect(doc.edges.filter(e => e.y !== undefined)).toEqual([]);
    // Laid out, it says nothing of places it ignored.
    const measurer = createTableMeasurer(DEFAULT_FACES);
    const shapes = shapeRegistry();
    const sizes = measure(doc, { shapes, measurer }).sizes;
    const laid = await layoutDoc(doc, sizes, { shapes, worker: false });
    expect(laid.notes.map(n => n.code)).not.toContain(
      'sequence-positions-ignored'
    );
    expect(store.getState().history.undo).toHaveLength(1);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc).toEqual(FLOW);
  });
});
