import { describe, expect, it } from 'vitest';

import { bendChangeOps } from '../commands/bends';
import { moveBy, resize, setLabelAt, setWaypoints } from '../commands/geometry';
import { contextFor, placesByPosition } from '../commands/model';
import { resizeSelection } from '../commands/resize-selection';
import { addChild, addSibling, moveUnder } from '../commands/tree';
import { angleOf, anglesOf, mayTurn, turnRefusal } from './angle';
import {
  directionsOf,
  editingOf,
  editingReader,
  modelOf,
  placesByHand,
} from './editing';
import { isSeated } from './stack';
import { isRadialDoc, isTreeDoc, treeOf } from './tree-doc';
import type { DiagramDoc, DiagramNode } from './types';

/* A free canvas with a small flowchart, a mind map region and a sequence
   region, and lines from the flowchart into both. */
const MIXED: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0, angle: 30 },
    { id: 'b', label: 'End', x: 0, y: 120 },
    { id: 'root', label: 'Plan', group: 'map', angle: 30 },
    { id: 't1', label: 'One', group: 'map' },
    { id: 't2', label: 'Two', group: 'map' },
    { id: 'p', label: 'Client', shape: 'lifeline', group: 'seq', angle: 30 },
    { id: 'q', label: 'Server', shape: 'lifeline', group: 'seq' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'r1', from: 'root', to: 't1' },
    { id: 'r2', from: 'root', to: 't2' },
    { id: 'pq', from: 'p', to: 'q', variant: 'message', label: 'ask' },
    { id: 'a-t1', from: 'a', to: 't1', waypoints: [{ x: 50, y: 50 }] },
    { id: 'b-p', from: 'b', to: 'p' },
  ],
  groups: [
    {
      id: 'map',
      frame: false,
      layout: { name: 'radial' },
      x: 400,
      y: 0,
      w: 200,
      h: 100,
    },
    {
      id: 'seq',
      frame: false,
      layout: { name: 'sequence', direction: 'RL' },
      x: 0,
      y: 400,
      w: 300,
      h: 200,
    },
  ],
};

const PLAIN = {
  byPosition: true,
  bySize: true,
  model: null,
  drawnAs: null,
  bends: true,
  ends: true,
};
const MIND_MAP = {
  byPosition: false,
  bySize: false,
  model: 'mindmap',
  drawnAs: 'mindmap',
  bends: false,
  ends: false,
};
const SEQUENCE = {
  byPosition: false,
  bySize: false,
  model: 'sequence',
  drawnAs: 'sequence',
  bends: false,
  ends: true,
};

function node(id: string): DiagramNode {
  return MIXED.nodes.find(n => n.id === id) as DiagramNode;
}

describe('editing asked of an element', () => {
  it('answers by the region that holds a node or owns a line', () => {
    expect(editingOf(MIXED, null)).toEqual(PLAIN);
    expect(editingOf(MIXED, 'a')).toEqual(PLAIN);
    expect(editingOf(MIXED, 'root')).toEqual(MIND_MAP);
    expect(editingOf(MIXED, 'p')).toEqual(SEQUENCE);
    // A line asks the region that owns it; one that crosses a region's
    // edge is the canvas's.
    expect(editingOf(MIXED, 'ab')).toEqual(PLAIN);
    expect(editingOf(MIXED, 'r1')).toEqual(MIND_MAP);
    expect(editingOf(MIXED, 'pq')).toEqual(SEQUENCE);
    expect(editingOf(MIXED, 'a-t1')).toEqual(PLAIN);
    // A region's own group is a member of the canvas.
    expect(editingOf(MIXED, 'map')).toEqual(PLAIN);
    expect(editingOf(MIXED, 'missing')).toEqual(PLAIN);
    const read = editingReader(MIXED);
    for (const id of ['a', 'root', 'p', 'r1', 'b-p', null])
      expect(read(id)).toEqual(editingOf(MIXED, id));
  });

  it('gives a model only to a selection in one region', () => {
    expect(modelOf(MIXED, [])).toBeNull();
    expect(modelOf(MIXED, ['root', 't1'])).toBe('mindmap');
    expect(modelOf(MIXED, ['p', 'pq'])).toBe('sequence');
    expect(modelOf(MIXED, ['a', 'root'])).toBeNull();
    expect(modelOf(MIXED, ['root', 'p'])).toBeNull();
    const map: DiagramDoc = {
      version: 1,
      kind: 'mindmap',
      nodes: [{ id: 'r' }, { id: 'c' }],
      edges: [{ id: 'rc', from: 'r', to: 'c' }],
    };
    expect(modelOf(map, [])).toBe('mindmap');
    expect(modelOf(map, ['r', 'c'])).toBe('mindmap');
  });

  it('offers the directions of the rule that places each element', () => {
    expect(directionsOf(MIXED, null).offered).toHaveLength(4);
    expect(directionsOf(MIXED, 'a').offered).toHaveLength(4);
    expect(directionsOf(MIXED, 'root')).toEqual({
      offered: ['LR', 'RL'],
      current: 'LR',
    });
    expect(directionsOf(MIXED, 'q')).toEqual({
      offered: ['LR', 'RL'],
      current: 'RL',
    });
  });

  it('turns a free node and neither a topic nor a lifeline', () => {
    expect(mayTurn(MIXED, node('a'))).toBe(true);
    expect(mayTurn(MIXED, node('root'))).toBe(false);
    expect(mayTurn(MIXED, node('p'))).toBe(false);
    expect(angleOf(MIXED, node('a'))).toBe(30);
    expect(angleOf(MIXED, node('root'))).toBe(0);
    expect(angleOf(MIXED, node('p'))).toBe(0);
    expect(turnRefusal(MIXED, node('a'))).toBeNull();
    expect(turnRefusal(MIXED, node('root'))).toBe('mindmap');
    expect(turnRefusal(MIXED, node('p'))).toBe('sequence');
    expect([...anglesOf(MIXED, MIXED.nodes)]).toEqual([['a', 30]]);
  });

  it('places by hand only what no seating rule places', () => {
    expect(placesByHand(MIXED)).toBe(true);
    const regionsOnly: DiagramDoc = {
      ...MIXED,
      nodes: MIXED.nodes.filter(n => n.group !== undefined),
      edges: MIXED.edges.filter(e => !['ab', 'a-t1', 'b-p'].includes(e.id)),
    };
    expect(placesByHand(regionsOnly)).toBe(false);
    expect(placesByPosition(MIXED, 'a')).toBe(true);
    expect(placesByPosition(MIXED, 't2')).toBe(false);
    expect(placesByPosition(MIXED, null)).toBe(true);
    expect(isSeated(MIXED, 't1')).toBe(true);
    expect(isSeated(MIXED, 'q')).toBe(true);
    expect(isSeated(MIXED, 'a')).toBe(false);
    expect(isSeated(MIXED, 'map')).toBe(false);
  });

  it('reads trees per element', () => {
    expect(isTreeDoc(MIXED, null)).toBe(false);
    expect(isTreeDoc(MIXED, 'a')).toBe(false);
    expect(isTreeDoc(MIXED, 't1')).toBe(true);
    expect(isRadialDoc(MIXED, 'root')).toBe(true);
    expect(isTreeDoc(MIXED, 'p')).toBe(false);
    // The line from the flowchart into the map is not a branch of it.
    expect(treeOf(MIXED, 't1').parent.get('t1')).toBe('root');
    expect(treeOf(MIXED, 'root').roots).toEqual(['root']);
  });
});

