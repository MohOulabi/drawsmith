import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { policyRefusal, runUnderPolicy } from '../store/gate';
import { kindSelection } from './connected';
import { END_PAIRS, reverseEdge } from './ends';
import { matchSize, resizeBy } from './geometry';
import { contextFor } from './model';
import { OPEN_POLICY } from './policy';
import { doc, pure, undoable } from './test-commands';

/* The small commands a person reaches for from other editors: turning a
   line round, matching sizes, growing by keys, and keeping only the nodes
   or only the lines of a selection. */

const LINES: DiagramDoc = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', x: 300, y: 0, w: 120, h: 60 },
    { id: 'c', x: 0, y: 200, w: 80, h: 30, locked: true },
    { id: 'd' },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      toPort: 'left',
      fromLabel: '1',
      toLabel: '0..*',
      label: 'has',
      waypoints: [
        { x: 150, y: 20 },
        { x: 150, y: 80 },
        { x: 250, y: 80 },
      ],
    },
    { id: 'heads', from: 'a', to: 'c', fromHead: 'diamond', toHead: 'none' },
    { id: 'plain', from: 'b', to: 'a' },
    { id: 'kept', from: 'a', to: 'b', locked: true },
  ],
  groups: [{ id: 'g', label: 'G' }],
});

describe('reverseEdge', () => {
  it('swaps every end field, reverses the bends and keeps the label', () => {
    const e = pure(LINES, reverseEdge, { ids: ['ab'] }).doc.edges[0];
    expect(e).toEqual({
      id: 'ab',
      from: 'b',
      to: 'a',
      fromPort: 'left',
      toPort: 'right',
      fromLabel: '0..*',
      toLabel: '1',
      label: 'has',
      // The default heads, written where they now differ from the default.
      fromHead: 'solid',
      toHead: 'none',
      waypoints: [
        { x: 250, y: 80 },
        { x: 150, y: 80 },
        { x: 150, y: 20 },
      ],
    });
  });

  it('gives back the line it was when done twice', () => {
    const once = pure(LINES, reverseEdge, { ids: ['ab', 'heads', 'plain'] });
    const twice = pure(once.doc, reverseEdge, {
      ids: ['ab', 'heads', 'plain'],
    });
    expect(twice.doc).toEqual(LINES);
  });

  it("keeps a single bend, each end's place and where the label sits", () => {
    const placed = doc({
      nodes: LINES.nodes,
      edges: [
        {
          id: 'e',
          from: 'a',
          to: 'b',
          fromPort: 'right',
          fromAt: 0.25,
          toPort: 'top',
          label: 'has',
          labelAt: 0.25,
          labelOffset: 12,
          waypoints: [{ x: 200, y: 10 }],
        },
      ],
    });
    const once = pure(placed, reverseEdge, { ids: ['e'] });
    expect(once.doc.edges[0]).toEqual({
      id: 'e',
      from: 'b',
      to: 'a',
      fromPort: 'top',
      toPort: 'right',
      toAt: 0.25,
      label: 'has',
      labelAt: 0.75,
      labelOffset: -12,
      fromHead: 'solid',
      toHead: 'none',
      waypoints: [{ x: 200, y: 10 }],
    });
    expect(pure(once.doc, reverseEdge, { ids: ['e'] }).doc).toEqual(placed);
  });

  it('writes no head that the default already gives', () => {
    const e = pure(LINES, reverseEdge, { ids: ['heads'] }).doc.edges[1];
    expect(e).toEqual({ id: 'heads', from: 'c', to: 'a', toHead: 'diamond' });
  });

  it('leaves locked lines, messages and what canConnect refuses', () => {
    expect(pure(LINES, reverseEdge, { ids: ['kept'] }).ops).toEqual([]);
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline' },
        { id: 'q', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message' }],
    });
    expect(pure(seq, reverseEdge, { ids: ['m'] }).ops).toEqual([]);
    // Through the policy gate, a line canConnect refuses the other way
    // round stays; the others still turn, and with every line refused the
    // gate says why.
    const policy = {
      ...OPEN_POLICY,
      canConnect: ({ from }: { from: { id: string } }) =>
        from.id === 'b' ? { allowed: false, reason: 'Nothing leaves b' } : true,
    };
    const ctx = contextFor(LINES, { policy });
    expect(runUnderPolicy(ctx, reverseEdge, { ids: ['ab'] }).ops).toEqual([]);
    expect(policyRefusal(ctx, reverseEdge, { ids: ['ab'] })).toMatchObject({
      by: 'canConnect',
      reason: 'Nothing leaves b',
    });
    const both = runUnderPolicy(ctx, reverseEdge, { ids: ['ab', 'plain'] });
    expect(both.ops.map(op => (op as { id: string }).id)).toEqual(['plain']);
    expect(policyRefusal(ctx, reverseEdge, { ids: ['ab', 'plain'] })).toBe(
      null
    );
  });

  it('acts on the selection as one undo step', () => {
    undoable(LINES, reverseEdge, {}, ['ab', 'a', 'plain']);
  });

  it('lists each pair of end fields once', () => {
    const names = END_PAIRS.flatMap(p => [p.from, p.to]);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('matchSize', () => {
  it('gives the others the first selected node’s size', () => {
    const r = pure(LINES, matchSize, { ids: ['b', 'a', 'g', 'ab'] });
    expect(r.doc.nodes[0]).toMatchObject({ x: 0, y: 0, w: 120, h: 60 });
    const w = pure(LINES, matchSize, { ids: ['b', 'a'], size: 'width' });
    expect(w.doc.nodes[0]).toMatchObject({ w: 120, h: 40 });
    const h = pure(LINES, matchSize, { ids: ['b', 'a'], size: 'height' });
    expect(h.doc.nodes[0]).toMatchObject({ w: 100, h: 60 });
  });

  it('leaves locked nodes, and needs a size to match', () => {
    expect(pure(LINES, matchSize, { ids: ['a', 'c'] }).ops).toEqual([]);
    expect(pure(LINES, matchSize, { ids: ['d', 'a'] }).ops).toEqual([]);
    // With the drawn box of a node layout sized.
    const boxes = { d: { x: 5, y: 6, w: 70, h: 20 } };
    const r = pure(LINES, matchSize, { ids: ['d', 'a'], boxes });
    expect(r.doc.nodes[0]).toMatchObject({ w: 70, h: 20 });
    const s = pure(LINES, matchSize, { ids: ['a', 'd'], boxes });
    expect(s.doc.nodes[3]).toEqual({ id: 'd', x: 5, y: 6, w: 100, h: 40 });
  });

  it('is one undo step', () => {
    undoable(LINES, matchSize, {}, ['a', 'b']);
  });
});

describe('resizeBy', () => {
  it('grows and shrinks by units, never below the least size', () => {
    const r = pure(LINES, resizeBy, { ids: ['a'], by: { x: 1, y: -1 } });
    expect(r.doc.nodes[0]).toMatchObject({ x: 0, y: 0, w: 101, h: 39 });
    const least = { a: { w: 100, h: 39.5 } };
    const held = pure(LINES, resizeBy, {
      ids: ['a'],
      by: { x: -3, y: -3 },
      least,
    });
    expect(held.doc.nodes[0]).toMatchObject({ w: 100, h: 40 });
    expect(
      pure(LINES, resizeBy, { ids: ['a'], by: { x: -3, y: 0 }, least }).ops
    ).toEqual([]);
  });

  it('steps by a grid cell with the grid on', () => {
    const grid = { ...LINES, meta: { editor: { grid: 'dots', gridSize: 20 } } };
    const r = pure(grid, resizeBy, {
      ids: ['a'],
      by: { x: 1, y: 0 },
      grid: true,
    });
    expect(r.doc.nodes[0]?.w).toBe(120);
  });

  it('leaves locked nodes and what is not a node', () => {
    expect(
      pure(LINES, resizeBy, { ids: ['c', 'g', 'ab'], by: { x: 1, y: 1 } }).ops
    ).toEqual([]);
  });

  it('keeps the bends of the lines at what grew, but those it covers', () => {
    const r = pure(LINES, resizeBy, { ids: ['a'], by: { x: 1, y: 0 } });
    expect(r.doc.edges[0]?.waypoints).toHaveLength(3);
    // Wide enough to reach the first bend at x 150 with the clearance.
    const wide = pure(LINES, resizeBy, { ids: ['a'], by: { x: 45, y: 0 } });
    expect(wide.doc.edges[0]?.waypoints).toEqual([
      { x: 150, y: 80 },
      { x: 250, y: 80 },
    ]);
  });
});

describe('kindSelection', () => {
  it('keeps the nodes or the lines a selection covers', () => {
    const sel = ['a', 'b', 'ab', 'heads'];
    expect(kindSelection(LINES, sel, 'node')).toEqual(['a', 'b']);
    // Lines selected, and those both of whose ends are.
    expect(kindSelection(LINES, sel, 'edge')).toEqual([
      'ab',
      'heads',
      'plain',
      'kept',
    ]);
  });

  it('takes everything with nothing selected', () => {
    expect(kindSelection(LINES, [], 'node')).toEqual(['a', 'b', 'c', 'd']);
    expect(kindSelection(LINES, [], 'edge').length).toBe(4);
  });

  it('lets a group stand for what it holds', () => {
    const grouped = doc({
      nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
      groups: [{ id: 'g', frame: false }],
    });
    expect(kindSelection(grouped, ['g'], 'node')).toEqual(['a', 'b']);
    expect(kindSelection(grouped, ['g'], 'edge')).toEqual(['ab']);
  });
});
