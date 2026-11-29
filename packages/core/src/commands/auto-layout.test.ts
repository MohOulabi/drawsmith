import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { createDiagramStore } from '../store/store';
import {
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
} from './auto-layout';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';

/* a, b and c in a frame with bounds of its own, d locked, e in a locked
   frame, h hidden; two edges bent by hand. */
const DOC: DiagramDoc = doc({
  direction: 'LR',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, group: 'g' },
    { id: 'b', label: 'B', x: 300, y: 0, group: 'g' },
    { id: 'c', label: 'C', x: 0, y: 200, group: 'g' },
    { id: 'd', label: 'D', x: 600, y: 0, locked: true },
    { id: 'e', label: 'E', x: 600, y: 300, group: 'fixed' },
    { id: 'h', label: 'H', x: 900, y: 900, hidden: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 150, y: 80 }] },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'bd', from: 'b', to: 'd' },
    { id: 'de', from: 'd', to: 'e', waypoints: [{ x: 640, y: 150 }] },
  ],
  groups: [
    { id: 'g', label: 'G', x: -20, y: -40, w: 500, h: 400 },
    { id: 'fixed', label: 'Fixed', locked: true },
  ],
});

const PLACES = {
  a: { x: 10.4, y: 20.6 },
  b: { x: 200, y: 20 },
  c: { x: 400, y: 20 },
  d: { x: 999, y: 999 },
  e: { x: 999, y: 999 },
};

describe('autoLayoutRequest', () => {
  it('lays the whole diagram out round what is pinned', () => {
    const r = autoLayoutRequest(contextFor(DOC), true, { direction: 'TB' });
    expect(r?.nodes).toEqual(['a', 'b', 'c']);
    expect(r?.pinned).toEqual(['d', 'e']);
    const out = r?.doc as DiagramDoc;
    expect(out.direction).toBe('TB');
    expect(out.nodes.find(n => n.id === 'a')?.x).toBeUndefined();
    expect(out.nodes.find(n => n.id === 'd')).toMatchObject({ x: 600, y: 0 });
    expect(out.nodes.find(n => n.id === 'h')).toMatchObject({ x: 900 });
    // The bends at what is laid out go; those between pinned nodes stay.
    expect(out.edges.find(e => e.id === 'ab')?.waypoints).toBeUndefined();
    expect(out.edges.find(e => e.id === 'de')?.waypoints).toHaveLength(1);
    expect(out.groups?.find(g => g.id === 'g')?.x).toBeUndefined();
    // The document itself is left as it was.
    expect(DOC.nodes[0]?.x).toBe(0);
  });

  it('lays out nothing where the layout places every node', () => {
    const map = doc({
      kind: 'mindmap',
      nodes: [{ id: 'r', label: 'Root' }, { id: 't' }],
      edges: [{ id: 'rt', from: 'r', to: 't' }],
    });
    const ctx = contextFor(map);
    expect(autoLayoutRequest(ctx, true, { direction: 'TB' })).toBeNull();
    expect(autoLayoutRequest(ctx, true, { direction: 'RL' })).toBeNull();
    expect(autoLayoutRequest(ctx, true)).toBeNull();
  });

  it('fits a frame again when it holds a locked node and one that moves', () => {
    const mixed: DiagramDoc = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, group: 'g', locked: true },
        { id: 'b', x: 200, y: 0, group: 'g' },
        { id: 'c', x: 0, y: 300, group: 'k', locked: true },
      ],
      edges: [],
      groups: [
        { id: 'g', x: -20, y: -40, w: 400, h: 200 },
        { id: 'k', x: -20, y: 260, w: 200, h: 120 },
      ],
    });
    const r = autoLayoutRequest(contextFor(mixed), true);
    // The keeper grows g round what it places, so its bounds go; k holds
    // only what stays, so it keeps them.
    expect(r?.doc.groups).toEqual([
      { id: 'g' },
      { id: 'k', x: -20, y: 260, w: 200, h: 120 },
    ]);
    const ops = autoLayout(contextFor(mixed), {
      places: { b: { x: 300, y: 0 } },
    }).ops;
    expect(ops).toContainEqual({
      op: 'update',
      id: 'g',
      unset: ['x', 'y', 'w', 'h'],
    });
    expect(ops.some(o => 'id' in o && o.id === 'k')).toBe(false);
  });

  it('lays a selection out on its own, with the frames that hold only it', () => {
    const ctx = contextFor(DOC, { selection: ['g', 'd'] });
    const r = autoLayoutRequest(ctx, false);
    expect(r?.nodes).toEqual(['a', 'b', 'c']);
    expect(r?.pinned).toEqual([]);
    expect(r?.doc).toEqual({
      version: 1,
      direction: 'LR',
      nodes: [
        { id: 'a', label: 'A', group: 'g' },
        { id: 'b', label: 'B', group: 'g' },
        { id: 'c', label: 'C', group: 'g' },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
      ],
      groups: [{ id: 'g', label: 'G' }],
    });
    // Two members of the frame: the frame does not come along.
    const two = autoLayoutRequest(
      contextFor(DOC, { selection: ['a', 'b'] }),
      false
    );
    expect(two?.doc.groups).toBeUndefined();
    expect(two?.doc.nodes.map(n => n.group)).toEqual([undefined, undefined]);
  });

  it('has nothing to lay out without two free nodes in a selection', () => {
    expect(
      autoLayoutRequest(contextFor(DOC, { selection: ['a', 'd'] }), false)
    ).toBeNull();
    expect(
      autoLayoutRequest(contextFor(DOC, { selection: ['d', 'e'] }), false)
    ).toBeNull();
    const pinned = doc({ nodes: [{ id: 'p', x: 0, y: 0, locked: true }] });
    expect(autoLayoutRequest(contextFor(pinned), true)).toBeNull();
  });
});

