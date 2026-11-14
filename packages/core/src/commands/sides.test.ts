import { describe, expect, it } from 'vitest';
import { validDoc } from '../coerce/test-docs';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import { createDiagramStore } from '../store/store';
import { contextFor } from './model';
import {
  bringForward,
  bringToFront,
  sendBackward,
  sendToBack,
} from './structure';
import { doc, pure, undoable } from './test-commands';
import type { Command } from './types';

/* The arrange commands with the lines in the stack: nodes move within
   their side, and a press that finds them at the edge takes them across. */

type Arrange = Command<{ ids?: readonly Id[] }>;

/* At the top: backdrops x and y, ordinary a, b and c, with an edge. An
   undrawn group g holds m; a frame f holds p, the backdrop r and q; h is
   hidden. */
const D: DiagramDoc = doc({
  nodes: [
    { id: 'x', backdrop: true },
    { id: 'a' },
    { id: 'b' },
    { id: 'y', backdrop: true },
    { id: 'c' },
    { id: 'm', group: 'g' },
    { id: 'p', group: 'f' },
    { id: 'r', group: 'f', backdrop: true },
    { id: 'q', group: 'f' },
    { id: 'h', hidden: true },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
  groups: [
    { id: 'g', frame: false },
    { id: 'f', label: 'Frame' },
  ],
});

/** The nodes in order, a backdrop marked with `*`. */
const order = (d: DiagramDoc) =>
  d.nodes.map(n => `${n.id}${n.backdrop ? '*' : ''}`).join(' ');

const run = (d: DiagramDoc, c: Arrange, ids: Id[]) => pure(d, c, { ids }).doc;

describe('within a side', () => {
  it('sendBackward passes the ordinary node behind, not the backdrops', () => {
    // c is behind b among ordinary nodes; y is a backdrop between them.
    expect(order(run(D, sendBackward, ['c']))).toBe('x* a c y* b m p r* q h');
  });

  it('bringForward passes the ordinary node in front', () => {
    expect(order(run(D, bringForward, ['a']))).toBe('x* b a y* c m p r* q h');
  });

  it('a backdrop steps among the backdrops of its layer only', () => {
    expect(order(run(D, sendBackward, ['y']))).toBe('y* a b x* c m p r* q h');
    expect(order(run(D, bringForward, ['x']))).toBe('y* a b x* c m p r* q h');
  });

  it('sendToBack and bringToFront go to the edge of the side', () => {
    expect(order(run(D, sendToBack, ['c']))).toBe('x* c a y* b m p r* q h');
    expect(order(run(D, bringToFront, ['x']))).toBe('y* a b x* c m p r* q h');
  });
});

describe('crossing the lines', () => {
  /* Only ordinary nodes at the top, a the rearmost. */
  const PLAIN = doc({
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    edges: [{ id: 'ab', from: 'a', to: 'b' }],
  });

  it('sendBackward on the rearmost ordinary node makes it the front backdrop', () => {
    expect(order(run(PLAIN, sendBackward, ['a']))).toBe('a* b c');
    // With backdrops at its level, it goes in front of them.
    expect(order(run(D, sendBackward, ['a']))).toBe('x* b y* a* c m p r* q h');
  });

  it('bringForward on the front backdrop makes it the rearmost ordinary node', () => {
    expect(order(run(D, bringForward, ['y']))).toBe('x* y a b c m p r* q h');
  });

  it('sendToBack sends to the back of the side, then behind the lines as the rearmost backdrop', () => {
    const back = run(D, sendToBack, ['b']);
    expect(order(back)).toBe('x* b a y* c m p r* q h');
    expect(order(run(back, sendToBack, ['b']))).toBe('b* x* a y* c m p r* q h');
  });

  it('sendToBack on the rearmost backdrop does nothing', () => {
    expect(pure(D, sendToBack, { ids: ['x'] }).ops).toEqual([]);
    expect(pure(D, sendBackward, { ids: ['x'] }).ops).toEqual([]);
  });

  it('bringToFront brings to the front of the backdrops, then in front of the lines as the front ordinary node', () => {
    const front = run(D, bringToFront, ['x']);
    expect(order(front)).toBe('y* a b x* c m p r* q h');
    // In front of the last ordinary node drawn; the hidden h stays last.
    expect(order(run(front, bringToFront, ['x']))).toBe(
      'y* a b c m p r* q x h'
    );
  });

  it('bringToFront on the front ordinary node does nothing', () => {
    const top = doc({ nodes: [{ id: 'a' }, { id: 'b' }] });
    expect(pure(top, bringToFront, { ids: ['b'] }).ops).toEqual([]);
    expect(pure(top, bringForward, { ids: ['b'] }).ops).toEqual([]);
  });

  it('a block crosses only when all of it is at the edge', () => {
    const three = doc({ nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] });
    // a is at the back but c is not: the block steps first, c passing b.
    expect(order(run(three, sendBackward, ['a', 'c']))).toBe('a c b');
    expect(
      order(run(run(three, sendBackward, ['a', 'c']), sendBackward, ['a', 'c']))
    ).toBe('a* c* b');
  });

  it('a member of a frame lands in front of its own layer’s backdrops', () => {
    // p is not the rearmost ordinary node: b, a and c are behind it.
    const back = run(D, sendToBack, ['p']);
    expect(order(back)).toBe('x* p a y* b c m r* q h');
    expect(order(run(back, sendBackward, ['p']))).toBe(
      'x* a y* b c m r* p* q h'
    );
  });

  it('an undrawn group stands for its nodes', () => {
    const back = run(D, sendToBack, ['g']);
    expect(order(back)).toBe('x* m a y* b c p r* q h');
    expect(order(run(back, sendToBack, ['g']))).toBe('x* m* a y* b c p r* q h');
  });

  it('a frame moves what it holds, which never crosses', () => {
    const back = run(D, sendToBack, ['f']);
    expect(order(back)).toBe('x* p q y* a b c r* m h');
    const again = pure(back, sendToBack, { ids: ['f'] });
    expect(again.doc.nodes.filter(n => n.backdrop).length).toBe(3);
  });

  it('a hidden node never keeps a node from the edge, and never crosses', () => {
    const hid = doc({
      nodes: [{ id: 'h', hidden: true }, { id: 'a' }, { id: 'b' }],
    });
    expect(order(run(hid, sendBackward, ['a']))).toBe('h a* b');
    expect(pure(hid, sendToBack, { ids: ['h'] }).ops).toEqual([]);
  });

  it('a locked node crosses: paint order is not a move', () => {
    const locked = doc({ nodes: [{ id: 'a', locked: true }, { id: 'b' }] });
    expect(order(run(locked, sendBackward, ['a']))).toBe('a* b');
  });

  it('a mixed selection moves each side on its own', () => {
    // y steps back past x, and a, the rearmost ordinary node, crosses to
    // the front of the backdrops.
    expect(order(run(D, sendBackward, ['a', 'y']))).toBe(
      'y* b x* a* c m p r* q h'
    );
  });

  it('edges and groups move as they always have', () => {
    const e = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'b', to: 'a' },
      ],
    });
    expect(run(e, sendBackward, ['e2']).edges.map(x => x.id)).toEqual([
      'e2',
      'e1',
    ]);
    expect(pure(e, sendBackward, { ids: ['e1'] }).ops).toEqual([]);
  });

  it('changes nothing in a sequence diagram', () => {
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline' },
        { id: 'n', shape: 'note' },
      ],
    });
    expect(pure(seq, sendBackward, { ids: ['p'] }).ops).toEqual([]);
    expect(order(run(seq, sendBackward, ['n']))).toBe('n p');
    expect(order(run(seq, sendToBack, ['n']))).toBe('n p');
    expect(run(seq, sendToBack, ['n']).nodes.some(n => n.backdrop)).toBe(false);
  });

  it('each press is one undo step', () => {
    undoable(D, sendBackward, {}, ['a']);
    undoable(D, bringForward, {}, ['y']);
    undoable(D, sendToBack, {}, ['x', 'a']);
  });
});

