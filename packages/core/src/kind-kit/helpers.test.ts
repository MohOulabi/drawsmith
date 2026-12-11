/* The kit's small helpers: each a pure sum, held here to what a kind
   would have written by hand. */

import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry/types';
import { EDITED_TIMELINE } from '../kinds/test-timeline';
import { wordsWithNumbers } from '../kinds/words';
import { docTree } from '../model/tree-doc';
import type { DiagramDoc, Id } from '../model/types';
import {
  aroundPoints,
  describeKind,
  fillWord,
  nearestTo,
  placed,
  readingOrder,
  rolesIn,
  treeOf,
  turnAt,
} from './index';

const TREE: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'root' },
    { id: 'a' },
    { id: 'b' },
    { id: 'a1' },
    { id: 'a2' },
    { id: 'gone', hidden: true },
  ],
  edges: [
    { id: 'e1', from: 'root', to: 'a' },
    { id: 'e2', from: 'root', to: 'b' },
    { id: 'e3', from: 'a', to: 'a1' },
    { id: 'e4', from: 'a', to: 'a2' },
    // A second parent, a line back up, a loop and a line to a hidden node
    // are passed over.
    { id: 'e5', from: 'b', to: 'a1' },
    { id: 'e6', from: 'a2', to: 'root' },
    { id: 'e7', from: 'b', to: 'b' },
    { id: 'e8', from: 'b', to: 'gone' },
  ],
};

describe('treeOf', () => {
  it('reads each node under the start of its first line', () => {
    const tree = treeOf(TREE);
    expect(Object.fromEntries(tree.parent)).toEqual({
      a: 'root',
      b: 'root',
      a1: 'a',
      a2: 'a',
    });
    expect(tree.children.get('a')).toEqual(['a1', 'a2']);
    expect(tree.line.get('a1')?.id).toBe('e3');
    expect(tree.roots).toEqual(['root']);
  });

  it('reads the tree the engine reads', () => {
    const ours = docTree(TREE);
    const kit = treeOf(TREE);
    expect(kit.parent).toEqual(ours.parent);
    expect(kit.children).toEqual(ours.children);
    expect(kit.roots).toEqual(ours.roots);
  });

  it('reads only what is drawn when told', () => {
    const drawn = new Map<Id, unknown>([
      ['root', 1],
      ['a', 1],
      ['a1', 1],
    ]);
    const tree = treeOf(TREE, drawn);
    expect([...tree.parent.keys()]).toEqual(['a', 'a1']);
    expect(tree.roots).toEqual(['root']);
  });
});

describe('rolesIn', () => {
  it('names the root, the branches, the leaves and those between', () => {
    const doc: DiagramDoc = {
      ...TREE,
      nodes: [...TREE.nodes, { id: 'deep' }],
      edges: [...TREE.edges, { id: 'e9', from: 'a1', to: 'deep' }],
    };
    expect(Object.fromEntries(rolesIn(treeOf(doc)))).toEqual({
      root: 'root',
      a: 'branch',
      b: 'branch',
      a1: 'inner',
      a2: 'leaf',
      deep: 'leaf',
    });
  });
});

describe('placed', () => {
  it('gives the nodes named their places and leaves the rest', () => {
    const doc = placed(TREE, {
      a: { x: 10, y: 20 },
      b: { x: 30, y: 40, w: 50, h: 60 },
    });
    expect(doc.nodes[1]).toEqual({ id: 'a', x: 10, y: 20 });
    expect(doc.nodes[2]).toEqual({ id: 'b', x: 30, y: 40, w: 50, h: 60 });
    expect(doc.nodes[0]).toBe(TREE.nodes[0]);
    expect(TREE.nodes[1]).toEqual({ id: 'a' });
  });
});

describe('nearestTo', () => {
  const boxes = new Map<Id, Rect>([
    ['a', { x: 0, y: 0, w: 10, h: 10 }],
    ['b', { x: 100, y: 0, w: 10, h: 10 }],
  ]);

  it('finds the box nearest a point, or the one holding it', () => {
    expect(nearestTo(boxes, { x: 5, y: 5 })).toBe('a');
    expect(nearestTo(boxes, { x: 80, y: 50 })).toBe('b');
    expect(nearestTo(boxes, { x: 0, y: 0 }, id => id !== 'a')).toBe('b');
    expect(nearestTo(new Map(), { x: 0, y: 0 })).toBeUndefined();
  });
});

