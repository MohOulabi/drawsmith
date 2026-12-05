import type {
  DiagramDoc,
  EdgePath,
  Geometry,
  Id,
  Kind,
  Point,
  Rect,
} from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import {
  readingOrder,
  type WalkMove,
  type WalkPlaces,
  walkSelection,
} from './walk';

/* Two rows: a and b, then a drawn frame F holding c and d; below, e and a
   group U that is not drawn, holding u1 and u2. h is hidden. */
const DOC: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'F', label: 'F' },
    { id: 'U', frame: false },
  ],
  nodes: [
    { id: 'a', x: 0, y: 0, locked: true },
    { id: 'b', x: 200, y: 0 },
    { id: 'c', x: 400, y: 0, group: 'F' },
    { id: 'd', x: 600, y: 0, group: 'F' },
    { id: 'e', x: 0, y: 200 },
    { id: 'u1', x: 200, y: 200, group: 'U' },
    { id: 'u2', x: 400, y: 200, group: 'U' },
    { id: 'h', x: 0, y: 400, hidden: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'cd', from: 'c', to: 'd' },
    { id: 'eu', from: 'e', to: 'u1' },
    { id: 'uu', from: 'u1', to: 'u2' },
    { id: 'ah', from: 'a', to: 'h' },
  ],
};

const W = 100;
const H = 50;

function line(id: Id, from: Rect, to: Rect): EdgePath {
  const a: Point = { x: from.x + from.w, y: from.y + from.h / 2 };
  const b: Point = { x: to.x, y: to.y + to.h / 2 };
  return { id, points: [a, b] } as EdgePath;
}

/** Where `doc` is drawn: each visible node a 100 by 50 box at its place,
 *  drawn frames round their members with room for a title, and each
 *  visible edge a straight line between its ends. */
function placesOf(doc: DiagramDoc): WalkPlaces {
  const boxes = new Map<Id, Rect>();
  const nodes = doc.nodes
    .filter(n => !n.hidden)
    .map(n => ({ id: n.id, x: n.x ?? 0, y: n.y ?? 0, w: W, h: H }));
  for (const b of nodes) boxes.set(b.id, b);
  const groups: Rect[] = [];
  for (const g of doc.groups ?? []) {
    const inside = nodes.filter(
      b => doc.nodes.find(n => n.id === b.id)?.group === g.id
    );
    const x = Math.min(...inside.map(b => b.x)) - 20;
    const y = Math.min(...inside.map(b => b.y)) - 40;
    const box = {
      x,
      y,
      w: Math.max(...inside.map(b => b.x + b.w)) + 20 - x,
      h: Math.max(...inside.map(b => b.y + b.h)) + 20 - y,
    };
    boxes.set(g.id, box);
    if (g.frame !== false) groups.push({ id: g.id, ...box } as Rect);
  }
  const edges = doc.edges.flatMap(e => {
    const from = boxes.get(e.from);
    const to = boxes.get(e.to);
    return from && to && !e.hidden ? [line(e.id, from, to)] : [];
  });
  const geometry = {
    nodes,
    groups,
    edges,
    bounds: { x: 0, y: 0, w: 0, h: 0 },
  } as unknown as Geometry;
  return { geometry, box: id => boxes.get(id) };
}

const PLACES = placesOf(DOC);

/** Walks from `selection` (the walk at its last element) by `moves`,
 *  giving each selection reached. */
function walk(
  selection: Id[],
  moves: (WalkMove | `+${WalkMove}`)[],
  doc: DiagramDoc = DOC,
  entered: Id | null = null
): string[] {
  const places = doc === DOC ? PLACES : placesOf(doc);
  const turns = new Map<Id, number>();
  let state = { selection, entered };
  let at: Id | null = null;
  const out: string[] = [];
  for (const m of moves) {
    const extend = m.startsWith('+');
    const move = (extend ? m.slice(1) : m) as WalkMove;
    const next = walkSelection(doc, places, state, at, move, extend, turns);
    if (next) {
      state = { selection: next.selection, entered: next.entered };
      at = next.at;
    }
    out.push(
      `${state.selection.join(' ')}${state.entered ? ` in ${state.entered}` : ''}`
    );
  }
  return out;
}

