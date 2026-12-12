import { describe, expect, it } from 'vitest';

import { fromMermaid } from '../mermaid/from-mermaid';
import { toMermaid } from '../mermaid/write/to-mermaid';
import { asRegion } from '../model/as-region';
import { directionsOf } from '../model/editing';
import type { DiagramDoc } from '../model/types';
import {
  addNode,
  addRow,
  addWaypoint,
  align,
  bringToFront,
  clearWaypoints,
  collectElements,
  connect,
  deleteElements,
  distribute,
  duplicate,
  editorGrid,
  elementStyle,
  GRID_SIZE,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  group,
  insertTemplate,
  moveBy,
  moveGroup,
  moveWaypoint,
  paste,
  patch,
  reconnect,
  relabel,
  relabelGroup,
  removeRow,
  removeWaypoint,
  reorderByOne,
  reorderElement,
  resize,
  sendToBack,
  setBackground,
  setDirection,
  setGrid,
  setGridSize,
  setHidden,
  setLabelAt,
  setLayout,
  setRow,
  setWaypoints,
  styleSelection,
  toggleGrid,
  ungroup,
} from './index';
import { doc, pure, undoable } from './test-commands';

/* A flowchart: a and b loose, c and d in g1, e locked, g2 nested in g1. */
const FLOW: DiagramDoc = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 50 },
    { id: 'b', label: 'B', x: 200, y: 0, w: 100, h: 50 },
    { id: 'c', label: 'C', x: 400, y: 100, w: 100, h: 50, group: 'g1' },
    { id: 'd', x: 400, y: 200, w: 100, h: 50, group: 'g2' },
    { id: 'e', label: 'E', x: 0, y: 300, w: 100, h: 50, locked: true },
    { id: 'f', label: 'F' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 150, y: 25 }] },
    { id: 'bc', from: 'b', to: 'c', label: 'go' },
    { id: 'cd', from: 'c', to: 'd', waypoints: [{ x: 450, y: 175 }] },
    { id: 'ae', from: 'a', to: 'e', waypoints: [{ x: 50, y: 200 }] },
  ],
  groups: [
    { id: 'g1', label: 'G1' },
    { id: 'g2', group: 'g1' },
  ],
});

/* A sequence: three lifelines, two messages, an activation bar pinned to
   p1. */
const SEQ: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [
    { id: 'p0', shape: 'lifeline', label: 'P0', x: 0, y: 0 },
    { id: 'p1', shape: 'lifeline', label: 'P1', x: 200, y: 0 },
    { id: 'p2', shape: 'lifeline', label: 'P2', x: 400, y: 0 },
    { id: 'bar', lifeline: 'p1', x: 195, y: 100, w: 10, h: 60 },
  ],
  edges: [
    { id: 'm1', from: 'p0', to: 'p1', variant: 'message', y: 100 },
    { id: 'm2', from: 'p1', to: 'p2', variant: 'message', y: 200 },
  ],
});

const node = (d: DiagramDoc, id: string) => d.nodes.find(n => n.id === id);
const edge = (d: DiagramDoc, id: string) => d.edges.find(e => e.id === id);

describe('addNode', () => {
  it('adds a lifeline to a sequence diagram at its turn, with no place, as Mermaid reads it back', () => {
    const read = fromMermaid(
      'sequenceDiagram\n  participant a as Client\n  participant b as Store\n  a->>b: save'
    );
    if (read.status !== 'ok') throw new Error('not read');
    const seq = read.doc;
    const between = pure(seq, addNode, {
      node: { id: 'm', shape: 'lifeline', label: 'Cache', x: 9, y: 9 },
      at: { x: 50, y: 50 },
      index: 1,
    });
    expect(between.select).toEqual(['m']);
    expect(node(between.doc, 'm')).toEqual({
      id: 'm',
      shape: 'lifeline',
      label: 'Cache',
    });
    const last = pure(between.doc, addNode, {
      node: { id: 'z', shape: 'lifeline', label: 'Log' },
    });
    expect(
      last.doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id)
    ).toEqual(['a', 'm', 'b', 'z']);
    const text = toMermaid(last.doc).text;
    expect(text).toMatch(
      /participant a[^\n]*\n[^\n]*participant m[^\n]*\n[^\n]*participant b[^\n]*\n[^\n]*participant z/
    );
    const back = fromMermaid(text);
    expect(back.status === 'ok' && back.doc.nodes.map(n => n.id)).toEqual([
      'a',
      'm',
      'b',
      'z',
    ]);
    undoable(seq, addNode, { node: { shape: 'lifeline' }, index: 0 });
  });

  it('adds the content as given, with a fresh id, and selects it', () => {
    const r = pure(FLOW, addNode, {
      node: { shape: 'diamond', label: 'Decision?' },
      at: { x: 10, y: 20 },
    });
    expect(r.ops).toEqual([
      {
        op: 'add',
        node: { shape: 'diamond', label: 'Decision?', id: 'n1', x: 10, y: 20 },
      },
    ]);
    expect(r.select).toEqual(['n1']);
    undoable(FLOW, addNode, { node: { label: 'x' } });
  });

  it('writes no size, colour or other default', () => {
    const r = pure(FLOW, addNode, { node: { shape: 'rect' } });
    expect(r.doc.nodes.at(-1)).toEqual({ shape: 'rect', id: 'n1' });
  });

  it('nudges a node that lands exactly on another', () => {
    const r = pure(FLOW, addNode, { at: { x: 0, y: 0 } });
    expect(r.doc.nodes.at(-1)).toMatchObject({ x: 24, y: 24 });
  });

  it('takes ids from the context', () => {
    const r = pure(FLOW, addNode, {}, { newId: kind => `${kind}-custom` });
    expect(r.select).toEqual(['node-custom']);
  });
});

describe('connect', () => {
  it('draws a flow edge with no defaults written', () => {
    const r = pure(FLOW, connect, { from: 'a', to: 'c' });
    expect(r.ops).toEqual([
      { op: 'connect', from: 'a', to: 'c', edge: { id: 'e1' } },
    ]);
    expect(r.doc.edges.at(-1)).toEqual({ id: 'e1', from: 'a', to: 'c' });
    expect(r.select).toEqual(['e1']);
    const after = undoable(FLOW, connect, { from: 'a', to: 'c' }, ['a']);
    expect(after.selection).toEqual(['e1']);
  });

  it('gives an ER or a class edge the ends that diagram draws', () => {
    const er: DiagramDoc = { ...FLOW, kind: 'er' };
    expect(pure(er, connect, { from: 'a', to: 'c' }).doc.edges.at(-1)).toEqual({
      id: 'e1',
      from: 'a',
      to: 'c',
      fromHead: 'one',
      toHead: 'zeroOrMany',
    });
    const cls: DiagramDoc = { ...FLOW, kind: 'class' };
    expect(pure(cls, connect, { from: 'a', to: 'c' }).doc.edges.at(-1)).toEqual(
      { id: 'e1', from: 'a', to: 'c', toHead: 'open' }
    );
    // Ends given are kept as they are.
    expect(
      pure(er, connect, {
        from: 'a',
        to: 'c',
        edge: { toHead: 'one' },
      }).doc.edges.at(-1)
    ).toEqual({ id: 'e1', from: 'a', to: 'c', toHead: 'one' });
  });

  it('makes a message between lifelines, in time order by y', () => {
    const r = pure(SEQ, connect, {
      from: 'p2',
      to: 'p0',
      edge: { label: 'reply', y: 150 },
    });
    expect(r.doc.edges.map(e => e.id)).toEqual(['m1', 'e1', 'm2']);
    expect(edge(r.doc, 'e1')).toEqual({
      id: 'e1',
      from: 'p2',
      to: 'p0',
      label: 'reply',
      y: 150,
      variant: 'message',
    });
    undoable(SEQ, connect, { from: 'p0', to: 'p0', edge: { y: 300 } });
  });

  it('keeps ports and a self-loop as given, and refuses unknown ends', () => {
    const r = pure(FLOW, connect, {
      from: 'a',
      to: 'a',
      edge: { fromPort: 'right', toPort: 'top' },
    });
    expect(r.doc.edges.at(-1)).toMatchObject({
      from: 'a',
      to: 'a',
      fromPort: 'right',
    });
    expect(pure(FLOW, connect, { from: 'a', to: 'zz' }).ops).toEqual([]);
  });
});

