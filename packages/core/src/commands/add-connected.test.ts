import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramNode, Side } from '../model/types';
import { createDiagramStore } from '../store/store';
import { addConnectedNode, connectedNodePlan } from './add-connected';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';

const BOX = { w: 120, h: 60 };

/** One node at the origin, flowing top to bottom. */
const ONE = doc({
  nodes: [
    {
      id: 'a',
      label: 'Start',
      shape: 'round',
      x: 0,
      y: 0,
      ...BOX,
      style: { fill: '#0ea5e9' },
    },
  ],
});

function node(d: DiagramDoc, id: string): DiagramNode {
  return d.nodes.find(n => n.id === id) as DiagramNode;
}

describe('addConnectedNode', () => {
  it('copies the node beyond each side, centred, with the room layout leaves', () => {
    // Top to bottom: ranks are 56 apart, nodes in a rank 40.
    const want: Record<Side, { x: number; y: number }> = {
      bottom: { x: 0, y: 60 + 56 },
      top: { x: 0, y: -56 - 60 },
      right: { x: 120 + 40, y: 0 },
      left: { x: -40 - 120, y: 0 },
    };
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const r = pure(ONE, addConnectedNode, { side }, { selection: ['a'] });
      const n = node(r.doc, 'n1');
      expect(n, side).toEqual({
        id: 'n1',
        shape: 'round',
        ...BOX,
        style: { fill: '#0ea5e9' },
        ...want[side],
      });
      expect(r.select).toEqual(['n1']);
      undoable(ONE, addConnectedNode, { side }, ['a']);
    }
  });

  it('leaves by the side and arrives at the facing side', () => {
    const facing = {
      top: 'bottom',
      right: 'left',
      bottom: 'top',
      left: 'right',
    };
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const r = pure(ONE, addConnectedNode, { side, id: 'a' });
      expect(r.doc.edges, side).toEqual([
        { id: 'e1', from: 'a', to: 'n1', fromPort: side, toPort: facing[side] },
      ]);
    }
  });

  it('uses the rank gap along the flow and the node gap across it', () => {
    const lr = { ...ONE, direction: 'LR' as const };
    const right = pure(lr, addConnectedNode, { side: 'right', id: 'a' });
    expect(node(right.doc, 'n1').x).toBe(120 + 56);
    const below = pure(lr, addConnectedNode, { side: 'bottom', id: 'a' });
    expect(node(below.doc, 'n1').y).toBe(60 + 40);
    // An ER diagram keeps its own, wider ranks.
    const er = { ...ONE, kind: 'er' as const };
    const down = pure(er, addConnectedNode, { side: 'bottom', id: 'a' });
    expect(node(down.doc, 'n1').y).toBe(60 + 72);
  });

  it('goes further along to the nearest free place when something is in the way', () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, ...BOX },
        // In the way of a node 56 below a.
        { id: 'b', x: 30, y: 130, ...BOX },
      ],
    });
    const r = pure(d, addConnectedNode, { side: 'bottom', id: 'a' });
    // Past b, by the same room.
    expect(node(r.doc, 'n1')).toMatchObject({ x: 0, y: 130 + 60 + 56 });
  });

  it('makes a second node further along, never on top of the first', () => {
    const store = createDiagramStore({ doc: ONE });
    store.select(['a']);
    store.run(addConnectedNode, { side: 'right', id: 'a' });
    store.run(addConnectedNode, { side: 'right', id: 'a' });
    const [, first, second] = store.getState().doc.nodes as DiagramNode[];
    expect(first).toMatchObject({ x: 160, y: 0 });
    expect(second).toMatchObject({ x: 320, y: 0 });
    expect(store.getState().doc.edges.map(e => e.to)).toEqual([
      first?.id,
      second?.id,
    ]);
  });

  it('joins the frame the source is in, while it lands inside or the frame can grow to hold it', () => {
    const d = doc({
      nodes: [{ id: 'a', x: 0, y: 0, ...BOX, group: 'f' }],
      groups: [{ id: 'f', label: 'Frame' }],
    });
    const boxes = {
      a: { x: 0, y: 0, ...BOX },
      f: { x: -20, y: -40, w: 160, h: 120 },
    };
    const r = pure(d, addConnectedNode, { side: 'bottom', id: 'a', boxes });
    expect(node(r.doc, 'n1').group).toBe('f');
    // Dropped far outside it, the node stands on its own.
    const far = pure(d, addConnectedNode, {
      side: 'bottom',
      id: 'a',
      boxes,
      at: { x: 60, y: 600 },
    });
    expect(node(far.doc, 'n1').group).toBeUndefined();
  });

  it('leaves the frame when it cannot grow without covering another node', () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, ...BOX, group: 'f' },
        { id: 'z', x: 0, y: 200, ...BOX },
      ],
      groups: [{ id: 'f', label: 'Frame' }],
    });
    const boxes = {
      a: { x: 0, y: 0, ...BOX },
      z: { x: 0, y: 200, ...BOX },
      f: { x: -20, y: -40, w: 160, h: 120 },
    };
    const r = pure(d, addConnectedNode, { side: 'bottom', id: 'a', boxes });
    expect(node(r.doc, 'n1')).toMatchObject({ x: 0, y: 200 + 60 + 56 });
    expect(node(r.doc, 'n1').group).toBeUndefined();
  });

  it('joins a group that is not drawn as the frame round it is joined', () => {
    const d = doc({
      nodes: [{ id: 'a', x: 0, y: 0, ...BOX, group: 'u' }],
      groups: [{ id: 'u', frame: false }],
    });
    const r = pure(d, addConnectedNode, { side: 'right', id: 'a' });
    expect(node(r.doc, 'n1').group).toBe('u');
  });

  it('makes an ordinary node from a backdrop, standing on it', () => {
    const d = doc({
      nodes: [
        { id: 'bg', x: 0, y: 0, w: 400, h: 300, backdrop: true },
        { id: 'on', x: 100, y: 100, ...BOX },
      ],
    });
    const r = pure(d, addConnectedNode, { side: 'right', id: 'bg' });
    const made = node(r.doc, 'n1');
    expect(made.backdrop).toBeUndefined();
    expect(made).toMatchObject({ x: 440, y: 0, w: 400, h: 300 });
    expect(r.doc.edges[0]).toMatchObject({ from: 'bg', fromPort: 'right' });
    // A copy beside a node on a backdrop is not pushed off the backdrop.
    const beside = pure(d, addConnectedNode, { side: 'bottom', id: 'on' });
    expect(node(beside.doc, 'n1')).toMatchObject({ x: 100, y: 216 });
  });

  it('gives the ends ER and class diagrams draw by default', () => {
    const er = pure({ ...ONE, kind: 'er' }, addConnectedNode, {
      side: 'right',
      id: 'a',
    });
    expect(er.doc.edges[0]).toMatchObject({
      fromHead: 'one',
      toHead: 'zeroOrMany',
    });
    const cls = pure({ ...ONE, kind: 'class' }, addConnectedNode, {
      side: 'right',
      id: 'a',
    });
    expect(cls.doc.edges[0]).toMatchObject({ toHead: 'open' });
    expect(cls.doc.edges[0]?.fromHead).toBeUndefined();
  });

  it('copies the kind of the node: a table, a class, a C4 element, a device', () => {
    const kinds: DiagramNode[] = [
      {
        id: 'a',
        label: 'Order',
        compartments: [['PK  id  int', '    name  text']],
        style: { color: 'amber' },
      },
      {
        id: 'a',
        label: 'Base',
        compartments: [['- field: type'], ['+ method(): void']],
      },
      { id: 'a', label: 'Shop', stereotype: 'container_db', shape: 'cylinder' },
      { id: 'a', label: 'Person', stereotype: 'person', icon: 'user' },
      { id: 'a', label: 'Router', shape: 'rect', icon: 'router' },
    ];
    const want = [
      { compartments: [[]], style: { color: 'amber' }, w: 120 },
      { compartments: [[], []], w: 120 },
      { stereotype: 'container_db', shape: 'cylinder', ...BOX },
      { stereotype: 'person', icon: 'user', ...BOX },
      { shape: 'rect', icon: 'router', ...BOX },
    ];
    kinds.forEach((k, i) => {
      const start = doc({ nodes: [{ ...k, x: 0, y: 0, ...BOX }] });
      const r = pure(start, addConnectedNode, { side: 'right', id: 'a' });
      const made = node(r.doc, 'n1');
      const { id: _id, x: _x, y: _y, ...rest } = made;
      expect(rest, k.label).toEqual(want[i]);
      expect(made.label).toBeUndefined();
      undoable(start, addConnectedNode, { side: 'right', id: 'a' }, []);
    });
  });

  it('takes the node to add, and a place for its middle', () => {
    const r = pure(ONE, addConnectedNode, {
      side: 'bottom',
      id: 'a',
      node: { shape: 'diamond', label: 'Ok?' },
      size: { w: 100, h: 80 },
      at: { x: 300, y: 300 },
    });
    expect(node(r.doc, 'n1')).toEqual({
      id: 'n1',
      shape: 'diamond',
      label: 'Ok?',
      x: 250,
      y: 260,
    });
  });

  it('makes nothing from a locked or hidden node, or without one source', () => {
    const locked = doc({
      nodes: [{ id: 'a', x: 0, y: 0, ...BOX, locked: true }],
    });
    expect(
      pure(locked, addConnectedNode, { side: 'right', id: 'a' }).ops
    ).toEqual([]);
    // A program's own edit goes past the lock.
    expect(
      addConnectedNode(contextFor(locked, { ignorePolicy: true }), {
        side: 'right',
        id: 'a',
      }).ops.length
    ).toBe(2);
    const hidden = doc({
      nodes: [{ id: 'a', x: 0, y: 0, ...BOX, hidden: true }],
    });
    expect(
      pure(hidden, addConnectedNode, { side: 'right', id: 'a' }).ops
    ).toEqual([]);
    expect(pure(ONE, addConnectedNode, { side: 'right' }).ops).toEqual([]);
  });

  it('makes nothing in sequence diagrams and mind maps', () => {
    for (const kind of ['sequence', 'mindmap'] as const)
      expect(
        pure({ ...ONE, kind }, addConnectedNode, { side: 'right', id: 'a' })
          .ops,
        kind
      ).toEqual([]);
  });

  it('asks canConnect, with the new node in the document, and makes nothing when it refuses', () => {
    const asked: unknown[] = [];
    const store = createDiagramStore({
      doc: ONE,
      canConnect: q => {
        asked.push({
          from: q.from,
          to: q.to,
          shape: q.doc.nodes.find(n => n.id === q.to.id)?.shape,
        });
        return { allowed: false, reason: 'no' };
      },
    });
    store.select(['a']);
    const out = store.run(addConnectedNode, { side: 'left' });
    expect(out).toMatchObject({ ok: true, changed: false });
    expect(store.getState().doc).toBe(ONE);
    expect(asked).toEqual([
      {
        from: { id: 'a', port: 'left' },
        to: { id: 'n1', port: 'right' },
        shape: 'round',
      },
    ]);
  });

  it('is governed by the connect switch', () => {
    const store = createDiagramStore({
      doc: ONE,
      abilities: { connect: false },
    });
    const out = store.run(addConnectedNode, { side: 'left', id: 'a' });
    expect(out).toMatchObject({ changed: false });
  });

  it('plans what it adds without changing anything', () => {
    const plan = connectedNodePlan(contextFor(ONE, { selection: ['a'] }), {
      side: 'right',
    });
    expect(plan?.node).toMatchObject({ id: 'n1', x: 160, y: 0 });
    expect(plan?.edge).toEqual({ id: 'e1', fromPort: 'right', toPort: 'left' });
  });
});