describe('reading order', () => {
  it('reads rows from the top, each edge after what it leaves', () => {
    expect(readingOrder(DOC, PLACES, null)).toEqual([
      'a',
      'ab',
      'b',
      'bc',
      'F',
      'e',
      'eu',
      'U',
    ]);
    expect(readingOrder(DOC, PLACES, 'F')).toEqual(['c', 'cd', 'd']);
    expect(readingOrder(DOC, PLACES, 'U')).toEqual(['u1', 'uu', 'u2']);
  });

  it('reads a frame where its own box is, not where its members are', () => {
    // A tall frame on the left whose first member sits higher than the
    // node beside the frame's middle still comes first in its row.
    const doc: DiagramDoc = {
      version: 1,
      groups: [{ id: 'T', label: 'T' }],
      nodes: [
        { id: 't1', x: 0, y: 0, group: 'T' },
        { id: 't2', x: 0, y: 300, group: 'T' },
        { id: 'n', x: 300, y: 150 },
      ],
      edges: [],
    };
    expect(readingOrder(doc, placesOf(doc), null)).toEqual(['T', 'n']);
  });

  it('reads a row right to left in a diagram that runs that way', () => {
    const doc: DiagramDoc = { ...DOC, direction: 'RL' };
    expect(readingOrder(doc, placesOf(doc), null)).toEqual([
      'F',
      'b',
      'bc',
      'a',
      'ab',
      'U',
      'e',
      'eu',
    ]);
  });

  it('reads lifelines first and then messages in time order', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'q', shape: 'lifeline', x: 200, y: 0 },
        { id: 'p', shape: 'lifeline', x: 0, y: 0 },
        { id: 'n', x: 100, y: 110 },
      ],
      edges: [
        { id: 'm2', from: 'q', to: 'p', variant: 'message' },
        { id: 'm1', from: 'p', to: 'q', variant: 'message' },
      ],
    };
    const places = placesOf(doc);
    const at = (y: number): Point[] => [
      { x: 50, y },
      { x: 250, y },
    ];
    const edges = [
      { id: 'm2', points: at(200) },
      { id: 'm1', points: at(100) },
    ] as EdgePath[];
    const geometry = { ...places.geometry, edges };
    expect(readingOrder(doc, { ...places, geometry }, null)).toEqual([
      'p',
      'q',
      'm1',
      'n',
      'm2',
    ]);
  });

  it('reads a mind map from its root, each branch line before its topic', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'y', x: 400, y: 0 },
        { id: 'r', x: 200, y: 100 },
        { id: 'x', x: 0, y: 200 },
        { id: 'x1', x: 0, y: 300 },
      ],
      edges: [
        { id: 'rx', from: 'r', to: 'x' },
        { id: 'ry', from: 'r', to: 'y' },
        { id: 'xx', from: 'x', to: 'x1' },
      ],
    };
    expect(readingOrder(doc, placesOf(doc), null)).toEqual([
      'r',
      'rx',
      'x',
      'xx',
      'x1',
      'ry',
      'y',
    ]);
  });
});

/* A free canvas with a shape f and a mind map region holding the same
   tree as above, with a line from f to one of its topics. */
const MAP_REGION: DiagramDoc = {
  version: 1,
  kind: 'free',
  groups: [{ id: 'map', frame: false, layout: { name: 'radial' } }],
  nodes: [
    { id: 'f', x: 0, y: -200 },
    { id: 'y', x: 400, y: 0, group: 'map' },
    { id: 'r', x: 200, y: 100, group: 'map' },
    { id: 'x', x: 0, y: 200, group: 'map' },
    { id: 'x1', x: 0, y: 300, group: 'map' },
  ],
  edges: [
    { id: 'fx', from: 'f', to: 'x' },
    { id: 'rx', from: 'r', to: 'x' },
    { id: 'ry', from: 'r', to: 'y' },
    { id: 'xx', from: 'x', to: 'x1' },
  ],
};

describe('walking a mind map region', () => {
  it('reads the region as a tree from its root, as a whole map is read', () => {
    expect(readingOrder(MAP_REGION, placesOf(MAP_REGION), 'map')).toEqual([
      'r',
      'rx',
      'x',
      'xx',
      'x1',
      'ry',
      'y',
    ]);
  });

  it('reads the canvas round it in rows', () => {
    expect(readingOrder(MAP_REGION, placesOf(MAP_REGION), null)).toEqual([
      'f',
      'fx',
      'map',
    ]);
  });

  it('steps through the tree inside the region', () => {
    expect(
      walk(['map'], ['inside', 'next', 'next', 'next', 'next'], MAP_REGION)
    ).toEqual(['r in map', 'rx in map', 'x in map', 'xx in map', 'x1 in map']);
  });

  it('moves by the tree with the arrows, not by a line from outside', () => {
    // x's parent is r, to its right; the line from f is not a branch.
    expect(walk(['x'], ['right', 'left'], MAP_REGION)).toEqual([
      'r in map',
      'x in map',
    ]);
  });

  it('steps out from a topic to the region, then to the canvas', () => {
    expect(walk(['x1'], ['outside', 'outside'], MAP_REGION)).toEqual([
      'map',
      '',
    ]);
  });
});