describe('deleteElements', () => {
  it('deletes the selection; edges go with their nodes', () => {
    const r = pure(FLOW, deleteElements, {}, { selection: ['b'] });
    expect(r.ops).toEqual([{ op: 'remove', id: 'b' }]);
    expect(r.doc.edges.map(e => e.id)).toEqual(['cd', 'ae']);
    expect(r.select).toEqual([]);
    const after = undoable(FLOW, deleteElements, {}, ['b', 'ab']);
    expect(after.selection).toEqual([]);
  });

  it('takes pinned nodes with a lifeline, without naming them twice', () => {
    const r = pure(SEQ, deleteElements, { ids: ['p1', 'bar', 'm1'] });
    expect(r.ops).toEqual([{ op: 'remove', id: 'p1' }]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['p0', 'p2']);
    undoable(SEQ, deleteElements, { ids: ['p1', 'm2'] });
  });

  it('takes a fragment, a bar or a loose note whose every message goes', () => {
    const read = fromMermaid(
      [
        'sequenceDiagram',
        '  participant W as Web',
        '  participant A as API',
        '  participant D as DB',
        '  W->>A: Start',
        '  loop every second',
        '    A->>+D: Poll',
        '  end',
        '  Note right of D: aside',
        '  opt cached',
        '    A->>W: Badge',
        '  end',
        '  A->>D: Write',
        '  deactivate D',
      ].join('\n')
    );
    if (read.status !== 'ok') throw new Error('not read');
    const seq: DiagramDoc = {
      ...read.doc,
      nodes: [
        ...read.doc.nodes,
        { id: 'loose', shape: 'note', messageRange: { from: 1, to: 1 } },
      ],
    };
    const ids = (d: DiagramDoc) => d.nodes.map(n => n.id);
    // The loop held Poll alone: it goes with it, and the opt stays on Badge.
    const poll = pure(seq, deleteElements, { ids: ['message:1'] });
    expect(ids(poll.doc)).toEqual([
      'W',
      'A',
      'D',
      'fragment:1',
      'activation:0',
      'note:0',
    ]);
    expect(node(poll.doc, 'fragment:1')?.messageRange).toEqual({
      from: 1,
      to: 1,
    });
    undoable(seq, deleteElements, { ids: ['message:1'] });
    // Web takes Start and Badge, so the opt round Badge goes too.
    const web = pure(seq, deleteElements, { ids: ['W'] });
    expect(ids(web.doc)).toEqual([
      'A',
      'D',
      'fragment:0',
      'activation:0',
      'note:0',
      'loose',
    ]);
    // A bar goes when every message it spans goes, a note on a lifeline
    // stays in its row.
    const all = pure(seq, deleteElements, {
      ids: ['message:1', 'message:2', 'message:3'],
    });
    expect(ids(all.doc)).toEqual(['W', 'A', 'D', 'note:0']);
    // A locked fragment stays.
    const locked: DiagramDoc = {
      ...seq,
      nodes: seq.nodes.map(n =>
        n.id === 'fragment:0' ? { ...n, locked: true } : n
      ),
    };
    expect(
      ids(pure(locked, deleteElements, { ids: ['message:1'] }).doc)
    ).toContain('fragment:0');
  });

  it('deletes a group with everything in it', () => {
    const r = pure(FLOW, deleteElements, { ids: ['g1'] });
    expect(r.doc.groups).toEqual([]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'e', 'f']);
    undoable(FLOW, deleteElements, {}, ['g1']);
  });

  it('leaves locked elements and the groups around them', () => {
    const locked = doc({
      ...FLOW,
      nodes: FLOW.nodes.map(n => (n.id === 'd' ? { ...n, locked: true } : n)),
    });
    const r = pure(locked, deleteElements, {}, { selection: ['g1', 'e'] });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'd', 'e', 'f']);
    expect(r.doc.groups?.map(g => g.id)).toEqual(['g1', 'g2']);
    expect(r.select).toEqual(['g1', 'e']);
    const forced = pure(
      locked,
      deleteElements,
      {},
      { selection: ['e'], ignorePolicy: true }
    );
    expect(node(forced.doc, 'e')).toBeUndefined();
  });
});

describe('relabel', () => {
  it('sets a label, and clears it when empty', () => {
    expect(pure(FLOW, relabel, { id: 'a', label: 'Start' }).ops).toEqual([
      { op: 'update', id: 'a', set: { label: 'Start' } },
    ]);
    expect(pure(FLOW, relabel, { id: 'bc', label: '' }).doc.edges[1]).toEqual({
      id: 'bc',
      from: 'b',
      to: 'c',
    });
    expect(pure(FLOW, relabel, { id: 'a', label: 'A' }).ops).toEqual([]);
    undoable(FLOW, relabel, { id: 'g1', label: 'Zone' });
  });

  it('leaves a locked element as it is, as its text field does', () => {
    expect(pure(FLOW, relabel, { id: 'e', label: 'x' }).ops).toEqual([]);
    // A program's own edit is free.
    expect(
      pure(FLOW, relabel, { id: 'e', label: 'x' }, { ignorePolicy: true }).ops
    ).toHaveLength(1);
  });
});

describe('patch', () => {
  it('sets fields, merges style, and clears with null or undefined', () => {
    const r = pure(FLOW, patch, {
      id: 'ab',
      set: { style: { color: 'rose' }, dash: true, waypoints: null },
    });
    expect(edge(r.doc, 'ab')).toEqual({
      id: 'ab',
      from: 'a',
      to: 'b',
      style: { color: 'rose' },
      dash: true,
    });
    expect(
      pure(FLOW, patch, { id: 'f', set: { label: undefined } }).ops
    ).toEqual([{ op: 'update', id: 'f', unset: ['label'] }]);
    undoable(FLOW, patch, { id: 'a', set: { link: 'https://x.dev' } });
  });
});

