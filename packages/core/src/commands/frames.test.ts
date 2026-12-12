import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import {
  bringForward,
  deleteElements,
  FRAME_TITLE,
  frameSelection,
  sendBackward,
  setCollapsed,
  setGroup,
  setLocked,
  ungroup,
} from './index';
import { doc, pure, undoable } from './test-commands';

/* Two frames side by side, f2 holding a nested frame f3; a and b loose. */
const FRAMES: DiagramDoc = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 50 },
    { id: 'b', x: 200, y: 0, w: 100, h: 50 },
    { id: 'c', x: 0, y: 200, w: 100, h: 50, group: 'f1' },
    { id: 'd', x: 300, y: 200, w: 100, h: 50, group: 'f2' },
    { id: 'e', x: 300, y: 300, w: 100, h: 50, group: 'f3' },
    { id: 'k', x: 0, y: 400, w: 100, h: 50, group: 'f1', locked: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'cd', from: 'c', to: 'd' },
  ],
  groups: [
    { id: 'f1', label: 'One' },
    { id: 'f2', label: 'Two' },
    { id: 'f3', group: 'f2' },
  ],
});

const order = (d: DiagramDoc) => d.nodes.map(n => n.id);

describe('setGroup', () => {
  it('moves a node into a frame and out of every frame', () => {
    const into = pure(FRAMES, setGroup, { ids: ['c'], group: 'f2' });
    expect(into.ops).toEqual([{ op: 'update', id: 'c', set: { group: 'f2' } }]);
    const out = pure(FRAMES, setGroup, { ids: ['c'], group: null });
    expect(out.doc.nodes.find(n => n.id === 'c')).not.toHaveProperty('group');
    undoable(FRAMES, setGroup, { group: 'f1' }, ['a', 'b']);
  });

  it('gives a member moved between stacks the colour of the stack it joins', () => {
    const periods: DiagramDoc = doc({
      nodes: [
        { id: 'e0', label: 'Plain', group: 'p0', style: { color: 'teal' } },
        { id: 'e1', label: 'Mine', group: 'p0', style: { color: 'rose' } },
        { id: 'e2', label: 'None', group: 'p0' },
        { id: 'e3', label: 'Later', group: 'p1', style: { color: 'amber' } },
      ],
      edges: [],
      groups: [
        {
          id: 'board',
          frame: false,
          layout: { name: 'stack', axis: 'across' },
        },
        {
          id: 'p0',
          group: 'board',
          layout: { name: 'stack' },
          style: { color: 'teal', header: true },
        },
        {
          id: 'p1',
          group: 'board',
          layout: { name: 'stack' },
          style: { color: 'amber' },
        },
        { id: 'p2', group: 'board', layout: { name: 'stack' } },
      ],
    });
    const colour = (d: DiagramDoc, id: string) =>
      d.nodes.find(n => n.id === id)?.style?.color;
    // Its period's colour follows it, a colour of its own stays.
    const moved = pure(periods, setGroup, {
      ids: ['e0', 'e1', 'e2'],
      group: 'p1',
    });
    expect(colour(moved.doc, 'e0')).toBe('amber');
    expect(colour(moved.doc, 'e1')).toBe('rose');
    expect(colour(moved.doc, 'e2')).toBeUndefined();
    // Into a stack with no colour it wears none, and with none it takes
    // none on its next move.
    const plain = pure(periods, setGroup, { ids: ['e3'], group: 'p2' });
    expect(plain.doc.nodes.find(n => n.id === 'e3')?.style).toBeUndefined();
    const back = pure(plain.doc, setGroup, { ids: ['e3'], group: 'p0' });
    expect(colour(back.doc, 'e3')).toBeUndefined();
    // Within its own stack, or out of every stack, nothing changes colour.
    const turn = pure(periods, setGroup, {
      ids: ['e0'],
      group: 'p0',
      index: 2,
    });
    expect(colour(turn.doc, 'e0')).toBe('teal');
    undoable(periods, setGroup, { ids: ['e0', 'e1'], group: 'p1' }, []);
    undoable(periods, setGroup, { ids: ['e3'], group: 'p2' }, []);
  });

  it('nests a frame in another', () => {
    const r = pure(FRAMES, setGroup, { ids: ['f2'], group: 'f1' });
    expect(r.doc.groups?.find(g => g.id === 'f2')?.group).toBe('f1');
    const out = pure(FRAMES, setGroup, { ids: ['f3'], group: null });
    expect(out.doc.groups?.find(g => g.id === 'f3')).toEqual({ id: 'f3' });
  });

  it('never puts a frame into itself or into what it holds', () => {
    expect(pure(FRAMES, setGroup, { ids: ['f2'], group: 'f2' }).ops).toEqual(
      []
    );
    expect(pure(FRAMES, setGroup, { ids: ['f2'], group: 'f3' }).ops).toEqual(
      []
    );
  });

  it('gives a frame it leaves empty the bounds it is offered', () => {
    const box = { x: -20, y: 160, w: 160, h: 100 };
    const r = pure(FRAMES, setGroup, {
      ids: ['e'],
      group: null,
      empty: { f3: box, f2: box },
    });
    expect(r.doc.groups?.find(g => g.id === 'f3')).toEqual({
      id: 'f3',
      group: 'f2',
      ...box,
    });
    // f2 still holds d and f3; f1 keeps k, which is locked and stays.
    expect(r.doc.groups?.find(g => g.id === 'f2')).toEqual({
      id: 'f2',
      label: 'Two',
    });
    const one = pure(FRAMES, setGroup, {
      ids: ['c', 'k'],
      group: null,
      empty: { f1: box },
    });
    expect(one.doc.groups?.find(g => g.id === 'f1')).toEqual({
      id: 'f1',
      label: 'One',
    });
    undoable(FRAMES, setGroup, { ids: ['e'], group: 'f1', empty: { f3: box } });
  });

  it('leaves edges, locked elements and what is already there', () => {
    expect(
      pure(FRAMES, setGroup, { ids: ['ab', 'k', 'd'], group: 'f2' }).ops
    ).toEqual([]);
    expect(pure(FRAMES, setGroup, { ids: ['a'], group: null }).ops).toEqual([]);
    expect(pure(FRAMES, setGroup, { ids: ['a'], group: 'c' }).ops).toEqual([]);
  });
});