describe('walking the selection', () => {
  it('starts from nothing at the first element, or the last going back', () => {
    expect(walk([], ['next'])).toEqual(['a']);
    expect(walk([], ['previous'])).toEqual(['U']);
    expect(walk([], ['left'])).toEqual(['a']);
    expect(walk([], ['outside'])).toEqual(['']);
  });

  it('steps through the top level with a frame and a group as one', () => {
    expect(
      walk(['a'], ['next', 'next', 'next', 'next', 'next', 'next', 'next'])
    ).toEqual(['ab', 'b', 'bc', 'F', 'e', 'eu', 'U']);
    expect(walk(['U'], ['next'])).toEqual(['a']);
    expect(walk(['a'], ['previous'])).toEqual(['U']);
  });

  it('goes into a frame and out of it as a click selects', () => {
    expect(walk(['F'], ['inside', 'next', 'next', 'next', 'outside'])).toEqual([
      'c',
      'cd',
      'd',
      'c',
      'F',
    ]);
  });

  it('enters a group that is not drawn and leaves it', () => {
    expect(walk(['U'], ['inside', 'next', 'next', 'outside'])).toEqual([
      'u1 in U',
      'uu in U',
      'u2 in U',
      'U',
    ]);
  });

  it('does not go inside a node, nor out of the top level', () => {
    expect(walk(['b'], ['inside', 'outside'])).toEqual(['b', 'b']);
  });

  it('goes to the nearest element in a direction', () => {
    expect(walk(['a'], ['down'])).toEqual(['e']);
    expect(walk(['e'], ['up'])).toEqual(['a']);
    expect(walk(['b'], ['left'])).toEqual(['ab']);
    expect(walk(['e'], ['right', 'right'])).toEqual(['eu', 'U']);
    expect(walk(['a'], ['left', 'up'])).toEqual(['a', 'a']);
  });

  it('stays in the frame when walking by direction inside it', () => {
    expect(walk(['c'], ['left', 'right', 'right', 'right'])).toEqual([
      'c',
      'cd',
      'd',
      'd',
    ]);
  });

  it('follows edges out, then in, the next one each time', () => {
    expect(walk(['b'], ['edge'])).toEqual(['c']);
    const turns = new Map<Id, number>();
    const state = { selection: ['b'], entered: null };
    const go = () =>
      walkSelection(DOC, PLACES, state, 'b', 'edge', false, turns)?.at;
    expect([go(), go(), go()]).toEqual(['c', 'a', 'c']);
  });

  it('follows an edge to its end, and into a group as a click selects', () => {
    expect(walk(['bc'], ['edge'])).toEqual(['c']);
    expect(walk(['e'], ['edge'])).toEqual(['U']);
    expect(walk(['u1'], ['edge'], DOC, 'U')).toEqual(['u2 in U']);
  });

  it('adds the next element to the selection, and walks on from it', () => {
    expect(walk(['a'], ['+next', '+next', 'next'])).toEqual([
      'a ab',
      'a ab b',
      'bc',
    ]);
    expect(walk(['b'], ['+previous', '+previous'])).toEqual(['b ab', 'b ab a']);
  });

  it('reaches locked elements and never hidden ones', () => {
    const reached = new Set(
      walk(
        [],
        Array.from({ length: 20 }, () => 'next' as const)
      )
    );
    expect(reached.has('a')).toBe(true);
    expect([...reached].some(s => s.includes('h'))).toBe(false);
    expect(walk(['a'], ['edge'])).toEqual(['b']);
  });

  it('skips the members of a collapsed frame', () => {
    const doc: DiagramDoc = {
      ...DOC,
      groups: [
        { id: 'F', label: 'F', collapsed: true },
        { id: 'U', frame: false },
      ],
    };
    const places = placesOf(doc);
    // A collapsed frame is drawn as a box, its members are not.
    const geometry = {
      ...places.geometry,
      nodes: places.geometry.nodes.filter(b => b.id !== 'c' && b.id !== 'd'),
      edges: places.geometry.edges.filter(e => e.id !== 'cd' && e.id !== 'bc'),
    };
    const p = { ...places, geometry };
    const state = { selection: ['F'], entered: null };
    expect(
      walkSelection(doc, p, state, 'F', 'inside', false, new Map())
    ).toBeNull();
  });
});

describe('walking a kind that says its order and where an arrow goes', () => {
  const kind = {
    name: 'custom:rows',
    layout: 'layered',
    editing: {
      order: (doc: DiagramDoc) => doc.nodes.map(n => n.id).reverse(),
      // Up always goes to the first node, wherever it is drawn.
      walk: (unit: { nodes: readonly { id: Id }[] }, _from: Id, way: string) =>
        way === 'up' ? unit.nodes[0]?.id : undefined,
    },
  } as unknown as Kind;
  const host = { kinds: [kind] };
  const ROWS: DiagramDoc = {
    version: 1,
    kind: 'custom:rows',
    nodes: [
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 200, y: 0 },
      { id: 'c', x: 400, y: 0 },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b' }],
  };
  const places = placesOf(ROWS);
  const go = (from: Id, move: WalkMove) =>
    walkSelection(
      ROWS,
      places,
      { selection: [from], entered: null },
      from,
      move,
      false,
      new Map(),
      host
    )?.selection;

  it('reads its things in the order the kind gives, the rest after', () => {
    expect(readingOrder(ROWS, places, null, host)).toEqual([
      'c',
      'b',
      'a',
      'ab',
    ]);
    expect(readingOrder(ROWS, places, null)).toEqual(['a', 'ab', 'b', 'c']);
  });

  it('goes where the kind says, and to the nearest where it says nothing', () => {
    expect(go('c', 'up')).toEqual(['a']);
    expect(go('c', 'left')).toEqual(['b']);
    expect(go('c', 'next')).toEqual(['b']);
  });
});