describe('history', () => {
  const step = (d: DiagramDoc, name: string, c: Arrange, ids: Id[]) => {
    const store = createDiagramStore({ doc: d });
    store.select(ids);
    store.run(c, {}, { command: name });
    return store.getState().history.undo[0]?.name;
  };

  it('a crossing says which way it went', () => {
    expect(step(D, 'sendBackward', sendBackward, ['a'])?.value).toBe(true);
    expect(step(D, 'bringForward', bringForward, ['y'])?.value).toBe(false);
    expect(step(D, 'sendToBack', sendToBack, ['c'])?.value).toBeUndefined();
  });
});

/** Every press of `c` on `ids` while it changes the document, up to `k`. */
function presses(d: DiagramDoc, c: Arrange, ids: Id[], k: number) {
  let now = d;
  let n = 0;
  for (; n < k; n++) {
    const r = pure(now, c, { ids });
    if (r.ops.length === 0) break;
    now = r.doc;
  }
  return { doc: now, n };
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A document of nodes on both sides, at the top and in one frame, in
 *  random order but with every backdrop before every ordinary node in
 *  `nodes`, as nodes sent behind the lines and brought back are left. */
function arranged(rand: () => number): DiagramDoc {
  const behind = [];
  const plain = [];
  for (const group of [undefined, 'f']) {
    const n = 1 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const node = { id: `${group ?? 't'}${i}`, ...(group ? { group } : {}) };
      if (rand() < 0.4) behind.push({ ...node, backdrop: true });
      else plain.push(node);
    }
  }
  const shuffle = <T>(l: T[]) => {
    for (let i = l.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [l[i], l[j]] = [l[j] as T, l[i] as T];
    }
    return l;
  };
  return doc({
    nodes: [...shuffle(behind), ...shuffle(plain)],
    groups: [{ id: 'f', label: 'F' }],
  });
}

