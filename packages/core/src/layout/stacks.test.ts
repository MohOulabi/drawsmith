import { describe, expect, it } from 'vitest';

import type { Rect } from '../geometry/types';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { frameInsets } from '../routing/frames';
import { shapeRegistry } from '../shapes/registry';
import { prepare } from './graph';
import { layoutDoc } from './layout-doc';
import { fitFrames } from './positioned';
import { EMPTY_STACK, STACK_GAP, STACKS_APART, seatStacks } from './stacks';
import { estimateText, testSizes } from './test-sizes';
import { stackedBoard, stacksAround } from './test-stacks';

const shapes = shapeRegistry();

/** Node boxes from the document's places, as the positioned path starts,
 *  then the seat. */
function seated(doc: DiagramDoc): Map<Id, Rect> {
  const p = prepare(doc, testSizes(doc, shapes), shapes, []);
  const boxes = new Map<Id, Rect>();
  for (const n of p.nodes) {
    const s = p.nodeSize.get(n.id) as { w: number; h: number };
    boxes.set(n.id, { x: n.x ?? 0, y: n.y ?? 0, w: s.w, h: s.h });
  }
  seatStacks(doc, p, boxes);
  return boxes;
}

function box(boxes: Map<Id, Rect>, id: Id): Rect {
  const b = boxes.get(id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

const titleH = estimateText('To do').h;

describe('seatStacks', () => {
  it('stacks cards down a column in document order, one gap apart', () => {
    const boxes = seated(stackedBoard());
    const [t, , , l] = frameInsets({ w: 0, h: titleH });
    const todo = box(boxes, 'todo');
    const one = box(boxes, 'todo-1');
    const two = box(boxes, 'todo-2');
    const three = box(boxes, 'todo-3');
    expect(one.x).toBe(todo.x + l);
    expect(one.y).toBe(todo.y + t);
    expect(two.y).toBe(one.y + one.h + STACK_GAP);
    expect(three.y).toBe(two.y + two.h + STACK_GAP);
    // A member's own place is ignored.
    expect(three.x).toBe(one.x);
    // Its own gap.
    const done = box(boxes, 'done-1');
    expect(done.y).toBe(box(boxes, 'done').y + t);
  });

  it('stacks columns across, tops level, the board at the origin', () => {
    const boxes = seated(stackedBoard());
    const board = box(boxes, 'board');
    const ids = ['todo', 'doing', 'done', 'later'];
    const cols = ids.map(id => box(boxes, id));
    expect(board.x).toBe(0);
    expect(board.y).toBe(0);
    const [t, , , l] = frameInsets(undefined);
    expect(cols[0]?.x).toBe(l);
    for (let i = 1; i < cols.length; i++) {
      const a = cols[i - 1] as Rect;
      const b = cols[i] as Rect;
      expect(b.x).toBe(a.x + a.w + 32);
      expect(b.y).toBe(t);
    }
  });

  it('skips hidden cards and leaves a backdrop where it is', () => {
    const boxes = seated(stackedBoard());
    expect(boxes.has('doing-2')).toBe(false);
    expect(box(boxes, 'doing-bg')).toMatchObject({ x: -400, y: -200 });
    const one = box(boxes, 'doing-1');
    expect(box(boxes, 'doing-3').y).toBe(one.y + one.h + STACK_GAP);
  });

  it('gives an empty stack a box of its own, as wide as its widest sibling', () => {
    const boxes = seated(stackedBoard());
    const later = box(boxes, 'later');
    const [t, r, b, l] = frameInsets({ w: 0, h: titleH });
    expect(later.h).toBe(t + EMPTY_STACK.h + b);
    expect(later.w).toBe(box(boxes, 'done').w);
    // With no sibling stack, or only empty ones, the empty size.
    const alone: DiagramDoc = {
      version: 1,
      nodes: [],
      edges: [],
      groups: [
        { id: 'row', frame: false, layout: { name: 'stack', axis: 'across' } },
        { id: 'one', label: 'One', group: 'row', layout: { name: 'stack' } },
        { id: 'two', label: 'Two', group: 'row', layout: { name: 'stack' } },
        { id: 'loose', label: 'Loose', layout: { name: 'stack' } },
      ],
    };
    const empty = seated(alone);
    for (const id of ['one', 'two', 'loose'])
      expect(box(empty, id).w).toBe(l + EMPTY_STACK.w + r);
  });

  it('widens a column to its title, cards kept at the start', () => {
    const boxes = seated(stackedBoard());
    const done = box(boxes, 'done');
    const title = estimateText(
      'Done, with a title far wider than any card in it'
    );
    expect(done.w).toBeGreaterThan(240 + 32);
    expect(done.w).toBe(title.w + 32);
    expect(box(boxes, 'done-1').x).toBe(done.x + 16);
  });

  it('runs across right to left in an RL document', () => {
    const ltr = seated(stackedBoard());
    const rtl = seated(stackedBoard('RL'));
    const ids = ['todo', 'doing', 'done', 'later'];
    // The board keeps its box; its columns go the other way.
    expect(box(rtl, 'board')).toEqual(box(ltr, 'board'));
    const xs = ids.map(id => box(rtl, id).x);
    for (let i = 1; i < xs.length; i++)
      expect(xs[i] as number).toBeLessThan(xs[i - 1] as number);
    // The row fills the same room as left to right.
    const board = box(rtl, 'board');
    const first = box(rtl, 'todo');
    expect(first.x + first.w).toBe(board.x + board.w - 16);
    expect(box(rtl, 'later').x).toBe(board.x + 16);
    // Cards still go down their column.
    expect(box(rtl, 'todo-2').y).toBeGreaterThan(box(rtl, 'todo-1').y);
  });

  it('stands a column’s members at its right side in an RL document', () => {
    const ltr = seated(stackedBoard());
    const rtl = seated(stackedBoard('RL'));
    for (const [column, ids] of [
      ['todo', ['todo-1', 'todo-2', 'todo-3']],
      ['done', ['done-1']],
    ] as const) {
      const frame = box(rtl, column);
      // Every column keeps its size.
      expect(frame.w).toBe(box(ltr, column).w);
      expect(frame.h).toBe(box(ltr, column).h);
      for (const id of ids) {
        const b = box(rtl, id);
        expect(b.x + b.w, id).toBe(frame.x + frame.w - 16);
        expect(b.y, id).toBe(box(ltr, id).y);
      }
    }
    // The column whose title is wider than its card leaves the spare room
    // on its left, where the line it reads along ends.
    expect(box(rtl, 'done-1').x).toBeGreaterThan(box(rtl, 'done').x + 16);
  });

  it('starts a row at its right side when its frame is wider', () => {
    const doc: DiagramDoc = {
      version: 1,
      direction: 'RL',
      nodes: [
        { id: 'a', label: 'A', group: 'row' },
        { id: 'b', label: 'B', group: 'row' },
      ],
      edges: [],
      groups: [
        {
          id: 'row',
          label: 'A row whose title is far wider than both its members',
          layout: { name: 'stack', axis: 'across' },
        },
      ],
    };
    const boxes = seated(doc);
    const row = box(boxes, 'row');
    const a = box(boxes, 'a');
    const b = box(boxes, 'b');
    expect(a.x + a.w).toBe(row.x + row.w - 16);
    expect(b.x + b.w).toBe(a.x - STACK_GAP);
    expect(b.x).toBeGreaterThan(row.x + 16);
    const ltr = seated({ ...doc, direction: undefined });
    expect(row).toEqual(box(ltr, 'row'));
  });

  it('gives the frame fitFrames gives round the seated members', () => {
    for (const doc of [
      stackedBoard(),
      stackedBoard('RL'),
      stacksAround(),
      { ...stacksAround(), direction: 'RL' as const },
    ]) {
      const p = prepare(doc, testSizes(doc, shapes), shapes, []);
      const boxes = seated(doc);
      // Fit again from the members alone. The seat's own boxes are given
      // for the empty stack and the one with bounds, which have nothing
      // to fit round or would be drawn at their bounds.
      const members = new Map<Id, Rect>();
      for (const n of p.nodes)
        if (!n.backdrop) members.set(n.id, box(boxes, n.id));
      for (const id of ['later', 'c'])
        if (boxes.has(id)) members.set(id, box(boxes, id));
      const q = {
        ...p,
        nodeGroup: new Map(
          [...p.nodeGroup].filter(([id]) => id !== 'doing-bg')
        ),
      };
      fitFrames(q, members, []);
      for (const g of q.groups)
        expect([g.id, members.get(g.id)]).toEqual([g.id, boxes.get(g.id)]);
    }
  });

  it('stands outermost stacks without bounds in a row from the origin', () => {
    const boxes = seated(stacksAround());
    const a = box(boxes, 'a');
    const b = box(boxes, 'b');
    expect(a).toMatchObject({ x: 0, y: 0 });
    expect(b).toMatchObject({ x: a.x + a.w + STACKS_APART, y: 0 });
    // Bounds say only where a stack stands.
    const c = box(boxes, 'c');
    expect(c).toMatchObject({ x: 1200, y: 40 });
    expect(c.w).toBeGreaterThan(10);
    // A node in no stack keeps its place.
    expect(box(boxes, 'loose')).toMatchObject({ x: 0, y: 400 });
    // A member's gap of its own.
    const a1 = box(boxes, 'a1');
    expect(box(boxes, 'a2').y).toBe(a1.y + a1.h + 8);
  });

  it('moves a plain frame that is a member as one block', () => {
    const boxes = seated(stacksAround());
    const b1 = box(boxes, 'b1');
    const plain = box(boxes, 'plain');
    const p1 = box(boxes, 'p1');
    const p2 = box(boxes, 'p2');
    expect(plain.x).toBe(b1.x + b1.w + STACK_GAP);
    expect(plain.y).toBe(b1.y);
    // What it holds keeps its places relative to each other.
    expect(p2.x - p1.x).toBe(140);
    expect(p2.y - p1.y).toBe(20);
  });

  it('changes nothing in a document with no stack', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a', x: 5, y: 7, group: 'g' }],
      edges: [],
      groups: [{ id: 'g' }],
    };
    const boxes = seated(doc);
    expect([...boxes.keys()]).toEqual(['a']);
    expect(box(boxes, 'a')).toMatchObject({ x: 5, y: 7 });
  });

  it('gives the same boxes every time and changes nothing it is given', () => {
    const doc = stackedBoard();
    const before = JSON.stringify(doc);
    const first = JSON.stringify([...seated(doc)]);
    expect(JSON.stringify([...seated(doc)])).toBe(first);
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('layoutDoc with stacks', () => {
  it('draws a board from positions, every stack seated', async () => {
    const doc = stackedBoard();
    const out = await layoutDoc(doc, testSizes(doc, shapes));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.method).toBe('positions');
    expect(out.notes).toEqual([]);
    const boxes = seated(doc);
    for (const n of out.geometry.nodes)
      expect([n.id, n.x, n.y]).toEqual([
        n.id,
        box(boxes, n.id).x,
        box(boxes, n.id).y,
      ]);
    // The empty column is drawn, the undrawn board is not.
    const frames = out.geometry.groups.map(g => g.id);
    expect(frames).toEqual(['todo', 'doing', 'done', 'later']);
    for (const g of out.geometry.groups)
      expect([g.id, g.x, g.y, g.w, g.h]).toEqual([
        g.id,
        box(boxes, g.id).x,
        box(boxes, g.id).y,
        box(boxes, g.id).w,
        box(boxes, g.id).h,
      ]);
  });

  it('stands a timeline’s and a journey’s title over the board’s start', async () => {
    const texts = [
      'timeline\n  title The history of the web\n  1991 : The first site\n  1995 : JavaScript\n  2008 : Chrome',
      'journey\n  title A day at work\n  section Morning\n    Coffee: 5: Me\n  section Noon\n    Lunch: 3: Me, Sam',
    ];
    for (const text of texts) {
      const read = fromMermaid(text);
      if (read.status !== 'ok') throw new Error(read.status);
      // The undrawn board leaves its room round the parts, so the title
      // stands that far out past the first part, on whichever side it is.
      let out = 0;
      for (const direction of [undefined, 'RL'] as const) {
        const doc: DiagramDoc = { ...read.doc, direction };
        const laid = await layoutDoc(doc, testSizes(doc, shapes));
        if (!laid.ok) throw new Error('not laid out');
        const title = laid.geometry.nodes.find(n => n.id === 'title');
        const parts = laid.geometry.groups;
        if (!title || parts.length === 0) throw new Error('nothing drawn');
        const left = Math.min(...parts.map(g => g.x));
        const right = Math.max(...parts.map(g => g.x + g.w));
        if (direction === 'RL') {
          expect(title.x + title.w - right).toBe(out);
          expect(title.x).toBeGreaterThan(left);
        } else {
          out = left - title.x;
          expect(out).toBeGreaterThanOrEqual(0);
          expect(title.x + title.w).toBeLessThan(right);
        }
      }
    }
  });

  it('takes a stack frame bounds as where it stands only', async () => {
    const doc = stacksAround();
    const out = await layoutDoc(doc, testSizes(doc, shapes));
    if (!out.ok) throw new Error('not laid out');
    const c = out.geometry.groups.find(g => g.id === 'c');
    expect(c).toMatchObject({ x: 1200, y: 40 });
    expect(c?.w).toBeGreaterThan(10);
  });

  it('seats a stack on its own and lays it out as one box elsewhere', async () => {
    const doc: DiagramDoc = {
      ...stackedBoard(),
      edges: [{ id: 'e', from: 'todo-1', to: 'loose' }],
    };
    // Nothing placed but the backdrop, which is laid out round.
    doc.nodes = [
      ...doc.nodes.map(n => {
        if (n.backdrop) return n;
        const { x: _x, y: _y, ...rest } = n;
        return rest;
      }),
      { id: 'loose', label: 'Not placed' },
    ];
    const out = await layoutDoc(doc, testSizes(doc, shapes), {
      worker: false,
    });
    if (!out.ok) throw new Error('not laid out');
    expect(out.notes.map(n => n.code)).not.toContain('stack-ignored');
    // The board keeps its look: the cards of a column one under another,
    // the columns side by side, each column round its cards.
    const at = (id: Id) => out.geometry.nodes.find(n => n.id === id) as Rect;
    const one = at('todo-1');
    const two = at('todo-2');
    expect(two.x).toBe(one.x);
    expect(two.y).toBe(one.y + one.h + STACK_GAP);
    const todo = out.geometry.groups.find(g => g.id === 'todo') as Rect;
    const doing = out.geometry.groups.find(g => g.id === 'doing') as Rect;
    expect(doing.x).toBe(todo.x + todo.w + 32);
    expect(todo.x).toBeLessThan(one.x);
    // The loose node sits clear of the board, and the line ends on its card.
    const loose = at('loose');
    const right = Math.max(
      ...out.geometry.groups.map(g => g.x + g.w),
      ...out.geometry.nodes.filter(n => n.id !== 'loose').map(n => n.x + n.w)
    );
    const left = Math.min(...out.geometry.groups.map(g => g.x));
    expect(loose.x >= right || loose.x + loose.w <= left || loose.y > 0).toBe(
      true
    );
    const line = out.geometry.edges.find(e => e.id === 'e');
    const end = line?.points[0];
    expect(end).toBeDefined();
    if (end) {
      expect(end.x).toBeGreaterThanOrEqual(one.x - 1);
      expect(end.x).toBeLessThanOrEqual(one.x + one.w + 1);
      expect(end.y).toBeGreaterThanOrEqual(one.y - 1);
      expect(end.y).toBeLessThanOrEqual(one.y + one.h + 1);
    }
  });

  it('seats a stack inside a mind map as one topic', async () => {
    const doc: DiagramDoc = {
      ...stackedBoard(),
      kind: 'mindmap',
      edges: [{ id: 'e', from: 'root', to: 'board' }],
    };
    doc.nodes = [{ id: 'root', label: 'Root' }, ...doc.nodes];
    const out = await layoutDoc(doc, testSizes(doc, shapes));
    if (!out.ok) throw new Error('not laid out');
    expect(out.method).toBe('radial');
    expect(out.notes.map(n => n.code)).not.toContain('stack-ignored');
    const at = (id: Id) => out.geometry.nodes.find(n => n.id === id) as Rect;
    expect(at('todo-2').y).toBe(at('todo-1').y + at('todo-1').h + STACK_GAP);
  });

  it('seats a stack inside a tree as one box of the tree', async () => {
    const doc: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 'leaf', label: 'Leaf' },
        { id: 'c1', label: 'First card', group: 'col' },
        { id: 'c2', label: 'Second card', group: 'col' },
      ],
      edges: [
        { id: 'r-leaf', from: 'root', to: 'leaf' },
        { id: 'r-col', from: 'root', to: 'col' },
      ],
      groups: [{ id: 'col', label: 'Column', layout: { name: 'stack' } }],
    };
    const out = await layoutDoc(doc, testSizes(doc, shapes), {
      worker: false,
    });
    if (!out.ok) throw new Error('not laid out');
    const at = (id: Id) => out.geometry.nodes.find(n => n.id === id) as Rect;
    const col = out.geometry.groups.find(g => g.id === 'col') as Rect;
    expect(at('c2').y).toBe(at('c1').y + at('c1').h + STACK_GAP);
    // The column is a child of the root, in the leaf's row.
    expect(col.y).toBeGreaterThan(at('root').y + at('root').h);
    expect(col.y).toBe(at('leaf').y);
    const [top] = frameInsets({ w: 1, h: 1 });
    expect(at('c1').y).toBeGreaterThanOrEqual(col.y + top - 1);
  });
});
