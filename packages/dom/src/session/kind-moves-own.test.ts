// @vitest-environment happy-dom
/* A mind map topic taken under the topic the pointer is over, written
   again as a move a host could bring, over the same command, and run over
   the same pointer path as the library's own kind: the move reads nothing
   but what a move is given (`KindContext` and the pointer), and the
   document it leaves must be the one the library's own leaves. A move
   given for a sequence diagram takes the place of the library's own
   too. */

import type {
  DiagramDoc,
  DiagramNode,
  Id,
  Kind,
  Move,
  Point,
  Rect,
} from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

/* A topic taken under the topic the pointer is over, or between two
   siblings when it is in the gap between them. */
const topic: Move = {
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const boxes = ctx.start.boxes;
    const parent = new Map<Id, Id>();
    const children = new Map<Id, Id[]>();
    for (const e of ctx.start.doc.edges) {
      if (e.from === e.to || parent.has(e.to)) continue;
      if (!boxes.has(e.from) || !boxes.has(e.to)) continue;
      let up: Id | undefined = e.from;
      while (up !== undefined && up !== e.to) up = parent.get(up);
      if (up === e.to) continue;
      parent.set(e.to, e.from);
      children.set(e.from, [...(children.get(e.from) ?? []), e.to]);
    }
    const branch = new Set<Id>([id]);
    const queue = [id];
    for (let i = 0; i < queue.length; i++)
      for (const c of children.get(queue[i] as Id) ?? [])
        if (!branch.has(c)) {
          branch.add(c);
          queue.push(c);
        }
    const at = pointer.at;
    const land = (under: Id, turn: number, from: Point, to: Point) => ({
      run: { command: 'moveUnder', args: { id, under, at: turn } },
      into: under,
      line: { from, to },
    });
    for (const [under, all] of children) {
      if (branch.has(under)) continue;
      const kids = all.filter(c => c !== id);
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = boxes.get(kids[i] as Id);
        const b = boxes.get(kids[i + 1] as Id);
        if (!a || !b) continue;
        const [top, bottom] = a.y <= b.y ? [a, b] : [b, a];
        const x0 = Math.min(a.x, b.x);
        const x1 = Math.max(a.x + a.w, b.x + b.w);
        const y0 = top.y + top.h;
        const y1 = bottom.y;
        if (x0 > x1 || y0 > y1) continue;
        if (at.x < x0 || at.x > x1 || at.y < y0 || at.y > y1) continue;
        const y = (y0 + y1) / 2;
        return land(under, i + 1, { x: x0, y }, { x: x1, y });
      }
    }
    const under = ctx.hit(at);
    const box = under === undefined ? undefined : boxes.get(under);
    if (under === undefined || !box || !ctx.node(under) || branch.has(under))
      return null;
    const kids = (children.get(under) ?? []).filter(c => c !== id);
    const last = kids.length
      ? boxes.get(kids[kids.length - 1] as Id)
      : undefined;
    if (last) {
      const y = last.y + last.h + 6;
      return land(
        under,
        kids.length,
        { x: last.x, y },
        { x: last.x + last.w, y }
      );
    }
    const up = parent.get(under);
    const pb = up === undefined ? undefined : boxes.get(up);
    const right = !pb || box.x + box.w / 2 >= pb.x + pb.w / 2;
    const x = right ? box.x + box.w : box.x;
    const y = box.y + box.h / 2;
    return land(under, 0, { x, y }, { x: right ? x + 32 : x - 32, y });
  },
};

const MINDMAP = { name: 'mindmap', editing: { moves: { topic } } } as Kind;

type Path = (editor: EditorSession) => void;

/* The document `doc` is left as after `path`, by today's gesture and by
   the kind's move, each in an editor of its own, with what undoing once
   gives. */
async function both(doc: DiagramDoc, kind: Kind, path: Path) {
  const out: { after: DiagramDoc; steps: number; undone: DiagramDoc }[] = [];
  let loaded: DiagramDoc | undefined;
  for (const ownKinds of [undefined, [kind]]) {
    const { store, editor } = await s.open(doc, ownKinds ? { ownKinds } : {});
    loaded = store.getState().doc;
    path(editor);
    const after = store.getState().doc;
    const steps = store.getState().history.undo.length;
    store.undo();
    out.push({ after, steps, undone: store.getState().doc });
    editor.destroy();
  }
  const [today, move] = out as [(typeof out)[0], (typeof out)[0]];
  return { today, move, loaded: loaded as DiagramDoc };
}

