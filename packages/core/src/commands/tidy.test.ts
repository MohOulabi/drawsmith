import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';
import { tidy, tidyRequest, tidySelection } from './tidy';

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

describe('tidyRequest', () => {
  it('lays the whole diagram out round what is pinned', () => {
    const r = tidyRequest(contextFor(DOC), true, { direction: 'TB' });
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

  it('lays a selection out on its own, with the frames that hold only it', () => {
    const ctx = contextFor(DOC, { selection: ['g', 'd'] });
    const r = tidyRequest(ctx, false);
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
    const two = tidyRequest(contextFor(DOC, { selection: ['a', 'b'] }), false);
    expect(two?.doc.groups).toBeUndefined();
    expect(two?.doc.nodes.map(n => n.group)).toEqual([undefined, undefined]);
  });

  it('has nothing to lay out without two free nodes in a selection', () => {
    expect(
      tidyRequest(contextFor(DOC, { selection: ['a', 'd'] }), false)
    ).toBeNull();
    expect(
      tidyRequest(contextFor(DOC, { selection: ['d', 'e'] }), false)
    ).toBeNull();
    const pinned = doc({ nodes: [{ id: 'p', x: 0, y: 0, locked: true }] });
    expect(tidyRequest(contextFor(pinned), true)).toBeNull();
  });
});

describe('tidy', () => {
  it('writes whole-unit places, frees bends and frames, as one step', () => {
    const r = pure(DOC, tidy, { places: PLACES });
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
    undoable(DOC, tidy, { places: PLACES });
  });

  it('sets the direction it was laid out in', () => {
    expect(
      pure(DOC, tidy, { places: PLACES, direction: 'BT' }).doc
    ).toMatchObject({ direction: 'BT' });
    expect(
      pure(DOC, tidy, { places: PLACES, direction: 'TB' }).doc.direction
    ).toBeUndefined();
  });

  it('does nothing without places', () => {
    expect(pure(DOC, tidy, {}).ops).toEqual([]);
    expect(pure(DOC, tidy, { direction: 'TB' }).ops).toEqual([]);
  });
});

describe('tidySelection', () => {
  it('moves only the selection, and leaves the direction', () => {
    const r = pure(
      DOC,
      tidySelection,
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
    undoable(DOC, tidySelection, { places: PLACES }, ['a', 'b']);
  });

  it('takes the elements to lay out by id', () => {
    const r = pure(DOC, tidySelection, { places: PLACES, ids: ['g'] });
    expect(r.doc.nodes.find(n => n.id === 'c')).toMatchObject({ x: 400 });
    expect(r.doc.groups?.[0]).toEqual({ id: 'g', label: 'G' });
  });
});