describe('reconnect', () => {
  it('moves an end and drops its old port', () => {
    const ported = doc({
      ...FLOW,
      edges: [{ id: 'x', from: 'a', to: 'b', toPort: 'left' }],
    });
    const r = pure(ported, reconnect, { id: 'x', end: 'to', target: 'f' });
    expect(edge(r.doc, 'x')).toEqual({ id: 'x', from: 'a', to: 'f' });
    const reported = pure(ported, reconnect, {
      id: 'x',
      end: 'to',
      target: 'b',
      port: 'top',
    });
    expect(edge(reported.doc, 'x')?.toPort).toBe('top');
    undoable(ported, reconnect, { id: 'x', end: 'from', target: 'g1' });
  });

  it('to another node with no port, gives back the side, the place and the bends', () => {
    const placed = doc({
      ...FLOW,
      edges: [
        {
          id: 'x',
          from: 'a',
          to: 'b',
          toPort: 'left',
          toAt: 0.25,
          fromPort: 'right',
          fromAt: 0.5,
          waypoints: [{ x: 10, y: 20 }],
        },
      ],
    });
    const r = pure(placed, reconnect, { id: 'x', end: 'to', target: 'f' });
    expect(edge(r.doc, 'x')).toEqual({
      id: 'x',
      from: 'a',
      to: 'f',
      fromPort: 'right',
      fromAt: 0.5,
    });
    undoable(placed, reconnect, { id: 'x', end: 'to', target: 'f' });
    // With a side and a place given, the new end takes both.
    const fixed = pure(placed, reconnect, {
      id: 'x',
      end: 'to',
      target: 'f',
      port: 'top',
      at: 0.75,
    });
    expect(edge(fixed.doc, 'x')).toMatchObject({ toPort: 'top', toAt: 0.75 });
    expect(edge(fixed.doc, 'x')?.waypoints).toBeUndefined();
  });

  it('on the same node, sets or gives back the place and keeps the bends', () => {
    const placed = doc({
      ...FLOW,
      edges: [
        {
          id: 'x',
          from: 'a',
          to: 'b',
          toPort: 'left',
          toAt: 0.25,
          waypoints: [{ x: 10, y: 20 }],
        },
      ],
    });
    const along = pure(placed, reconnect, {
      id: 'x',
      end: 'to',
      target: 'b',
      port: 'left',
      at: 0.6,
    });
    expect(along.ops).toEqual([{ op: 'update', id: 'x', set: { toAt: 0.6 } }]);
    expect(edge(along.doc, 'x')?.waypoints).toEqual([{ x: 10, y: 20 }]);
    // A drop on the side's point: the side, its place given back.
    for (const at of [undefined, null]) {
      const middle = pure(placed, reconnect, {
        id: 'x',
        end: 'to',
        target: 'b',
        port: 'left',
        ...(at === null ? { at } : {}),
      });
      expect(middle.ops).toEqual([{ op: 'update', id: 'x', unset: ['toAt'] }]);
    }
    // Another side: the place goes with the old one.
    const top = pure(placed, reconnect, {
      id: 'x',
      end: 'to',
      target: 'b',
      port: 'top',
    });
    expect(edge(top.doc, 'x')).toMatchObject({ toPort: 'top' });
    expect(edge(top.doc, 'x')?.toAt).toBeUndefined();
    // The body: neither side nor place.
    const body = pure(placed, reconnect, { id: 'x', end: 'to', target: 'b' });
    expect(edge(body.doc, 'x')?.toPort).toBeUndefined();
    expect(edge(body.doc, 'x')?.toAt).toBeUndefined();
    // Nothing to change.
    expect(
      pure(placed, reconnect, {
        id: 'x',
        end: 'to',
        target: 'b',
        port: 'left',
        at: 0.25,
      }).ops
    ).toEqual([]);
  });

  it('keeps a place only with a side of a node', () => {
    const plain = doc({
      ...FLOW,
      edges: [{ id: 'x', from: 'a', to: 'b' }],
    });
    for (const args of [
      { target: 'b', at: 0.5 },
      { target: 'b', port: 'false', at: 0.5 },
      { target: 'g1', port: 'top', at: 0.5 },
      { target: 'b', port: 'top', at: 2 },
    ]) {
      const r = pure(plain, reconnect, { id: 'x', end: 'to', ...args });
      expect(edge(r.doc, 'x')?.toAt, JSON.stringify(args)).toBeUndefined();
    }
  });

  it('leaves a locked edge', () => {
    const locked = doc({
      ...FLOW,
      edges: [{ id: 'x', from: 'a', to: 'b', locked: true }],
    });
    expect(
      pure(locked, reconnect, { id: 'x', end: 'to', target: 'f' }).ops
    ).toEqual([]);
  });
});

describe('setHidden', () => {
  it('flips each element, and sets or clears when told', () => {
    const r = pure(FLOW, setHidden, {}, { selection: ['a', 'g1'] });
    expect(node(r.doc, 'a')?.hidden).toBe(true);
    expect(r.doc.groups?.[0]?.hidden).toBe(true);
    const shown = pure(r.doc, setHidden, { ids: ['a'], hidden: false });
    expect(node(shown.doc, 'a')).toEqual(node(FLOW, 'a'));
    expect(pure(FLOW, setHidden, { ids: ['a'], hidden: false }).ops).toEqual(
      []
    );
    undoable(FLOW, setHidden, {}, ['bc']);
  });
});

describe('styleSelection', () => {
  it('styles each kind with the fields it has', () => {
    const r = pure(
      FLOW,
      styleSelection,
      { style: { color: 'teal', fill: 'amber', routing: 'curved' } },
      { selection: ['a', 'ab'] }
    );
    expect(node(r.doc, 'a')?.style).toEqual({ color: 'teal', fill: 'amber' });
    expect(edge(r.doc, 'ab')).toMatchObject({
      style: { color: 'teal' },
      routing: 'curved',
    });
    undoable(FLOW, styleSelection, { style: { fontSize: 18 } }, ['a', 'bc']);
  });

  it('sets where node labels sit and a node’s link, and clears them', () => {
    const r = pure(
      FLOW,
      styleSelection,
      { style: { align: 'left', valign: 'top', link: 'https://example.com' } },
      { selection: ['a', 'ab'] }
    );
    expect(node(r.doc, 'a')).toMatchObject({
      style: { align: 'left', valign: 'top' },
      link: 'https://example.com',
    });
    expect(edge(r.doc, 'ab')).toEqual(edge(FLOW, 'ab'));
    expect(elementStyle(r.doc, 'a')).not.toHaveProperty('align');
    expect(elementStyle(r.doc, 'a')).not.toHaveProperty('link');
    const back = pure(r.doc, styleSelection, {
      ids: ['a'],
      style: { align: null, valign: null, link: null },
    });
    expect(node(back.doc, 'a')).toEqual(node(FLOW, 'a'));
    undoable(FLOW, styleSelection, { style: { align: 'right' } }, ['a']);
  });

  it('clears with null, never writing a default', () => {
    const styled = pure(FLOW, styleSelection, {
      ids: ['a'],
      style: { color: 'rose', textColor: '#222222' },
    }).doc;
    const r = pure(styled, styleSelection, {
      ids: ['a'],
      style: { color: null, textColor: null },
    });
    expect(node(r.doc, 'a')).toEqual(node(FLOW, 'a'));
  });

  it('styles a frame alone, and leaves locked elements', () => {
    const r = pure(FLOW, styleSelection, {
      ids: ['g1', 'e'],
      style: { color: 'violet' },
    });
    expect(r.doc.groups?.map(g => g.style)).toEqual([
      { color: 'violet' },
      undefined,
    ]);
    expect(node(r.doc, 'c')?.style).toBeUndefined();
    expect(node(r.doc, 'e')?.style).toBeUndefined();
  });

  it('changes shape, clearing an explicit height, but never to or from a lifeline', () => {
    const r = pure(FLOW, styleSelection, {
      ids: ['a'],
      style: { shape: 'circle' },
    });
    expect(node(r.doc, 'a')).toEqual({
      id: 'a',
      label: 'A',
      x: 0,
      y: 0,
      w: 100,
      shape: 'circle',
    });
    expect(
      pure(SEQ, styleSelection, { ids: ['p0'], style: { shape: 'rect' } }).ops
    ).toEqual([]);
    expect(
      pure(FLOW, styleSelection, { ids: ['a'], style: { shape: 'lifeline' } })
        .ops
    ).toEqual([]);
  });

  it('keeps the shape of a bar, a fragment and a note of a sequence diagram', () => {
    const parts = doc({
      ...SEQ,
      nodes: [
        ...SEQ.nodes,
        {
          id: 'loop',
          shape: 'fragment',
          label: 'loop',
          messageRange: { from: 0, to: 1 },
        },
        { id: 'aside', shape: 'note', messageRange: { from: 1, to: 1 } },
        {
          id: 'pinned',
          shape: 'note',
          lifeline: 'p0',
          messageRange: { from: 0, to: 0 },
        },
      ],
    });
    for (const id of ['bar', 'loop', 'aside', 'pinned'])
      expect(
        pure(parts, styleSelection, { ids: [id], style: { shape: 'diamond' } })
          .ops
      ).toEqual([]);
  });

  it('sets a message type and lets its markers follow it', () => {
    const custom = doc({
      ...SEQ,
      edges: [{ ...SEQ.edges[0], toHead: 'cross', dash: true }],
    });
    const r = pure(custom, styleSelection, {
      ids: ['m1'],
      style: { messageType: 'async' },
    });
    expect(edge(r.doc, 'm1')).toEqual({
      id: 'm1',
      from: 'p0',
      to: 'p1',
      variant: 'message',
      y: 100,
      messageType: 'async',
    });
    undoable(custom, styleSelection, { style: { messageType: 'return' } }, [
      'm1',
    ]);
  });
});