describe('turnAt', () => {
  it('gives the turn a point takes and where its mark goes', () => {
    expect(turnAt([10, 50, 90], 30)).toEqual({ index: 1, rule: 30 });
    expect(turnAt([10, 50, 90], 0)).toEqual({ index: 0, rule: -2 });
    expect(turnAt([10, 50, 90], 100, 20)).toEqual({ index: 3, rule: 110 });
    expect(turnAt([], 7)).toEqual({ index: 0, rule: 7 });
  });
});

describe('readingOrder', () => {
  it('reads in rows from the top, each row along the way it is read', () => {
    const items = [
      { id: 'c', x: 0, y: 100, w: 20, h: 20 },
      { id: 'b', x: 50, y: 4, w: 20, h: 20 },
      { id: 'a', x: 0, y: 0, w: 20, h: 20 },
    ];
    expect(readingOrder(items)).toEqual(['a', 'b', 'c']);
    expect(readingOrder(items, true)).toEqual(['b', 'a', 'c']);
  });

  it('reads a line by the box round its points', () => {
    expect(
      aroundPoints('m', [
        { x: 40, y: 5 },
        { x: 0, y: 5 },
        { x: 0, y: 25 },
      ])
    ).toEqual({ id: 'm', x: 0, y: 5, w: 40, h: 20 });
  });
});

describe('fillWord', () => {
  it('fills a word by its key, leaving a name it lacks as written', () => {
    const words = {
      stops: 'Stops at {name}',
      span: '{a} to {b}',
      costs: 'Costs {n}',
    };
    expect(fillWord(words, 'stops', { name: 'Launch' })).toBe(
      'Stops at Launch'
    );
    expect(fillWord(words, 'span', { a: 1 })).toBe('1 to {b}');
    expect(fillWord(words, 'costs', { n: '$&' })).toBe('Costs $&');
    expect(fillWord(words, 'missing')).toBe('');
  });

  it('writes numbers as the editor that gave the words writes them', () => {
    const words = wordsWithNumbers({ weeks: '{n} weeks' }, n =>
      new Intl.NumberFormat('ar-EG').format(n)
    );
    expect(fillWord(words, 'weeks', { n: 3 })).toBe('٣ weeks');
    // Text is never rewritten, and the words' own keys stay the words.
    expect(fillWord(words, 'weeks', { n: '3' })).toBe('3 weeks');
    expect(Object.keys(words)).toEqual(['weeks']);
  });
});

describe('describeKind', () => {
  it('says what a kind brings as plain data', () => {
    const about = describeKind(EDITED_TIMELINE);
    expect(JSON.parse(JSON.stringify(about))).toEqual(about);
    expect(about.name).toBe('custom:timeline');
    expect(about.label).toBe('Timeline');
    expect(about.layout).toBe('own');
    expect(about.laidOutAtOnce).toBe(true);
    expect(about.editing).toEqual({ byPosition: false, bends: false });
    expect(about.moves.map(m => [m.name, m.grip, m.live, m.keys])).toEqual([
      ['event', 'body', false, 'move'],
      ['milestone', 'body', true, 'move'],
      ['slide', 'slide', true, 'resize'],
    ]);
    expect(about.commands.find(c => c.name === 'addAfter')).toEqual({
      name: 'addAfter',
      runAs: 'custom:timeline/addAfter',
      word: 'Add event after',
      needs: ['connect'],
      replaces: false,
    });
    expect(about.commands.find(c => c.name === 'deleteElements')).toMatchObject(
      { runAs: 'deleteElements', replaces: true, word: 'Delete elements' }
    );
    expect(about.keys).toEqual([
      { chord: 'Enter', command: 'addAfter' },
      {
        chord: 'Shift+Enter',
        command: 'addAfter',
        args: { label: 'Milestone' },
      },
    ]);
    expect(about.nodes).toEqual([
      { type: 'event', shape: 'round', word: 'Event' },
      { type: 'milestone', shape: 'diamond', word: 'Milestone' },
    ]);
    expect(about.menu.map(r => r.word)).toEqual([
      'Add event after',
      'Add milestone after',
    ]);
    expect(about.panel).toEqual([
      {
        field: 'milestone',
        type: 'switch',
        command: 'setMilestone',
        word: 'Milestone',
      },
    ]);
    expect(about.rules).toEqual(['custom:timeline/named']);
    expect(about.answers).toEqual([
      'editing.needs',
      'editing.add',
      'editing.connect',
      'describe',
      'look',
      'handles',
      'read',
      'write',
    ]);
  });

  it('runs none of the kind’s functions', () => {
    const about = describeKind({
      name: 'custom:quiet',
      look: () => {
        throw new Error('asked');
      },
    });
    expect(about.label).toBe('Quiet');
    expect(about.layout).toBe('none');
    expect(about.answers).toEqual(['look']);
  });
});