describe('commands asked per element', () => {
  const ctx = (selection: string[] = []) => contextFor(MIXED, { selection });

  it('bends and places labels on the canvas’s lines only', () => {
    const bend = [{ x: 10, y: 60 }];
    expect(setWaypoints(ctx(), { id: 'ab', waypoints: bend }).ops).toHaveLength(
      1
    );
    expect(setWaypoints(ctx(), { id: 'r1', waypoints: bend }).ops).toEqual([]);
    expect(setWaypoints(ctx(), { id: 'pq', waypoints: bend }).ops).toEqual([]);
    expect(setLabelAt(ctx(), { id: 'ab', at: 0.3 }).ops).toHaveLength(1);
    expect(setLabelAt(ctx(), { id: 'r2', at: 0.3 }).ops).toEqual([]);
  });

  it('keeps the bends of a line the canvas owns as its end moves', () => {
    const was = { x: 0, y: 0, w: 80, h: 40 };
    const moved = new Map([['a', { was, now: { ...was, x: 30 } }]]);
    // A line from a free node into the map is the canvas's: its bend is
    // kept, as in any plain diagram.
    expect(bendChangeOps(MIXED, moved, () => undefined)).toEqual([]);
  });

  it('moves, resizes and sizes together only what a person places', () => {
    const by = { x: 10, y: 0 };
    expect(moveBy(ctx(), { ids: ['a', 'root', 'p'], by }).ops).toEqual([
      { op: 'move', ids: ['a'], by },
    ]);
    // A region moves by its origin alone; what it holds follows it.
    expect(moveBy(ctx(), { ids: ['map'], by }).ops).toEqual([
      { op: 'update', id: 'map', set: { x: 410, y: 0 } },
    ]);
    const box = { x: 0, y: 0, w: 100, h: 50 };
    expect(resize(ctx(), { id: 'a', box }).ops).toHaveLength(1);
    expect(resize(ctx(), { id: 't1', box }).ops).toEqual([]);
    // A lifeline's header takes a size and never a place.
    expect(resize(ctx(), { id: 'q', box }).ops).toEqual([
      { op: 'update', id: 'q', set: { w: 100, h: 50 } },
    ]);
    const boxes = {
      a: { x: 0, y: 0, w: 80, h: 40 },
      b: { x: 0, y: 120, w: 80, h: 40 },
      t1: { x: 500, y: 0, w: 80, h: 40 },
    };
    const scaled = resizeSelection(ctx(['a', 'b', 't1']), {
      to: { x: 0, y: 0, w: 160, h: 320 },
      boxes,
    });
    const touched = scaled.ops.map(op => ('id' in op ? op.id : ''));
    expect(touched).not.toContain('t1');
  });

  it('adds topics to the map they are added in', () => {
    const child = addChild(ctx(['t1']), {});
    const added = child.ops[0];
    expect(added).toMatchObject({ op: 'add', node: { group: 'map' } });
    expect(child.ops[1]).toMatchObject({ op: 'connect', from: 't1' });
    const sibling = addSibling(ctx(['t1']), {});
    expect(sibling.ops[0]).toMatchObject({ node: { group: 'map' } });
    expect(sibling.ops[1]).toMatchObject({ from: 'root' });
    // A free node has no tree, and a topic never moves under one.
    expect(addChild(ctx(['a']), {}).ops).toEqual([]);
    expect(moveUnder(ctx(), { id: 't2', under: 'a' }).ops).toEqual([]);
    expect(moveUnder(ctx(), { id: 't2', under: 't1' }).ops).not.toEqual([]);
  });
});