describe('moveBy', () => {
  it('moves nodes and keeps the bend points of edges with one moved end', () => {
    const r = pure(FLOW, moveBy, { by: { x: 10, y: 5 } }, { selection: ['a'] });
    expect(r.ops).toEqual([{ op: 'move', ids: ['a'], by: { x: 10, y: 5 } }]);
    expect(node(r.doc, 'a')).toMatchObject({ x: 10, y: 5 });
    expect(edge(r.doc, 'ab')?.waypoints).toEqual([{ x: 150, y: 25 }]);
    undoable(FLOW, moveBy, { by: { x: 3, y: 4 } }, ['a', 'b']);
  });

  it('drops the bends a moved end would turn back at, in the same step', () => {
    // a moves right past ab's bend at x 150: the line would run back to it.
    const r = pure(FLOW, moveBy, { ids: ['a'], by: { x: 160, y: 60 } });
    expect(r.ops).toContainEqual({
      op: 'update',
      id: 'ab',
      unset: ['waypoints'],
    });
    // ae runs to a locked node, but the edge itself is not locked; its bend
    // at (50, 200) is still ahead of a on the way down.
    expect(edge(r.doc, 'ae')?.waypoints).toEqual([{ x: 50, y: 200 }]);
    // A locked line keeps its bends whatever moves.
    const locked = doc({
      ...FLOW,
      edges: FLOW.edges.map(e => (e.id === 'ab' ? { ...e, locked: true } : e)),
    });
    expect(
      edge(
        pure(locked, moveBy, { ids: ['a'], by: { x: 160, y: 60 } }).doc,
        'ab'
      )?.waypoints
    ).toEqual([{ x: 150, y: 25 }]);
    undoable(FLOW, moveBy, { by: { x: 160, y: 60 } }, ['a']);
  });

  it('keeps the old rule in a mind map: a moved end drops the bends', () => {
    const map = doc({ ...FLOW, kind: 'mindmap' });
    const r = pure(map, moveBy, { ids: ['a'], by: { x: 1, y: 1 } });
    expect(edge(r.doc, 'ab')?.waypoints).toBeUndefined();
  });

  it('moves bend points when both ends move', () => {
    const both = pure(FLOW, moveBy, { ids: ['g1'], by: { x: 10, y: 10 } });
    expect(edge(both.doc, 'cd')?.waypoints).toEqual([{ x: 460, y: 185 }]);
    expect(node(both.doc, 'd')).toMatchObject({ x: 410, y: 210 });
  });

  it('moves a frame and one of its own members together only once', () => {
    // A frame and a member are selected one by one now, so both can be in
    // the selection; the member moves with its frame, not twice.
    const r = pure(FLOW, moveBy, { ids: ['g1', 'c', 'd'], by: { x: 7, y: 3 } });
    expect(node(r.doc, 'c')).toMatchObject({ x: 407, y: 103 });
    expect(node(r.doc, 'd')).toMatchObject({ x: 407, y: 203 });
    expect(edge(r.doc, 'cd')?.waypoints).toEqual([{ x: 457, y: 178 }]);
  });

  it('leaves locked nodes, groups holding them, and unplaced nodes', () => {
    const r = pure(FLOW, moveBy, {
      ids: ['e', 'f', 'b'],
      by: { x: 5, y: 0 },
    });
    expect(r.ops[0]).toEqual({ op: 'move', ids: ['b'], by: { x: 5, y: 0 } });
    const holds = doc({
      ...FLOW,
      nodes: FLOW.nodes.map(n => (n.id === 'd' ? { ...n, locked: true } : n)),
    });
    expect(
      pure(holds, moveBy, { ids: ['g1'], by: { x: 1, y: 1 } }).ops
    ).toEqual([]);
    expect(
      pure(
        holds,
        moveBy,
        { ids: ['g1'], by: { x: 1, y: 1 } },
        {
          ignorePolicy: true,
        }
      ).ops
    ).toHaveLength(1);
  });

  it('carries pinned activation bars with their lifeline', () => {
    const r = pure(SEQ, moveBy, { ids: ['p1'], by: { x: 50, y: 0 } });
    expect(node(r.doc, 'bar')).toMatchObject({ x: 245 });
  });
});

describe('resize', () => {
  it('sets the box and keeps the bend points the new box leaves clear', () => {
    const r = pure(FLOW, resize, {
      id: 'a',
      box: { x: -10, y: 0, w: 140, h: 60 },
    });
    expect(node(r.doc, 'a')).toEqual({
      id: 'a',
      label: 'A',
      x: -10,
      y: 0,
      w: 140,
      h: 60,
    });
    expect(edge(r.doc, 'ab')?.waypoints).toEqual([{ x: 150, y: 25 }]);
    expect(edge(r.doc, 'ae')?.waypoints).toEqual([{ x: 50, y: 200 }]);
    // Grown over its bend, the line drops it.
    const over = pure(FLOW, resize, {
      id: 'a',
      box: { x: 0, y: 0, w: 160, h: 50 },
    });
    expect(edge(over.doc, 'ab')?.waypoints).toBeUndefined();
    undoable(FLOW, resize, { id: 'g1', box: { x: 0, y: 0, w: 9, h: 9 } });
    expect(
      pure(FLOW, resize, { id: 'e', box: { x: 0, y: 0, w: 1, h: 1 } }).ops
    ).toEqual([]);
  });

  it('writes no box where the layout sets every place', () => {
    const box = { x: 600, y: 0, w: 120, h: 40 };
    const map = doc({
      layout: 'radial',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 't', label: 'Topic' },
      ],
      edges: [{ id: 'rt', from: 'root', to: 't' }],
    });
    expect(pure(map, resize, { id: 't', box }).ops).toEqual([]);
    expect(pure(map, resize, { id: 't', stem: 40 }).ops).toEqual([]);
    expect(pure(FLOW, resize, { id: 'a', stem: 40 }).ops).toEqual([]);
  });

  it("gives a lifeline's header a size and its tail a length, never a place", () => {
    const box = { x: 600, y: 0, w: 120.4, h: 40 };
    const unplaced = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(({ x: _x, y: _y, ...n }) => n),
    });
    for (const d of [SEQ, unplaced])
      expect(pure(d, resize, { id: 'p1', box }).ops).toEqual([
        { op: 'update', id: 'p1', set: { w: 120, h: 40 } },
      ]);
    expect(pure(unplaced, resize, { id: 'p1', stem: 80.6 }).ops).toEqual([
      { op: 'update', id: 'p1', set: { stem: 81 } },
    ]);
    expect(pure(unplaced, resize, { id: 'p1', stem: -5 }).ops).toEqual([
      { op: 'update', id: 'p1', set: { stem: 0 } },
    ]);
    const long = doc({
      ...unplaced,
      nodes: unplaced.nodes.map(n => (n.id === 'p1' ? { ...n, stem: 90 } : n)),
    });
    const back = pure(long, resize, { id: 'p1', stem: null });
    expect(back.ops).toEqual([{ op: 'update', id: 'p1', unset: ['stem'] }]);
    expect(node(back.doc, 'p1')?.stem).toBeUndefined();
    undoable(long, resize, { id: 'p1', stem: 120 });
    // Not the bar on it, and not a locked lifeline.
    expect(pure(unplaced, resize, { id: 'bar', stem: 10 }).ops).toEqual([]);
    const locked = doc({
      ...unplaced,
      nodes: unplaced.nodes.map(n =>
        n.id === 'p1' ? { ...n, locked: true } : n
      ),
    });
    expect(pure(locked, resize, { id: 'p1', stem: 10 }).ops).toEqual([]);
  });
});