function box(editor: EditorSession, id: string): Rect {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

const LOOP: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Shop', shape: 'lifeline' },
    { id: 'b', label: 'Store', shape: 'lifeline' },
    { id: 'c', label: 'Bank', shape: 'lifeline' },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 1, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'Order' },
    { id: 'm1', from: 'b', to: 'a', variant: 'message', label: 'Poll' },
    { id: 'm2', from: 'a', to: 'b', variant: 'message', label: 'Answer' },
    { id: 'm3', from: 'b', to: 'c', variant: 'message', label: 'Pay' },
    { id: 'm4', from: 'b', to: 'a', variant: 'message', label: 'Ship' },
  ],
};

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'r', label: 'Root' },
    { id: 'a', label: 'Alpha' },
    { id: 'a1', label: 'One' },
    { id: 'a2', label: 'Two' },
    { id: 'b', label: 'Beta' },
    { id: 'b1', label: 'Three' },
  ],
  edges: [
    { id: 'ra', from: 'r', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'r', to: 'b', toHead: 'none' },
    { id: 'bb1', from: 'b', to: 'b1', toHead: 'none' },
  ],
};

describe('a mind map topic taken under another, written as a move', () => {
  const middle = (editor: EditorSession, id: string): Point => {
    const b = box(editor, id);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  };
  const kids = (d: DiagramDoc, id: string) =>
    d.edges.filter(e => e.from === id).map(e => e.to);

  it('goes under the topic the pointer is over, with its branch, as today', async () => {
    const { today, move, loaded } = await both(MAP, MINDMAP, editor =>
      s.drag(editor, middle(editor, 'a'), middle(editor, 'b'))
    );
    expect(kids(today.after, 'b')).toEqual(['b1', 'a']);
    expect(kids(today.after, 'a')).toEqual(['a1', 'a2']);
    expect(move.after).toEqual(today.after);
    expect(move.steps).toBe(1);
    expect(move.undone).toEqual(loaded);
  });

  it('goes between two siblings in the gap between them, as today', async () => {
    const { today, move } = await both(MAP, MINDMAP, editor => {
      const one = box(editor, 'a1');
      const two = box(editor, 'a2');
      s.drag(editor, middle(editor, 'b1'), {
        x: one.x + one.w / 2,
        y: (one.y + one.h + two.y) / 2,
      });
    });
    expect(kids(today.after, 'a')).toEqual(['a1', 'b1', 'a2']);
    expect(move.after).toEqual(today.after);
  });

  it('goes under a topic with no children, as today', async () => {
    const { today, move } = await both(MAP, MINDMAP, editor =>
      s.drag(editor, middle(editor, 'b'), middle(editor, 'a1'))
    );
    expect(kids(today.after, 'a1')).toEqual(['b']);
    expect(move.after).toEqual(today.after);
  });

  it('changes nothing on its own branch or on empty canvas, as today', async () => {
    const own = await both(MAP, MINDMAP, editor =>
      s.drag(editor, middle(editor, 'a'), middle(editor, 'a1'))
    );
    expect(own.today.after).toEqual(own.loaded);
    expect(own.move.after).toEqual(own.loaded);
    const off = await both(MAP, MINDMAP, editor => {
      const from = middle(editor, 'a');
      s.drag(editor, from, { x: from.x, y: from.y - 300 });
    });
    expect(off.move.after).toEqual(off.today.after);
  });
});

describe('a move given for one of the library’s own diagrams', () => {
  it('is what a press runs, before that diagram’s own gesture', async () => {
    // A move that lands nowhere: nothing may change, where today's
    // gesture would have moved the lifeline.
    const nowhere = {
      name: 'sequence',
      editing: {
        moves: {
          lifeline: {
            of: el => (el as DiagramNode).shape === 'lifeline',
            land: () => null,
          } satisfies Move,
        },
      },
    } as Kind;
    const { today, move, loaded } = await both(LOOP, nowhere, editor => {
      const b = box(editor, 'b');
      const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      s.drag(editor, from, { x: from.x + 50, y: from.y + 20 });
    });
    expect(today.after).not.toEqual(loaded);
    expect(move.after).toEqual(loaded);
    expect(move.steps).toBe(0);
  });
});