describe('frameSelection', () => {
  it('draws a titled frame round the selection and selects it', () => {
    const r = pure(FRAMES, frameSelection, {}, { selection: ['a', 'b'] });
    expect(r.doc.groups?.at(-1)).toEqual({ id: 'g1', label: FRAME_TITLE });
    expect(r.doc.nodes.filter(n => n.group === 'g1').map(n => n.id)).toEqual([
      'a',
      'b',
    ]);
    expect(r.select).toEqual(['g1']);
    undoable(FRAMES, frameSelection, {}, ['a']);
  });

  it('takes one node, which a group does not', () => {
    expect(pure(FRAMES, frameSelection, { ids: ['a'] }).ops).toHaveLength(1);
    expect(pure(FRAMES, frameSelection, { ids: ['ab'] }).ops).toEqual([]);
  });

  it('frames members of a frame inside that frame', () => {
    const r = pure(FRAMES, frameSelection, { ids: ['d', 'f3'] });
    expect(r.doc.groups?.at(-1)?.group).toBe('f2');
  });
});

describe('setCollapsed', () => {
  it('collapses a frame, keeps its members where they are, and expands it', () => {
    const r = pure(FRAMES, setCollapsed, {}, { selection: ['f2'] });
    expect(r.ops).toEqual([
      { op: 'update', id: 'f2', set: { collapsed: true } },
    ]);
    expect(r.doc.nodes).toEqual(FRAMES.nodes);
    expect(r.select).toEqual(['f2']);
    const back = pure(r.doc, setCollapsed, {}, { selection: ['f2'] });
    expect(back.doc).toEqual(FRAMES);
    undoable(FRAMES, setCollapsed, {}, ['f1']);
  });

  it('takes the frame round a selected member', () => {
    const r = pure(FRAMES, setCollapsed, { ids: ['e'] });
    expect(r.ops).toEqual([
      { op: 'update', id: 'f3', set: { collapsed: true } },
    ]);
    expect(r.select).toEqual(['f3']);
  });

  it('collapses all when any is open, and does nothing to loose nodes', () => {
    const one = pure(FRAMES, setCollapsed, { ids: ['f1'] }).doc;
    const r = pure(one, setCollapsed, { ids: ['f1', 'f2'] });
    expect(r.ops).toEqual([
      { op: 'update', id: 'f2', set: { collapsed: true } },
    ]);
    expect(pure(FRAMES, setCollapsed, { ids: ['a'] }).ops).toEqual([]);
    expect(
      pure(FRAMES, setCollapsed, { ids: ['f1'], collapsed: false }).ops
    ).toEqual([]);
  });
});