describe('waypoints', () => {
  it('sets the whole list, and clears it when empty', () => {
    const r = pure(FLOW, setWaypoints, {
      id: 'bc',
      waypoints: [{ x: 1, y: 2 }],
    });
    expect(r.ops).toEqual([
      { op: 'update', id: 'bc', set: { waypoints: [{ x: 1, y: 2 }] } },
    ]);
    expect(
      edge(pure(FLOW, setWaypoints, { id: 'ab', waypoints: [] }).doc, 'ab')
        ?.waypoints
    ).toBeUndefined();
    undoable(FLOW, setWaypoints, { id: 'ab', waypoints: null });
  });

  it('moves, adds and removes one point', () => {
    const moved = pure(FLOW, moveWaypoint, {
      id: 'ab',
      index: 0,
      at: { x: 9, y: 9 },
    });
    expect(edge(moved.doc, 'ab')?.waypoints).toEqual([{ x: 9, y: 9 }]);
    const added = pure(FLOW, addWaypoint, {
      id: 'ab',
      index: 1,
      at: { x: 180, y: 25 },
    });
    expect(edge(added.doc, 'ab')?.waypoints).toHaveLength(2);
    const removed = pure(FLOW, removeWaypoint, { id: 'ab', index: 0 });
    expect(edge(removed.doc, 'ab')?.waypoints).toBeUndefined();
    expect(pure(FLOW, removeWaypoint, { id: 'ab', index: 4 }).ops).toEqual([]);
    undoable(FLOW, addWaypoint, { id: 'bc', index: 0, at: { x: 1, y: 1 } });
  });

  it('sets a label place and gives it back', () => {
    const set = pure(FLOW, setLabelAt, { id: 'bc', at: 0.25, offset: -8 });
    expect(set.ops).toEqual([
      { op: 'update', id: 'bc', set: { labelAt: 0.25, labelOffset: -8 } },
    ]);
    expect(edge(set.doc, 'bc')).toMatchObject({
      labelAt: 0.25,
      labelOffset: -8,
    });
    // On the line: no offset written, and an old one taken off.
    const on = pure(set.doc, setLabelAt, { id: 'bc', at: 0.5 });
    expect(on.ops).toEqual([
      { op: 'update', id: 'bc', set: { labelAt: 0.5 }, unset: ['labelOffset'] },
    ]);
    // Past an end, held to it.
    expect(
      edge(pure(FLOW, setLabelAt, { id: 'bc', at: 1.4 }).doc, 'bc')?.labelAt
    ).toBe(1);
    // The same place again, or nothing to give back: nothing.
    expect(
      pure(set.doc, setLabelAt, { id: 'bc', at: 0.25, offset: -8 }).ops
    ).toEqual([]);
    expect(pure(FLOW, setLabelAt, { id: 'bc', at: null }).ops).toEqual([]);
    const back = pure(set.doc, setLabelAt, { id: 'bc', at: null });
    expect(back.ops).toEqual([
      { op: 'update', id: 'bc', unset: ['labelAt', 'labelOffset'] },
    ]);
    expect(edge(back.doc, 'bc')?.labelAt).toBeUndefined();
    // Not on a locked line, a node, a message or a number that is not one.
    const locked = doc({
      ...FLOW,
      edges: FLOW.edges.map(e => (e.id === 'bc' ? { ...e, locked: true } : e)),
    });
    expect(pure(locked, setLabelAt, { id: 'bc', at: 0.3 }).ops).toEqual([]);
    expect(pure(FLOW, setLabelAt, { id: 'a', at: 0.3 }).ops).toEqual([]);
    expect(pure(FLOW, setLabelAt, { id: 'bc', at: Number.NaN }).ops).toEqual(
      []
    );
    expect(pure(SEQ, setLabelAt, { id: 'm1', at: 0.3 }).ops).toEqual([]);
    undoable(FLOW, setLabelAt, { id: 'bc', at: 0.6, offset: 4 });
  });

  it('gives the selected edges back to the router', () => {
    const r = pure(FLOW, clearWaypoints, {}, { selection: ['ab', 'bc', 'a'] });
    expect(r.ops).toEqual([{ op: 'update', id: 'ab', unset: ['waypoints'] }]);
    expect(pure(FLOW, clearWaypoints, { ids: ['cd'] }).ops).toHaveLength(1);
    const locked = doc({
      ...FLOW,
      edges: FLOW.edges.map(e => (e.id === 'ab' ? { ...e, locked: true } : e)),
    });
    expect(pure(locked, clearWaypoints, { ids: ['ab'] }).ops).toEqual([]);
    undoable(FLOW, clearWaypoints, { ids: ['ab', 'cd'] });
  });
});

describe('align', () => {
  it('lines up sides and centres, rounding centres', () => {
    const left = pure(FLOW, align, { ids: ['a', 'c'], edge: 'left' });
    expect(node(left.doc, 'c')).toMatchObject({ x: 0, y: 100 });
    const center = pure(FLOW, align, {
      ids: ['a', 'b'],
      edge: 'middle',
      boxes: { b: { x: 200, y: 0, w: 100, h: 51 } },
    });
    expect(node(center.doc, 'b')?.y).toBe(0);
    const right = pure(FLOW, align, { ids: ['a', 'b'], edge: 'right' });
    expect(node(right.doc, 'a')?.x).toBe(200);
    undoable(FLOW, align, { edge: 'top' }, ['a', 'c']);
  });

  it('skips locked nodes and boxes it does not know', () => {
    expect(pure(FLOW, align, { ids: ['a', 'e'], edge: 'left' }).ops).toEqual(
      []
    );
    expect(pure(FLOW, align, { ids: ['a', 'f'], edge: 'left' }).ops).toEqual(
      []
    );
    const measured = pure(FLOW, align, {
      ids: ['a', 'f'],
      edge: 'top',
      boxes: { f: { x: 500, y: 500, w: 80, h: 40 } },
    });
    expect(node(measured.doc, 'f')).toMatchObject({ x: 500, y: 0 });
  });
});

describe('distribute', () => {
  it('spaces centres evenly between the outermost two', () => {
    const spread = doc({
      nodes: [
        { id: 'p', x: 0, y: 0, w: 10, h: 10 },
        { id: 'q', x: 15, y: 0, w: 10, h: 10 },
        { id: 'r', x: 100, y: 0, w: 10, h: 10 },
      ],
      edges: [],
    });
    const r = pure(spread, distribute, { ids: ['r', 'q', 'p'], axis: 'h' });
    expect(r.doc.nodes.map(n => n.x)).toEqual([0, 50, 100]);
    expect(
      pure(spread, distribute, { ids: ['p', 'q'], axis: 'h' }).ops
    ).toEqual([]);
    undoable(spread, distribute, { axis: 'h' }, ['p', 'q', 'r']);
  });
});