/** What a reader sees of the order: the ordinary nodes in paint order,
 *  and the backdrops of each layer in paint order. */
function picture(d: DiagramDoc): string {
  const layer = (id: string) =>
    d.nodes.find(n => n.id === id)?.group === undefined ? 't' : 'f';
  const plain = d.nodes.filter(n => !n.backdrop).map(n => n.id);
  const back = (l: string) =>
    d.nodes.filter(n => n.backdrop && layer(n.id) === l).map(n => n.id);
  return JSON.stringify([plain, back('t'), back('f')]);
}

describe('the mirror', () => {
  it('a run of sendBackward and as many bringForward give the document back', () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 300; i++) {
      const d = arranged(rand);
      const id = d.nodes[Math.floor(rand() * d.nodes.length)]?.id as Id;
      const k = 1 + Math.floor(rand() * 8);
      const back = presses(d, sendBackward, [id], k);
      const again = presses(back.doc, bringForward, [id], back.n);
      expect(again.n).toBe(back.n);
      expect(JSON.stringify(again.doc)).toBe(JSON.stringify(d));
    }
  });

  it('gives back the picture whatever the order of `nodes`', () => {
    const rand = mulberry32(8);
    for (let i = 0; i < 300; i++) {
      const base = arranged(rand);
      // Any order at all.
      const d = { ...base, nodes: [...base.nodes].sort(() => rand() - 0.5) };
      const id = d.nodes[Math.floor(rand() * d.nodes.length)]?.id as Id;
      const k = 1 + Math.floor(rand() * 8);
      const back = presses(d, sendBackward, [id], k);
      const again = presses(back.doc, bringForward, [id], back.n);
      expect(again.n).toBe(back.n);
      expect(picture(again.doc)).toBe(picture(d));
    }
  });
});

describe('over random documents', () => {
  /** A document with its lists sorted by id and the backdrop field gone:
   *  what the arrange commands must leave alone. */
  const rest = (d: DiagramDoc): string => {
    const byId = <T extends { id: Id }>(l: readonly T[] = []) =>
      [...l].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return JSON.stringify({
      ...d,
      nodes: byId(d.nodes).map(({ backdrop: _b, ...n }) => n),
      edges: byId(d.edges),
      groups: byId(d.groups),
    });
  };

  it('change only the order of the lists and the backdrop field of nodes', () => {
    const rand = mulberry32(11);
    const commands: Arrange[] = [
      sendBackward,
      bringForward,
      sendToBack,
      bringToFront,
    ];
    for (let i = 0; i < 300; i++) {
      const d = validDoc(rand, 12, { backdrops: true });
      const all = [...d.nodes, ...d.edges, ...(d.groups ?? [])].map(e => e.id);
      const ids = all.filter(() => rand() < 0.3);
      for (const c of commands) {
        const r = c(contextFor(d), { ids });
        const out = applyOps(d, r.ops);
        if (!out.ok) throw new Error('refused');
        expect(rest(out.doc)).toBe(rest(d));
        for (const op of r.ops)
          if (op.op === 'update')
            expect(
              d.nodes.some(n => n.id === op.id),
              JSON.stringify(op)
            ).toBe(true);
      }
    }
  });
});

