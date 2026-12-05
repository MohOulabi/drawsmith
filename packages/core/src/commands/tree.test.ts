import { describe, expect, it } from 'vitest';

import { docTree } from '../model/tree-doc';
import type { DiagramDoc, Id } from '../model/types';
import { createDiagramStore } from '../store/store';
import { setCollapsed } from './frames';
import { doc, pure, undoable } from './test-commands';
import {
  addChild,
  addSibling,
  indent,
  moveSibling,
  moveUnder,
  outdent,
} from './tree';

/** root: a (a1, a2), b (b1), c. */
const MAP = doc({
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Root' },
    { id: 'a', label: 'A' },
    { id: 'a1', label: 'A1' },
    { id: 'a2', label: 'A2' },
    { id: 'b', label: 'B' },
    { id: 'b1', label: 'B1' },
    { id: 'c', label: 'C' },
  ],
  edges: [
    { id: 'ra', from: 'root', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'root', to: 'b', toHead: 'none' },
    { id: 'bb1', from: 'b', to: 'b1', toHead: 'none' },
    { id: 'rc', from: 'root', to: 'c', toHead: 'none' },
  ],
});

/** Each node's children, as the tree reads them. */
function kids(d: DiagramDoc): Record<Id, readonly Id[]> {
  return Object.fromEntries(docTree(d).children);
}

describe('addChild', () => {
  it('adds the last child, with a line like its siblings, and selects it', () => {
    const r = pure(MAP, addChild, { id: 'a' });
    expect(kids(r.doc).a).toEqual(['a1', 'a2', 'n1']);
    expect(r.doc.edges.find(e => e.to === 'n1')).toEqual({
      id: 'e1',
      from: 'a',
      to: 'n1',
      toHead: 'none',
    });
    expect(r.doc.nodes.find(n => n.id === 'n1')).toEqual({
      id: 'n1',
      label: '',
    });
    expect(r.select).toEqual(['n1']);
    // The line stands right after its last sibling's.
    expect(r.doc.edges.map(e => e.id)).toEqual([
      'ra',
      'aa1',
      'aa2',
      'e1',
      'rb',
      'bb1',
      'rc',
    ]);
    undoable(MAP, addChild, {}, ['a']);
  });

  it('adds to the selected node, and the first topic of an empty map', () => {
    expect(kids(pure(MAP, addChild, {}, { selection: ['c'] }).doc).c).toEqual([
      'n1',
    ]);
    const empty = doc({ kind: 'mindmap' });
    const r = pure(empty, addChild, {});
    expect(r.doc.nodes).toEqual([{ id: 'n1', label: '' }]);
    expect(r.select).toEqual(['n1']);
    // Nothing selected in a map that has topics: nothing to add to.
    expect(addChild(contextOf(MAP), {}).ops).toEqual([]);
  });

  it('copies the shape and style of the siblings', () => {
    const shaped = {
      ...MAP,
      nodes: MAP.nodes.map(n =>
        n.id === 'a1'
          ? { ...n, shape: 'round' as const, style: { color: 'teal' as const } }
          : n
      ),
    };
    const r = pure(shaped, addChild, { id: 'a' });
    expect(r.doc.nodes.find(n => n.id === 'n1')).toMatchObject({
      shape: 'round',
      style: { color: 'teal' },
    });
  });

  it('does nothing in a document that is not a tree', () => {
    const flow = { ...MAP, kind: 'flowchart' as const };
    expect(addChild(contextOf(flow), { id: 'a' }).ops).toEqual([]);
  });
});

describe('addSibling', () => {
  it('adds a node just after the one given, under the same parent', () => {
    const r = pure(MAP, addSibling, { id: 'a1' });
    expect(kids(r.doc).a).toEqual(['a1', 'n1', 'a2']);
    expect(r.select).toEqual(['n1']);
    undoable(MAP, addSibling, {}, ['b']);
  });

  it('adds a child to a root, which has no siblings', () => {
    expect(kids(pure(MAP, addSibling, { id: 'root' }).doc).root).toEqual([
      'a',
      'b',
      'c',
      'n1',
    ]);
  });
});

describe('indent and outdent', () => {
  it('indent puts a node at the end of the children of the one before it', () => {
    const r = pure(MAP, indent, { id: 'b' });
    expect(kids(r.doc).root).toEqual(['a', 'c']);
    expect(kids(r.doc).a).toEqual(['a1', 'a2', 'b']);
    // Its subtree came with it.
    expect(kids(r.doc).b).toEqual(['b1']);
    undoable(MAP, indent, {}, ['b']);
  });

  it('indent does nothing for a first child or a root', () => {
    for (const id of ['a', 'a1', 'root'])
      expect(indent(contextOf(MAP), { id }).ops).toEqual([]);
  });

  it('outdent puts a node just after its parent, one level up', () => {
    const r = pure(MAP, outdent, { id: 'a1' });
    expect(kids(r.doc).root).toEqual(['a', 'a1', 'b', 'c']);
    expect(kids(r.doc).a).toEqual(['a2']);
    undoable(MAP, outdent, {}, ['a1']);
  });

  it('outdent does nothing for a child of a root or a root', () => {
    for (const id of ['a', 'root'])
      expect(outdent(contextOf(MAP), { id }).ops).toEqual([]);
  });

  it('indent then outdent puts the document back', () => {
    const once = pure(MAP, indent, { id: 'c' }).doc;
    expect(kids(pure(once, outdent, { id: 'c' }).doc)).toEqual(kids(MAP));
  });
});