describe('group', () => {
  it('groups loose nodes and selects the new group', () => {
    const r = pure(
      FLOW,
      group,
      { group: { label: 'New' } },
      {
        selection: ['a', 'b', 'ab'],
      }
    );
    expect(r.ops).toEqual([
      {
        op: 'group',
        ids: ['a', 'b'],
        group: { frame: false, label: 'New', id: 'g3' },
      },
    ]);
    expect(r.select).toEqual(['g3']);
    undoable(FLOW, group, {}, ['a', 'b']);
  });

  // Groups that are not drawn select as units, so a member comes in as
  // its outermost one; frames are containers, so a member of one comes in
  // as itself.
  const UNDRAWN = doc({
    ...FLOW,
    groups: FLOW.groups?.map(g => ({ ...g, frame: false })),
  });

  it('brings a member in as its outermost undrawn group, which nests', () => {
    const r = pure(UNDRAWN, group, {}, { selection: ['a', 'd'] });
    expect(r.ops[0]).toMatchObject({ ids: ['a', 'g1'] });
    expect(r.doc.groups?.find(g => g.id === 'g1')?.group).toBe('g3');
  });

  it('groups inside an entered group, and stays inside it', () => {
    const r = pure(
      UNDRAWN,
      group,
      {},
      {
        selection: ['c', 'd'],
        entered: 'g1',
      }
    );
    expect(r.ops[0]).toMatchObject({ ids: ['c', 'g2'] });
    expect(r.doc.groups?.find(g => g.id === 'g3')?.group).toBe('g1');
  });

  it('groups members of a frame inside that frame', () => {
    const r = pure(FLOW, group, {}, { selection: ['c', 'g2'] });
    expect(r.ops[0]).toMatchObject({ ids: ['c', 'g2'] });
    expect(r.doc.groups?.find(g => g.id === 'g3')?.group).toBe('g1');
  });

  it('needs two units, or one group to wrap', () => {
    expect(pure(FLOW, group, { ids: ['a'] }).ops).toEqual([]);
    expect(pure(UNDRAWN, group, { ids: ['c'] }).ops).toHaveLength(1);
    // A member of a frame is a unit of its own.
    expect(pure(FLOW, group, { ids: ['c'] }).ops).toEqual([]);
  });
});

describe('ungroup', () => {
  it('dissolves the selected group and selects what it held', () => {
    const r = pure(FLOW, ungroup, {}, { selection: ['g1'] });
    expect(r.ops).toEqual([{ op: 'ungroup', id: 'g1' }]);
    expect(r.select).toEqual(['g2', 'c']);
    expect(r.doc.groups).toEqual([{ id: 'g2' }]);
    undoable(FLOW, ungroup, {}, ['g1']);
  });

  it('dissolves the group around a picked member', () => {
    expect(pure(FLOW, ungroup, { ids: ['d'] }).ops).toEqual([
      { op: 'ungroup', id: 'g2' },
    ]);
  });

  it('leaves a locked group', () => {
    const locked = doc({
      ...FLOW,
      groups: [
        { id: 'g1', locked: true },
        { id: 'g2', group: 'g1' },
      ],
    });
    expect(pure(locked, ungroup, { ids: ['g1'] }).ops).toEqual([]);
  });
});

describe('relabelGroup', () => {
  it('sets the title, trimmed, and clears it when empty', () => {
    const r = pure(FLOW, relabelGroup, { id: 'g2', label: '  Inner ' });
    expect(r.doc.groups?.[1]).toEqual({
      id: 'g2',
      group: 'g1',
      label: 'Inner',
    });
    expect(
      pure(FLOW, relabelGroup, { id: 'g1', label: ' ' }).doc.groups?.[0]
    ).toEqual({ id: 'g1' });
    expect(pure(FLOW, relabelGroup, { id: 'a', label: 'x' }).ops).toEqual([]);
    undoable(FLOW, relabelGroup, { id: 'g1', label: 'Renamed' });
  });
});

describe('paint order', () => {
  it('brings to front and sends to back, keeping relative order', () => {
    const front = pure(FLOW, bringToFront, { ids: ['b', 'a'] });
    expect(front.doc.nodes.map(n => n.id)).toEqual([
      'c',
      'd',
      'e',
      'f',
      'a',
      'b',
    ]);
    const back = pure(FLOW, sendToBack, { ids: ['f', 'bc'] });
    expect(back.doc.nodes[0]?.id).toBe('f');
    expect(back.doc.edges[0]?.id).toBe('bc');
    expect(pure(FLOW, bringToFront, { ids: ['f'] }).ops).toEqual([]);
    undoable(FLOW, bringToFront, {}, ['a', 'g1']);
  });

  it('leaves messages in their time order', () => {
    expect(pure(SEQ, bringToFront, { ids: ['m1'] }).ops).toEqual([]);
  });

  it('reorders one element by one place, and into the place of another', () => {
    expect(
      pure(FLOW, reorderByOne, { id: 'a', dir: 'up' }).doc.nodes[1]?.id
    ).toBe('a');
    expect(pure(FLOW, reorderByOne, { id: 'a', dir: 'down' }).ops).toEqual([]);
    expect(
      pure(FLOW, reorderElement, { id: 'ae', over: 'ab' }).doc.edges[0]?.id
    ).toBe('ae');
    expect(pure(FLOW, reorderElement, { id: 'ae', over: 'a' }).ops).toEqual([]);
    undoable(SEQ, reorderByOne, { id: 'm2', dir: 'down' });
  });

  it('moves a group’s nodes as one block', () => {
    const r = pure(FLOW, moveGroup, { id: 'g1', over: 'a' });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['c', 'a', 'b', 'd', 'e', 'f']);
    undoable(FLOW, moveGroup, { id: 'g2', over: 'g1' });
  });
});