describe('a step by what overlaps', () => {
  /* a, b and c overlap one another; d lies apart from them; x is a backdrop
     under a. */
  const LAID = doc({
    nodes: [
      { id: 'x', x: 0, y: 0, w: 200, h: 200, backdrop: true },
      { id: 'a', x: 10, y: 10, w: 100, h: 50 },
      { id: 'd', x: 600, y: 0, w: 100, h: 50 },
      { id: 'b', x: 40, y: 20, w: 100, h: 50 },
      { id: 'c', x: 60, y: 30, w: 100, h: 50 },
    ],
  });

  it('passes the nearest element it overlaps, and nothing apart from it', () => {
    // a passes d, which it does not overlap, and stops just after b.
    expect(order(run(LAID, bringForward, ['a']))).toBe('x* d b a c');
    expect(order(run(LAID, sendBackward, ['c']))).toBe('x* a d c b');
  });

  it('is at the edge with nothing overlapping that way, and crosses then', () => {
    // a is behind everything it overlaps: one press sends it behind.
    expect(order(run(LAID, sendBackward, ['a']))).toBe('x* a* d b c');
    // d overlaps nothing: at the front and at the back at once.
    expect(pure(LAID, bringForward, { ids: ['d'] }).ops).toEqual([]);
    expect(order(run(LAID, sendBackward, ['d']))).toBe('x* a d* b c');
  });

  it('takes the boxes the view gives over the document’s', () => {
    // Drawn over c, d is passed by c; b, drawn far off, is not.
    const boxes = {
      d: { x: 70, y: 40, w: 100, h: 50 },
      b: { x: 900, y: 900, w: 100, h: 50 },
    };
    const r = pure(LAID, sendBackward, { ids: ['c'], boxes });
    expect(order(r.doc)).toBe('x* a c d b');
  });

  it('steps lines among lines by the boxes of their paths', () => {
    const lines = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'b', to: 'a' },
      ],
    });
    const boxes = {
      e1: { x: 0, y: 0, w: 100, h: 10 },
      e2: { x: 500, y: 0, w: 100, h: 10 },
      e3: { x: 50, y: 0, w: 100, h: 10 },
    };
    const r = pure(lines, bringForward, { ids: ['e1'], boxes });
    expect(r.doc.edges.map(e => e.id)).toEqual(['e2', 'e3', 'e1']);
    expect(pure(lines, bringForward, { ids: ['e2'], boxes }).ops).toEqual([]);
  });

  /** What a reader sees: for each pair of drawn nodes that overlap, which
   *  is painted above, and which side of the lines each node is on. */
  function seen(d: DiagramDoc): string {
    const box = (id: string) =>
      d.nodes.find(n => n.id === id) as Required<
        Pick<DiagramDoc['nodes'][number], 'x' | 'y' | 'w' | 'h'>
      >;
    const meets = (a: string, b: string) => {
      const p = box(a);
      const q = box(b);
      return (
        p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h
      );
    };
    const rank = (id: string) => {
      const n = d.nodes.find(m => m.id === id);
      return (n?.backdrop ? 0 : d.nodes.length) + d.nodes.indexOf(n as never);
    };
    const out: string[] = [];
    const ids = d.nodes.map(n => n.id).sort();
    for (const n of ids)
      out.push(`${n}${d.nodes.find(m => m.id === n)?.backdrop ? '*' : ''}`);
    for (const a of ids)
      for (const b of ids)
        if (a < b && meets(a, b))
          out.push(`${a}${rank(a) < rank(b) ? '<' : '>'}${b}`);
    return out.join(' ');
  }

  it('a run one way and as many back give the same picture', () => {
    const rand = mulberry32(21);
    for (let i = 0; i < 300; i++) {
      const n = 3 + Math.floor(rand() * 6);
      const nodes = Array.from({ length: n }, (_, k) => ({
        id: `n${k}`,
        x: Math.floor(rand() * 300),
        y: Math.floor(rand() * 300),
        w: 60 + Math.floor(rand() * 100),
        h: 40 + Math.floor(rand() * 60),
        ...(rand() < 0.3 ? { backdrop: true } : {}),
      }));
      const d = doc({
        nodes: [
          ...nodes.filter(m => m.backdrop),
          ...nodes.filter(m => !m.backdrop),
        ],
      });
      const id = d.nodes[Math.floor(rand() * d.nodes.length)]?.id as Id;
      const k = 1 + Math.floor(rand() * 6);
      const [one, two] =
        rand() < 0.5
          ? [sendBackward, bringForward]
          : [bringForward, sendBackward];
      const there = presses(d, one, [id], k);
      const back = presses(there.doc, two, [id], there.n);
      expect(back.n).toBe(there.n);
      expect(seen(back.doc)).toBe(seen(d));
      // Every press changed what a reader sees.
      let now = d;
      for (let p = 0; p < there.n; p++) {
        const next = pure(now, one, { ids: [id] }).doc;
        expect(seen(next)).not.toBe(seen(now));
        now = next;
      }
    }
  });
});