describe('moveSibling', () => {
  it('moves a node one place among its siblings', () => {
    expect(
      kids(pure(MAP, moveSibling, { id: 'a2', dir: 'before' }).doc).a
    ).toEqual(['a2', 'a1']);
    expect(
      kids(pure(MAP, moveSibling, { id: 'a', dir: 'after' }).doc).root
    ).toEqual(['b', 'a', 'c']);
    undoable(MAP, moveSibling, { dir: 'after' }, ['b']);
  });

  it('does nothing past either end', () => {
    expect(moveSibling(contextOf(MAP), { id: 'a', dir: 'before' }).ops).toEqual(
      []
    );
    expect(moveSibling(contextOf(MAP), { id: 'c', dir: 'after' }).ops).toEqual(
      []
    );
  });

  it('with boxes, follows the picture: up is the sibling drawn above', () => {
    // On the left of the root, the branches go up from the bottom: c is
    // drawn above b, so moving b up passes c, the next in the document.
    const boxes = {
      root: { x: 0, y: 0, w: 100, h: 40 },
      b: { x: -200, y: 60, w: 80, h: 30 },
      c: { x: -200, y: -60, w: 80, h: 30 },
      a: { x: 200, y: 0, w: 80, h: 30 },
    };
    const r = pure(MAP, moveSibling, { id: 'b', dir: 'before', boxes });
    expect(kids(r.doc).root).toEqual(['a', 'c', 'b']);
  });
});

describe('moveUnder', () => {
  it('moves a subtree under another node, at a place among its children', () => {
    const r = pure(MAP, moveUnder, { id: 'b', under: 'a', at: 1 });
    expect(kids(r.doc).a).toEqual(['a1', 'b', 'a2']);
    expect(kids(r.doc).b).toEqual(['b1']);
    expect(r.select).toEqual(['b']);
    undoable(MAP, moveUnder, { id: 'b', under: 'a', at: 0 });
  });

  it('goes last without a place, and first with 0', () => {
    expect(kids(pure(MAP, moveUnder, { id: 'c', under: 'b' }).doc).b).toEqual([
      'b1',
      'c',
    ]);
    expect(
      kids(pure(MAP, moveUnder, { id: 'c', under: 'b', at: 0 }).doc).b
    ).toEqual(['c', 'b1']);
  });

  it('reorders among the same parent', () => {
    expect(
      kids(pure(MAP, moveUnder, { id: 'a1', under: 'a', at: 1 }).doc).a
    ).toEqual(['a2', 'a1']);
  });

  it('refuses to make a cycle, and does nothing where it is already', () => {
    const ctx = contextOf(MAP);
    expect(moveUnder(ctx, { id: 'a', under: 'a1' }).ops).toEqual([]);
    expect(moveUnder(ctx, { id: 'a', under: 'a' }).ops).toEqual([]);
    expect(moveUnder(ctx, { id: 'root', under: 'b1' }).ops).toEqual([]);
    expect(moveUnder(ctx, { id: 'a2', under: 'a' }).ops).toEqual([]);
  });

  it('leaves a second parent alone, and moves only the tree line', () => {
    const two = {
      ...MAP,
      edges: [...MAP.edges, { id: 'extra', from: 'c', to: 'b1' }],
    };
    const r = pure(two, moveUnder, { id: 'b1', under: 'a' });
    expect(r.doc.edges.find(e => e.id === 'extra')).toEqual({
      id: 'extra',
      from: 'c',
      to: 'b1',
    });
    expect(r.doc.edges.find(e => e.id === 'bb1')?.from).toBe('a');
  });

  it('gives a root a line', () => {
    const forest = doc({
      kind: 'mindmap',
      nodes: [
        { id: 'r', label: 'R' },
        { id: 's', label: 'S' },
      ],
    });
    const r = pure(forest, moveUnder, { id: 's', under: 'r' });
    expect(r.doc.edges).toEqual([
      { id: 'e1', from: 'r', to: 's', toHead: 'none' },
    ]);
  });

  it('leaves a locked node where it is', () => {
    const locked = {
      ...MAP,
      nodes: MAP.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    };
    expect(moveUnder(contextOf(locked), { id: 'c', under: 'a' }).ops).toEqual(
      []
    );
  });

  it('works on a store with no session, named for both nodes', () => {
    const store = createDiagramStore({ doc: MAP });
    const out = store.run(moveUnder, { id: 'c', under: 'b' });
    expect(out).toMatchObject({ ok: true, changed: true });
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'moveUnder',
      ids: ['c', 'b'],
      names: ['C', 'B'],
    });
  });
});

describe('setCollapsed on a tree', () => {
  it('folds and unfolds a node with children, as one step each', () => {
    const folded = undoable(MAP, setCollapsed, {}, ['a']).doc;
    expect(folded.nodes.find(n => n.id === 'a')?.collapsed).toBe(true);
    const open = pure(folded, setCollapsed, { ids: ['a'] }).doc;
    expect(open.nodes.find(n => n.id === 'a')).toEqual({
      id: 'a',
      label: 'A',
    });
  });

  it('leaves a leaf alone', () => {
    expect(setCollapsed(contextOf(MAP), { ids: ['a1'] }).ops).toEqual([]);
  });
});

function contextOf(d: DiagramDoc) {
  return {
    doc: d,
    selection: [],
    entered: null,
    row: null,
    newId: () => 'x',
    policy: {},
    ignorePolicy: false,
  };
}