describe('paste and duplicate', () => {
  it('collects what a copy takes', () => {
    const got = collectElements(FLOW, ['g2', 'b', 'bc']);
    expect(got.nodes.map(n => n.id)).toEqual(['b', 'd']);
    expect(got.edges.map(e => e.id)).toEqual(['bc']);
    expect(got.groups.map(g => g.id)).toEqual(['g2']);
    expect(collectElements(SEQ, ['p1']).nodes.map(n => n.id)).toEqual([
      'p1',
      'bar',
    ]);
  });

  it('inserts copies with new ids, offset, and selects them', () => {
    const elements = collectElements(FLOW, ['g1', 'b']);
    const r = pure(FLOW, paste, { elements });
    expect(r.select).toEqual(['g3', 'n1']);
    expect(r.doc.groups?.slice(2)).toEqual([
      { id: 'g3', label: 'G1' },
      { id: 'g4', group: 'g3' },
    ]);
    expect(r.doc.nodes.slice(6)).toEqual([
      { id: 'n1', label: 'B', x: 228, y: 28, w: 100, h: 50 },
      { id: 'n2', label: 'C', x: 428, y: 128, w: 100, h: 50, group: 'g3' },
      { id: 'n3', x: 428, y: 228, w: 100, h: 50, group: 'g4' },
    ]);
    expect(r.doc.edges.slice(4)).toEqual([
      { id: 'e1', from: 'n1', to: 'n2', label: 'go' },
      { id: 'e2', from: 'n2', to: 'n3', waypoints: [{ x: 478, y: 203 }] },
    ]);
    undoable(FLOW, paste, { elements, offset: { x: 0, y: 500 } });
  });

  it('counts pasted message indices past the messages already there', () => {
    const read = fromMermaid(
      'sequenceDiagram\n  A->>B: one\n  activate B\n  B->>A: two\n  deactivate B\n  Note over A: n\n  A->>B: three'
    );
    if (read.status !== 'ok') throw new Error('not read');
    const pasted = read.doc;
    const ranges = (d: DiagramDoc) =>
      d.nodes.flatMap(n => (n.messageRange ? [n.messageRange] : []));
    const into: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'x', x: 0, y: 0 }],
      edges: [{ id: 'm', from: 'x', to: 'x', variant: 'message' }],
    };
    const r = pure(into, paste, {
      elements: { nodes: pasted.nodes, edges: pasted.edges, groups: [] },
      offset: { x: 0, y: 0 },
      keepIds: true,
    });
    expect(ranges(r.doc)).toEqual(
      ranges(pasted).map(m => ({ from: m.from + 1, to: m.to + 1 }))
    );
  });

  it('keeps the messages of a part copied without them', () => {
    const read = fromMermaid(
      [
        'sequenceDiagram',
        '  A->>B: one',
        '  loop again',
        '    A->>+B: two',
        '    Note over A,B: both',
        '    B->>-A: three',
        '  end',
        '  A->>B: four',
      ].join('\n')
    );
    if (read.status !== 'ok') throw new Error('not read');
    const seq = read.doc;
    const parts = seq.nodes.filter(n => n.messageRange).map(n => n.id);
    expect(parts).toHaveLength(3);
    for (const id of parts) {
      const r = pure(seq, duplicate, { ids: [id] });
      const copy = r.doc.nodes.find(n => n.id === r.select?.[0]);
      expect(copy?.messageRange).toEqual(node(seq, id)?.messageRange);
      if (node(seq, id)?.lifeline)
        expect(copy?.lifeline).toBe(node(seq, id)?.lifeline);
    }
    // A lifeline copied without its messages keeps where it starts.
    const made: DiagramDoc = {
      ...seq,
      nodes: seq.nodes.map(n => (n.id === 'B' ? { ...n, createAt: 1 } : n)),
    };
    const lone = pure(made, duplicate, { ids: ['B'] });
    expect(lone.doc.nodes.find(n => n.id === lone.select?.[0])).toMatchObject({
      createAt: 1,
    });
  });

  it('keeps references the document still has, and drops the rest', () => {
    const r = pure(FLOW, paste, {
      elements: {
        nodes: [node(FLOW, 'c') as never],
        edges: [edge(FLOW, 'ab') as never, edge(FLOW, 'ae') as never],
        groups: [],
      },
    });
    expect(r.doc.nodes.at(-1)).toMatchObject({ id: 'n1', group: 'g1' });
    expect(r.doc.edges.slice(4).map(e => [e.from, e.to])).toEqual([
      ['a', 'b'],
      ['a', 'e'],
    ]);
    const into = pure(doc({}), paste, {
      elements: {
        nodes: [node(FLOW, 'c') as never],
        edges: [edge(FLOW, 'ab') as never],
        groups: [],
      },
    });
    expect(into.doc.nodes).toEqual([
      { id: 'n1', label: 'C', x: 428, y: 128, w: 100, h: 50 },
    ]);
    expect(into.doc.edges).toEqual([]);
  });

  it('pins pasted bars to the pasted lifeline', () => {
    const elements = {
      ...collectElements(SEQ, ['p1']),
      nodes: [...collectElements(SEQ, ['p1']).nodes].reverse(),
    };
    const r = pure(SEQ, paste, { elements });
    const pasted = (id: string) => r.doc.nodes.find(n => n.id === id);
    expect(pasted('n1')).toEqual({
      id: 'n1',
      x: 223,
      y: 128,
      w: 10,
      h: 60,
      lifeline: 'n2',
    });
    expect(pasted('n2')).toEqual({
      id: 'n2',
      shape: 'lifeline',
      label: 'P1',
      x: 228,
      y: 28,
    });
    // The copied lifeline is the next one after its source.
    const order = r.doc.nodes.map(n => n.id);
    expect(order.indexOf('n2')).toBe(order.indexOf('p1') + 1);
  });

  it('pins a pasted note to both pasted lifelines, or to the ones it had', () => {
    const d = doc({
      kind: 'sequence',
      nodes: [
        { id: 'a', shape: 'lifeline', label: 'A', x: 0, y: 0 },
        { id: 'b', shape: 'lifeline', label: 'B', x: 200, y: 0 },
        { id: 'n', shape: 'note', lifeline: 'a', lifelineTo: 'b', x: 0, y: 90 },
      ],
    });
    const both = pure(d, paste, { elements: collectElements(d, ['a', 'b']) });
    expect(both.doc.nodes.at(-1)).toMatchObject({
      lifeline: 'n1',
      lifelineTo: 'n2',
    });
    const alone = pure(d, paste, { elements: collectElements(d, ['n']) });
    expect(alone.doc.nodes.at(-1)).toMatchObject({
      lifeline: 'a',
      lifelineTo: 'b',
    });
  });

  it('keeps ids that are free when asked, and renames the rest', () => {
    const elements = collectElements(FLOW, ['a', 'b']);
    const into = pure(doc({}), paste, { elements, keepIds: true });
    expect(into.doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
    expect(into.doc.edges).toEqual([
      { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 178, y: 53 }] },
    ]);
    const clash = doc({
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'n1', x: 0, y: 0 },
      ],
    });
    const r = pure(clash, paste, { elements, keepIds: true });
    expect(r.doc.nodes.map(n => n.id)).toEqual(['a', 'n1', 'n2', 'b']);
    expect(r.doc.edges).toEqual([
      { id: 'ab', from: 'n2', to: 'b', waypoints: [{ x: 178, y: 53 }] },
    ]);
    expect(r.select).toEqual(['n2', 'b']);
    undoable(clash, paste, { elements, keepIds: true });
  });

  it('duplicates the selection', () => {
    const after = undoable(FLOW, duplicate, {}, ['a', 'b']);
    expect(after.selection).toEqual(['n1', 'n2']);
    expect(after.doc.edges.at(-1)).toEqual({
      id: 'e1',
      from: 'n1',
      to: 'n2',
      waypoints: [{ x: 178, y: 53 }],
    });
    expect(pure(FLOW, duplicate, {}).ops).toEqual([]);
  });

  it('keeps the places along sides and the label place in a copy', () => {
    const placed = doc({
      ...FLOW,
      edges: [
        {
          id: 'ab',
          from: 'a',
          to: 'b',
          fromPort: 'right',
          fromAt: 0.3,
          toPort: 'left',
          toAt: 0.9,
          labelAt: 0.25,
          labelOffset: -8,
        },
      ],
    });
    const after = pure(placed, duplicate, {}, { selection: ['a', 'b'] });
    expect(after.doc.edges.at(-1)).toMatchObject({
      from: 'n1',
      to: 'n2',
      fromPort: 'right',
      fromAt: 0.3,
      toPort: 'left',
      toAt: 0.9,
      labelAt: 0.25,
      labelOffset: -8,
    });
    const pasted = pure(placed, paste, {
      elements: collectElements(placed, ['a', 'b']),
    });
    expect(pasted.doc.edges.at(-1)).toMatchObject({ fromAt: 0.3, toAt: 0.9 });
  });
});

describe('insertTemplate', () => {
  const template = doc({
    kind: 'flowchart',
    layout: 'radial',
    nodes: [
      { id: 'start', label: 'Start', x: 10, y: 10, h: 40 },
      { id: 'end', label: 'End', x: 10, y: 110 },
    ],
    edges: [{ id: 'go', from: 'start', to: 'end' }],
  });

  it('puts it below the placed nodes, with new ids', () => {
    const r = pure(FLOW, insertTemplate, { template });
    expect(r.doc.nodes.slice(6)).toEqual([
      { id: 'n1', label: 'Start', x: 0, y: 440, h: 40 },
      { id: 'n2', label: 'End', x: 0, y: 540 },
    ]);
    expect(r.doc.layout).toBeUndefined();
    expect(r.select).toEqual(['n1', 'n2']);
    undoable(FLOW, insertTemplate, { template });
  });

  it('puts it at 40,40 in an empty document, or where asked', () => {
    expect(
      pure(doc({}), insertTemplate, { template }).doc.nodes[0]
    ).toMatchObject({ x: 40, y: 40 });
    expect(
      pure(FLOW, insertTemplate, { template, at: { x: -5, y: 0 } }).doc.nodes[6]
    ).toMatchObject({ x: -5, y: 0 });
  });
});