describe('autoLayout', () => {
  it('writes whole-unit places, frees bends and frames, as one step', () => {
    const r = pure(DOC, autoLayout, { places: PLACES });
    const at = (id: string) => r.doc.nodes.find(n => n.id === id);
    expect(at('a')).toMatchObject({ x: 10, y: 21 });
    expect(at('c')).toMatchObject({ x: 400, y: 20 });
    // Pinned nodes keep their places whatever layout said.
    expect(at('d')).toMatchObject({ x: 600, y: 0 });
    expect(at('e')).toMatchObject({ x: 600, y: 300 });
    expect(r.doc.edges.find(e => e.id === 'ab')?.waypoints).toBeUndefined();
    expect(r.doc.edges.find(e => e.id === 'de')?.waypoints).toHaveLength(1);
    expect(r.doc.groups?.[0]).toEqual({ id: 'g', label: 'G' });
    expect(r.doc.direction).toBe('LR');
    undoable(DOC, autoLayout, { places: PLACES });
  });

  it('sets the direction it was laid out in', () => {
    expect(
      pure(DOC, autoLayout, { places: PLACES, direction: 'BT' }).doc
    ).toMatchObject({ direction: 'BT' });
    expect(
      pure(DOC, autoLayout, { places: PLACES, direction: 'TB' }).doc.direction
    ).toBeUndefined();
  });

  it('does nothing without places', () => {
    expect(pure(DOC, autoLayout, {}).ops).toEqual([]);
    expect(pure(DOC, autoLayout, { direction: 'TB' }).ops).toEqual([]);
  });
});

describe('autoLayoutSelection', () => {
  it('moves only the selection, and leaves the direction', () => {
    const r = pure(
      DOC,
      autoLayoutSelection,
      { places: PLACES, direction: 'TB' },
      { selection: ['a', 'b'] }
    );
    const at = (id: string) => r.doc.nodes.find(n => n.id === id);
    expect(at('a')).toMatchObject({ x: 10, y: 21 });
    expect(at('b')).toMatchObject({ x: 200, y: 20 });
    expect(at('c')).toMatchObject({ x: 0, y: 200 });
    expect(r.doc.direction).toBe('LR');
    // The frame holds c as well, so it keeps its bounds.
    expect(r.doc.groups?.[0]).toMatchObject({ x: -20 });
    undoable(DOC, autoLayoutSelection, { places: PLACES }, ['a', 'b']);
  });

  it('takes the elements to lay out by id', () => {
    const r = pure(DOC, autoLayoutSelection, { places: PLACES, ids: ['g'] });
    expect(r.doc.nodes.find(n => n.id === 'c')).toMatchObject({ x: 400 });
    expect(r.doc.groups?.[0]).toEqual({ id: 'g', label: 'G' });
  });
});