describe('setLocked', () => {
  it('locks when anything selected is unlocked, else unlocks', () => {
    const r = pure(FRAMES, setLocked, {}, { selection: ['a', 'k'] });
    expect(r.ops).toEqual([{ op: 'update', id: 'a', set: { locked: true } }]);
    const back = pure(r.doc, setLocked, {}, { selection: ['a', 'k'] });
    expect(back.ops).toEqual([
      { op: 'update', id: 'a', unset: ['locked'] },
      { op: 'update', id: 'k', unset: ['locked'] },
    ]);
    undoable(FRAMES, setLocked, {}, ['a', 'ab', 'f1']);
  });

  it('keeps a locked node from being deleted by hand', () => {
    const locked = pure(FRAMES, setLocked, { ids: ['a'] }).doc;
    expect(pure(locked, deleteElements, {}, { selection: ['a'] }).ops).toEqual(
      []
    );
  });
});

describe('one step in paint order', () => {
  /* FRAMES without places: with no boxes every node counts as overlapping
     every other, so a step is one place in the list. */
  const FLAT: DiagramDoc = {
    ...FRAMES,
    nodes: FRAMES.nodes.map(({ x: _x, y: _y, w: _w, h: _h, ...n }) => n),
  };

  it('brings the selection forward one place, keeping its order', () => {
    expect(order(pure(FLAT, bringForward, { ids: ['a'] }).doc)).toEqual([
      'b',
      'a',
      'c',
      'd',
      'e',
      'k',
    ]);
    expect(order(pure(FLAT, bringForward, { ids: ['a', 'b'] }).doc)).toEqual([
      'c',
      'a',
      'b',
      'd',
      'e',
      'k',
    ]);
    // The selection moves as one: what is behind the element passed
    // passes it, and c, already past b, stays.
    expect(order(pure(FLAT, bringForward, { ids: ['a', 'c'] }).doc)).toEqual([
      'b',
      'a',
      'c',
      'd',
      'e',
      'k',
    ]);
    expect(pure(FLAT, bringForward, { ids: ['k'] }).ops).toEqual([]);
    undoable(FLAT, bringForward, {}, ['a', 'ab']);
  });

  it('sends the selection back one place, keeping its order', () => {
    expect(order(pure(FLAT, sendBackward, { ids: ['k'] }).doc)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'k',
      'e',
    ]);
    expect(order(pure(FLAT, sendBackward, { ids: ['d', 'e'] }).doc)).toEqual([
      'a',
      'b',
      'd',
      'e',
      'c',
      'k',
    ]);
    // At the back already: one more press sends it behind the lines.
    expect(pure(FLAT, sendBackward, { ids: ['a'] }).ops).toEqual([
      { op: 'update', id: 'a', set: { backdrop: true } },
    ]);
    undoable(FLAT, sendBackward, {}, ['b']);
  });

  it('brings a frame with what it holds', () => {
    // f3 holds e: e passes k.
    expect(order(pure(FLAT, bringForward, { ids: ['f3'] }).doc)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'k',
      'e',
    ]);
  });

  it('passes only what overlaps where the boxes are known', () => {
    // a, b and the frames' members are apart: a step to the front finds
    // nothing in a's way, and the press does nothing.
    expect(pure(FRAMES, bringForward, { ids: ['a'] }).ops).toEqual([]);
    // Laid over d and e, c passes d and stops before e, which it does
    // not overlap.
    const over = {
      ...FRAMES,
      nodes: FRAMES.nodes.map(n =>
        n.id === 'c' ? { ...n, x: 320, y: 220, group: 'f1' } : n
      ),
    };
    expect(order(pure(over, bringForward, { ids: ['c'] }).doc)).toEqual([
      'a',
      'b',
      'd',
      'c',
      'e',
      'k',
    ]);
    // With nothing it overlaps behind it, a goes behind the lines at once.
    expect(pure(FRAMES, sendBackward, { ids: ['b'] }).ops).toEqual([
      { op: 'update', id: 'b', set: { backdrop: true } },
    ]);
  });
});

describe('deleting and ungrouping a frame', () => {
  it('Delete takes the frame and its members; ungroup keeps the members', () => {
    const del = pure(FRAMES, deleteElements, {}, { selection: ['f2'] });
    expect(order(del.doc)).toEqual(['a', 'b', 'c', 'k']);
    expect(del.doc.groups?.map(g => g.id)).toEqual(['f1']);
    expect(del.doc.edges.map(e => e.id)).toEqual(['ab']);
    const un = pure(FRAMES, ungroup, {}, { selection: ['f2'] });
    expect(order(un.doc)).toEqual(order(FRAMES));
    expect(un.doc.groups?.map(g => g.id)).toEqual(['f1', 'f3']);
  });
});