describe('rows', () => {
  const cls = doc({
    kind: 'class',
    nodes: [
      { id: 'k', label: 'Order', h: 100, compartments: [['id'], ['save()']] },
    ],
  });

  it('edits, adds and removes rows', () => {
    const set = pure(cls, setRow, {
      id: 'k',
      compartment: 0,
      row: 0,
      text: 'key',
    });
    expect(set.doc.nodes[0]?.compartments).toEqual([['key'], ['save()']]);
    const add = pure(cls, addRow, {
      id: 'k',
      compartment: 1,
      row: 0,
      rowHeight: 20,
    });
    expect(add.doc.nodes[0]).toMatchObject({
      h: 120,
      compartments: [['id'], ['save()', '']],
    });
    const gone = pure(cls, removeRow, { id: 'k', compartment: 0, row: 0 });
    expect(gone.doc.nodes[0]?.compartments).toEqual([['save()']]);
    const last = pure(gone.doc, removeRow, { id: 'k', compartment: 0, row: 0 });
    expect(last.doc.nodes[0]?.compartments).toEqual([[]]);
    undoable(cls, addRow, { id: 'k', compartment: 2, row: -1, text: 'new' });
    undoable(cls, removeRow, {
      id: 'k',
      compartment: 1,
      row: 0,
      rowHeight: 20,
    });
  });
});

describe('document fields', () => {
  it('sets and clears the background', () => {
    const r = pure(FLOW, setBackground, { color: '#101010' });
    expect(r.doc.background).toBe('#101010');
    expect(pure(r.doc, setBackground, { color: null }).doc).toEqual(FLOW);
    undoable(FLOW, setBackground, { color: 'slate' });
  });

  it('sets direction and layout, clearing them at their defaults', () => {
    const lr = pure(FLOW, setDirection, { direction: 'LR' });
    expect(lr.doc.direction).toBe('LR');
    expect(pure(lr.doc, setDirection, { direction: 'TB' }).doc).toEqual(FLOW);
    expect(pure(FLOW, setDirection, { direction: 'TB' }).ops).toEqual([]);
    const mind = doc({ kind: 'mindmap' });
    expect(pure(mind, setLayout, { layout: 'radial' }).ops).toEqual([]);
    expect(pure(mind, setLayout, { layout: 'layered' }).doc.layout).toBe(
      'layered'
    );
    undoable(FLOW, setLayout, { layout: 'radial' });
  });

  it('sets the direction of the selected region, and of the canvas otherwise', () => {
    const map = asRegion(
      doc({
        kind: 'mindmap',
        nodes: [
          { id: 'r', label: 'Root' },
          { id: 'a', label: 'A' },
        ],
        edges: [{ id: 'ra', from: 'r', to: 'a' }],
      })
    );
    const region = map.groups?.[0]?.id as string;
    expect(directionsOf(map, region).offered).toEqual(['LR', 'RL']);
    expect(directionsOf(map, null).offered).toHaveLength(4);
    for (const selection of [[region], ['a']]) {
      const left = pure(map, setDirection, { direction: 'RL' }, { selection });
      expect(left.doc.groups?.[0]?.layout).toEqual({
        name: 'radial',
        direction: 'RL',
      });
      expect(left.doc.direction).toBeUndefined();
      expect(
        pure(map, setDirection, { direction: 'TB' }, { selection }).ops
      ).toEqual([]);
    }
    const canvas = pure(map, setDirection, { direction: 'BT' });
    expect(canvas.doc.direction).toBe('BT');
    expect(canvas.doc.groups?.[0]?.layout?.direction).toBeUndefined();
  });

  it('sets only a direction the layout draws', () => {
    const map = doc({
      kind: 'mindmap',
      nodes: [{ id: 'r', label: 'Root' }],
    });
    for (const d of [map, SEQ]) {
      expect(directionsOf(d, null)).toEqual({
        offered: ['LR', 'RL'],
        current: 'LR',
      });
      for (const direction of ['TB', 'BT'] as const)
        expect(pure(d, setDirection, { direction }).ops).toEqual([]);
      const left = pure(d, setDirection, { direction: 'RL' }).doc;
      expect(left.direction).toBe('RL');
      expect(directionsOf(left, null).current).toBe('RL');
    }
    const board = doc({
      groups: [{ id: 'col', label: 'To do', layout: { name: 'stack' } }],
      nodes: [{ id: 'card', label: 'Card', group: 'col' }],
    });
    expect(directionsOf(board, null).offered).toEqual(['LR', 'RL']);
    expect(directionsOf(FLOW, null)).toEqual({
      offered: ['TB', 'BT', 'LR', 'RL'],
      current: 'TB',
    });
    expect(
      directionsOf(
        doc({ ...board, nodes: [...board.nodes, { id: 'n' }] }),
        null
      ).offered
    ).toHaveLength(4);
  });

  it('keeps the grid under meta.editor, without writing the default', () => {
    const lines = pure(FLOW, setGrid, { grid: 'lines' });
    expect(lines.doc.meta).toEqual({ editor: { grid: 'lines' } });
    expect(editorGrid(lines.doc)).toEqual({ style: 'lines', size: GRID_SIZE });
    expect(pure(lines.doc, setGrid, { grid: 'none' }).doc).toEqual(FLOW);
    expect(pure(FLOW, setGrid, { grid: 'none' }).ops).toEqual([]);
    const shared = doc({ meta: { acme: 1, editor: { zoom: 2 } } });
    const dots = pure(shared, setGrid, { grid: 'dots' });
    expect(dots.doc.meta).toEqual({
      acme: 1,
      editor: { zoom: 2, grid: 'dots' },
    });
    expect(pure(dots.doc, setGrid, { grid: 'none' }).doc).toEqual(shared);
    // A grid written as none by an older editor is off already.
    const off = doc({ meta: { editor: { grid: 'none' } } });
    expect(editorGrid(off).style).toBe('none');
    expect(pure(off, setGrid, { grid: 'none' }).ops).toEqual([]);
    undoable(shared, setGrid, { grid: 'lines' });
  });

  it('switches the grid on and off', () => {
    const on = pure(FLOW, toggleGrid, {});
    expect(editorGrid(on.doc).style).toBe('dots');
    const lines = pure(FLOW, setGrid, { grid: 'lines' }).doc;
    expect(pure(lines, toggleGrid, {}).doc).toEqual(FLOW);
    undoable(FLOW, toggleGrid, {});
  });

  it('sets the grid size in whole units within its limits', () => {
    const twenty = pure(FLOW, setGridSize, { size: 20.4 });
    expect(twenty.doc.meta).toEqual({ editor: { gridSize: 20 } });
    expect(editorGrid(twenty.doc)).toEqual({ style: 'none', size: 20 });
    expect(pure(twenty.doc, setGridSize, { size: GRID_SIZE }).doc).toEqual(
      FLOW
    );
    expect(editorGrid(pure(FLOW, setGridSize, { size: 1 }).doc).size).toBe(
      GRID_SIZE_MIN
    );
    expect(editorGrid(pure(FLOW, setGridSize, { size: 1e6 }).doc).size).toBe(
      GRID_SIZE_MAX
    );
    expect(pure(FLOW, setGridSize, { size: Number.NaN }).ops).toEqual([]);
    // Whatever a host left in meta is read safely.
    for (const gridSize of [-3, 0, 2.5, '20', null, 1e9])
      expect(
        editorGrid(doc({ meta: { editor: { grid: 'odd', gridSize } } }))
      ).toEqual({ style: 'none', size: GRID_SIZE });
    undoable(FLOW, setGridSize, { size: 24 });
  });
});