describe('what Auto layout gives back', () => {
  /* Lines with places along their sides and a label placed by hand. */
  const PLACED: DiagramDoc = doc({
    ...DOC,
    edges: [
      {
        id: 'ab',
        from: 'a',
        to: 'b',
        fromPort: 'right',
        fromAt: 0.3,
        toPort: 'left',
        toAt: 0.7,
        labelAt: 0.4,
        labelOffset: 12,
        waypoints: [
          { x: 150, y: 80 },
          { x: 160, y: 80 },
        ],
      },
      { id: 'bc', from: 'b', to: 'c', toPort: 'top', toAt: 0.2 },
      {
        id: 'ca',
        from: 'c',
        to: 'a',
        locked: true,
        fromAt: 0.5,
        fromPort: 'top',
        waypoints: [{ x: 50, y: 100 }],
      },
      { id: 'de', from: 'd', to: 'e', waypoints: [{ x: 640, y: 150 }] },
    ],
  });

  it('gives back bends, places and label places, keeping sides', () => {
    const r = pure(PLACED, autoLayout, { places: PLACES });
    const ab = r.doc.edges.find(e => e.id === 'ab');
    expect(ab).toEqual({
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      toPort: 'left',
    });
    expect(r.doc.edges.find(e => e.id === 'bc')).toEqual({
      id: 'bc',
      from: 'b',
      to: 'c',
      toPort: 'top',
    });
    // A locked line keeps everything; so does one between pinned nodes.
    expect(r.doc.edges.find(e => e.id === 'ca')).toEqual(PLACED.edges[2]);
    expect(r.doc.edges.find(e => e.id === 'de')?.waypoints).toHaveLength(1);
    const asked = autoLayoutRequest(contextFor(PLACED), true)?.doc;
    expect(asked?.edges.find(e => e.id === 'ab')).toEqual(ab);
    undoable(PLACED, autoLayout, { places: PLACES });
  });

  it('gives back a selection only the lines with both ends in it', () => {
    const r = pure(
      PLACED,
      autoLayoutSelection,
      { places: PLACES },
      { selection: ['a', 'b'] }
    );
    expect(r.doc.edges.find(e => e.id === 'ab')?.fromAt).toBeUndefined();
    expect(r.doc.edges.find(e => e.id === 'bc')?.toAt).toBe(0.2);
  });

  it('names the counts in its history step', () => {
    const store = createDiagramStore({ doc: PLACED });
    store.run(autoLayout, { places: PLACES });
    const step = store.getState().history.undo[0]?.name;
    // Two bends on ab; ab's two ends and label, and bc's end.
    expect(step).toMatchObject({ command: 'autoLayout', bends: 2, places: 4 });
    const plain = createDiagramStore({ doc: DOC });
    plain.run(autoLayout, { places: { c: { x: 9, y: 9 } } });
    expect(plain.getState().history.undo[0]?.name).not.toHaveProperty('places');
  });
});

describe('Auto layout on an org chart', () => {
  /* A parent over two children, one line bent by hand and its label
     placed: an org chart is laid out as a tree. */
  const ORG: DiagramDoc = doc({
    kind: 'org',
    nodes: [
      { id: 'a', label: 'A', x: 200, y: 0 },
      { id: 'b', label: 'B', x: 0, y: 240 },
      { id: 'c', label: 'C', x: 400, y: 240 },
    ],
    edges: [
      {
        id: 'ab',
        from: 'a',
        to: 'b',
        labelAt: 0.4,
        waypoints: [
          { x: 100, y: 120 },
          { x: 60, y: 120 },
        ],
      },
      { id: 'ac', from: 'a', to: 'c' },
    ],
  });

  it('gives bends and label places back, and says how many', () => {
    const store = createDiagramStore({ doc: ORG });
    store.run(autoLayout, {
      places: {
        a: { x: 180, y: 0 },
        b: { x: 0, y: 200 },
        c: { x: 360, y: 200 },
      },
    });
    const ab = store.getState().doc.edges.find(e => e.id === 'ab');
    expect(ab).toEqual({ id: 'ab', from: 'a', to: 'b' });
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'autoLayout',
      bends: 2,
      places: 1,
    });
  });
});
