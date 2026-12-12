// A press on a member of a stack, whose place is the stack's: a drag
// carries it to another turn in its stack, into another stack, or out
// onto the canvas. The document does not change while it is dragged: a
// ghost of it follows the pointer, the stack it would land in is
// outlined and a short line shows the gap it would take there, between
// two members or after the last. On release it is one `setGroup` with
// the turn as `index`, one undo step, and the stacks are seated again
// from the document. Several selected members of the same kind go
// together and land in their document order. Over no stack it leaves for
// the canvas, or a frame that does not stack, at the place it was
// dropped; over a stack it cannot land in (a locked one, or one running
// the other way from the one it left) nothing changes. Escape takes it
// back. A click selects, as a click on any member does. A locked member
// leaves the press to the next gesture, and so does a member of a selected
// board, which the move gesture moves whole. Nothing snaps. With Alt held
// at the press the members stay and copies of them land at the drop
// (`landCopies`).
//
// `gapAt` is also how a node moved, placed or typed in from outside
// finds its turn in a stack it is let go over.

import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  Id,
  Point,
  Rect,
} from '@drawsmith/core';
import { lockedBy, stackOf } from '@drawsmith/core/document';
import { ancestors, holds, lookup, setGroup } from '@drawsmith/core/edit';
import { visibility } from '@drawsmith/core/svg';
import type { Ghost, Outline } from '../overlay';
import type { Picture } from '../picture';
import {
  type Press,
  pressClick,
  pressDown,
  selectedBoardRound,
} from '../selection';
import { landCopies } from './copies';
import { frameUnder } from './drop';
import type { GestureFactory, Target } from './types';

/** Where something let go of over a stack takes its turn. */
export interface Gap {
  /** The stacking group. */
  stack: Id;
  /** Its turn among the members, counted as `setGroup` counts. */
  index: number;
  /** A short line in the gap it takes, in canvas units. */
  line: { from: Point; to: Point };
}

/** The members of `stack` in their turns: nodes in document order, then
 *  groups. */
export function membersOf(doc: DiagramDoc, stack: Id): Id[] {
  const out: Id[] = [];
  for (const n of doc.nodes)
    if (n.group === stack && stackOf(doc, n.id)) out.push(n.id);
  for (const g of doc.groups ?? [])
    if (g.group === stack && stackOf(doc, g.id)) out.push(g.id);
  return out;
}

/**
 * The turn in stack `stack` that a drop at `at` takes, with `skip` (what
 * is dragged) taken out of its members: before the first member drawn
 * whose middle is past the pointer along the stack, else after the last.
 * Across a stack in a right to left document, past is to the left.
 */
export function gapAt(
  picture: Picture,
  doc: DiagramDoc,
  stack: Id,
  at: Point,
  skip: ReadonlySet<Id> = new Set(),
  members: readonly Id[] = membersOf(doc, stack)
): Gap | null {
  const found = lookup(doc, stack);
  const box = picture.box(stack);
  if (found?.kind !== 'group' || found.el.layout?.name !== 'stack' || !box)
    return null;
  const across = found.el.layout?.axis === 'across';
  const sign = across && doc.direction === 'RL' ? -1 : 1;
  // Past the last member or before the first, half a gap out, and never
  // so far that the line meets the stack's own border.
  const out = Math.min((found.el.layout?.gap ?? 16) / 2, 8);
  // Along the stack: x across, y down; `s` turns a right to left row
  // round so that "past" is always more.
  const along = (r: Rect) => (across ? r.x : r.y);
  const size = (r: Rect) => (across ? r.w : r.h);
  const mid = (r: Rect) => sign * (along(r) + size(r) / 2);
  const p = sign * (across ? at.x : at.y);
  const list = members.filter(id => !skip.has(id));
  let index = list.length;
  let next: Rect | undefined;
  let before: Rect | undefined;
  for (let i = 0; i < list.length; i++) {
    const b = picture.box(list[i] as Id);
    if (!b) continue;
    if (mid(b) > p) {
      index = i;
      next = b;
      break;
    }
    before = b;
  }
  // The near and far ends of a box along the stack, in reading order.
  const near = (r: Rect) => (sign > 0 ? along(r) : along(r) + size(r));
  const far = (r: Rect) => (sign > 0 ? along(r) + size(r) : along(r));
  let at2: number;
  if (before && next) at2 = (far(before) + near(next)) / 2;
  else if (before) at2 = far(before) + sign * out;
  else if (next) at2 = near(next) - sign * out;
  else at2 = along(box) + size(box) / 2;
  // Across the stack: as wide as the members beside the gap, or the
  // stack's body less a margin when it holds none.
  const ends = [before, next].filter((r): r is Rect => r !== undefined);
  const lo = (r: Rect) => (across ? r.y : r.x);
  const hi = (r: Rect) => (across ? r.y + r.h : r.x + r.w);
  const from =
    ends.length > 0
      ? Math.min(...ends.map(lo))
      : lo(box) + Math.min(16, (hi(box) - lo(box)) / 4);
  const to =
    ends.length > 0
      ? Math.max(...ends.map(hi))
      : hi(box) - Math.min(16, (hi(box) - lo(box)) / 4);
  const line = across
    ? { from: { x: at2, y: from }, to: { x: at2, y: to } }
    : { from: { x: from, y: at2 }, to: { x: to, y: at2 } };
  return { stack, index, line };
}

/**
 * The box over which stack `stack` takes a drop: its own box, but for a
 * stack in a row of stacks running the other way (a column of a board, a
 * period of a timeline's section), which reaches on along its own axis
 * to the far end of that row, so the empty space under a short column is
 * the column's. The row is the outermost of the stacks round it that run
 * the other way, climbing through those that are not drawn or drawn as a
 * header alone (a section, whose periods' row goes on into the next
 * section); one drawn as a box ends the climb at its border. Undefined
 * when it has no box.
 */
function dropBox(
  picture: Picture,
  doc: DiagramDoc,
  stack: DiagramGroup
): Rect | undefined {
  const box = picture.box(stack.id);
  const down = stack.layout?.axis !== 'across';
  let room: Rect | undefined;
  for (
    let holder = stackOf(doc, stack.id);
    holder && (holder.layout?.axis === 'across') === down;
    holder = stackOf(doc, holder.id)
  ) {
    room = picture.box(holder.id) ?? room;
    if (holder.frame !== false && !holder.style?.header) break;
  }
  if (!box || !room) return box;
  if (down) return { ...box, h: Math.max(box.h, room.y + room.h - box.y) };
  if (doc.direction === 'RL')
    return { ...box, x: room.x, w: Math.max(box.w, box.x + box.w - room.x) };
  return { ...box, w: Math.max(box.w, room.x + room.w - box.x) };
}

/**
 * Whether `at` is over stack `stack` for a drop. A stack drawn as a frame
 * is under the pointer anywhere in its frame, and a column of a board or
 * a period of a timeline on to the far end of its row (`dropBox`). One that is not drawn (a board
 * round its columns) is only where its members are: over one of them, or
 * in the gap between two that follow each other, so open canvas beside a
 * short column is not inside it.
 */
export function overStack(
  picture: Picture,
  doc: DiagramDoc,
  stack: Id,
  at: Point,
  members: readonly Id[] = membersOf(doc, stack)
): boolean {
  const found = lookup(doc, stack);
  if (found?.kind !== 'group') return false;
  const box = dropBox(picture, doc, found.el);
  if (!box || !holds(box, at)) return false;
  if (found.el.frame !== false) return true;
  const across = found.el.layout?.axis === 'across';
  const boxes = members
    .map(id => picture.box(id))
    .filter((b): b is Rect => b !== undefined);
  for (const b of boxes) if (holds(b, at)) return true;
  for (let i = 1; i < boxes.length; i++) {
    const a = boxes[i - 1] as Rect;
    const b = boxes[i] as Rect;
    const lo = across ? Math.max(a.y, b.y) : Math.max(a.x, b.x);
    const hi = across
      ? Math.min(a.y + a.h, b.y + b.h)
      : Math.min(a.x + a.w, b.x + b.w);
    const c = across ? at.y : at.x;
    const p = across ? at.x : at.y;
    const from = across
      ? Math.min(a.x + a.w, b.x + b.w)
      : Math.min(a.y + a.h, b.y + b.h);
    const to = across ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    if (c >= lo && c <= hi && p >= from && p <= to) return true;
  }
  return false;
}

/** Whether `id` lies in a stack inside `stack` rather than in `stack`
 *  itself. */
function deeper(doc: DiagramDoc, id: Id, stack: Id): boolean {
  return stackOf(doc, id)?.id !== stack && ancestors(doc, id).includes(stack);
}

/** The element a press is on, as dragging in a stack reads it: what is
 *  under the pointer, or the selected frame whose body it is in. */
function pressedOn(t: Target, selection: readonly Id[]): Id | undefined {
  if (t.kind === 'element') return t.hit.id;
  if (t.kind !== 'empty' || t.frame === undefined) return undefined;
  return selection.includes(t.frame) ? t.frame : undefined;
}

/** A rectangle as path data in its own coordinates. */
function rectPath(w: number, h: number): string {
  return `M0 0H${w}V${h}H0Z`;
}

/** What a drop would do. */
type Landing =
  /** Take a turn in a stack. */
  | { kind: 'stack'; gap: Gap }
  /** Leave for the canvas, or a frame that does not stack. */
  | { kind: 'out'; frame: Id | undefined }
  /** Nothing: over a stack it cannot land in. */
  | { kind: 'none' };

export const createStackDrag: GestureFactory = ctx => {
  let drag: {
    /** What moves, in document order; the pressed one is `id`. */
    ids: Id[];
    id: Id;
    origin: Point;
    box: Rect;
    /** The boxes of what moves and what it holds, when the press began. */
    boxes: Map<Id, Rect>;
    /** What moves and everything nested in it. */
    moving: Set<Id>;
    /** The way the stack it left runs. */
    axis: 'down' | 'across';
    /** The stacks a drop could land in, with their members. */
    stacks: Map<Id, { group: DiagramGroup; depth: number; members: Id[] }>;
    /** Drawn frames that do not stack, which a drop out may join. */
    frames: Id[];
    depth: ReadonlyMap<Id, number>;
    ghostShape: (w: number, h: number) => string;
    still: boolean;
    press: Press;
    click: ReturnType<typeof pressClick>;
    /** Alt was held at the press: copies land, the members stay. */
    copy: boolean;
  } | null = null;
  let landing: Landing | null = null;
  let ghost: Ghost | null = null;

  function landingAt(at: Point): Landing | null {
    const d = drag;
    const picture = ctx.picture();
    if (!d || !picture) return null;
    const doc = ctx.store.getState().doc;
    // The innermost stack under the pointer that is not moving.
    let over: { id: Id; depth: number; area: number } | null = null;
    for (const [id, s] of d.stacks) {
      const b = picture.box(id);
      if (!b || !overStack(picture, doc, id, at, s.members)) continue;
      const area = b.w * b.h;
      if (
        !over ||
        s.depth > over.depth ||
        (s.depth === over.depth && area < over.area)
      )
        over = { id, depth: s.depth, area };
    }
    // Over stacks, the innermost one running the way the one left runs. A
    // stack that is not drawn cannot be aimed at, so it never takes what
    // is dragged out of a stack inside it (an event of a timeline's
    // period, under the stack round the title and the board): it only
    // gives its own members another turn and takes what comes from
    // outside it.
    const takes = [...d.stacks.entries()]
      .filter(([id, s]) => {
        return (
          overStack(picture, doc, id, at, s.members) &&
          (s.group.layout?.axis ?? 'down') === d.axis &&
          !(s.group.frame === false && d.ids.some(m => deeper(doc, m, id)))
        );
      })
      .sort(
        ([a, sa], [b, sb]) =>
          sb.depth - sa.depth ||
          (picture.box(a)?.w ?? 0) * (picture.box(a)?.h ?? 0) -
            (picture.box(b)?.w ?? 0) * (picture.box(b)?.h ?? 0)
      );
    const take = takes[0];
    if (take) {
      const [id, s] = take;
      if (lockedBy(doc, id) !== undefined) return { kind: 'none' };
      // Copies leave their sources in their turns, which still count.
      const skip = d.copy ? new Set<Id>() : d.moving;
      const gap = gapAt(picture, doc, id, at, skip, s.members);
      return gap ? { kind: 'stack', gap } : { kind: 'none' };
    }
    if (over) return { kind: 'none' };
    const frame = frameUnder(picture, d.frames, d.depth, at);
    // A locked frame takes nothing in: nothing changes.
    if (frame !== undefined && lockedBy(doc, frame) !== undefined)
      return { kind: 'none' };
    return { kind: 'out', frame };
  }

  function clear(): void {
    drag = null;
    landing = null;
    ghost = null;
    ctx.changed();
  }

  return {
    press(input) {
      if (input.tool !== 'select') return false;
      const st = ctx.store.getState();
      const doc = st.doc;
      const on = pressedOn(input.target, st.selection);
      if (on === undefined) return false;
      const from = stackOf(doc, on);
      const found = lookup(doc, on);
      if (
        !from ||
        !found ||
        found.kind === 'edge' ||
        lockedBy(doc, on) !== undefined
      )
        return false;
      // A column or a card of a selected board: the press moves the board,
      // which is the move gesture's.
      if (selectedBoardRound(doc, st.selection, on) !== undefined) return false;
      const picture = ctx.picture();
      const box = picture?.box(on);
      if (!picture || !box) return false;
      const down = pressDown(doc, st.selection, st.entered, on, input.shift);
      ctx.select(down.change);
      // What moves: the pressed member, and with it the other selected
      // members of a stack of the same kind, in document order.
      const sel = new Set(ctx.store.getState().selection);
      sel.add(on);
      const list = found.kind === 'node' ? doc.nodes : (doc.groups ?? []);
      const ids = list
        .filter(
          el =>
            sel.has(el.id) &&
            stackOf(doc, el.id) !== undefined &&
            lockedBy(doc, el.id) === undefined
        )
        .map(el => el.id);
      const moving = new Set(ids);
      for (const el of [...doc.nodes, ...(doc.groups ?? [])])
        if (ancestors(doc, el.id).some(a => moving.has(a))) moving.add(el.id);
      const boxes = new Map<Id, Rect>();
      for (const id of moving) {
        const b = picture.box(id);
        if (b) boxes.set(id, b);
      }
      const stacks = new Map<
        Id,
        { group: DiagramGroup; depth: number; members: Id[] }
      >();
      for (const g of doc.groups ?? [])
        if (g.layout?.name === 'stack' && !moving.has(g.id))
          stacks.set(g.id, {
            group: g,
            depth: ancestors(doc, g.id).length,
            members: membersOf(doc, g.id),
          });
      const vis = visibility(doc, st);
      const frames = [...vis.frames].filter(
        id => !moving.has(id) && !stacks.has(id)
      );
      const node = found.kind === 'node' ? (found.el as DiagramNode) : null;
      drag = {
        ids,
        id: on,
        origin: input.at,
        box,
        boxes,
        moving,
        axis: from.layout?.axis ?? 'down',
        stacks,
        frames,
        depth: vis.depth,
        ghostShape: node
          ? (w, h) => ctx.shapes.get(node.shape ?? 'round').outline(w, h, node)
          : rectPath,
        still: !ctx.allows('move'),
        press: down.press,
        click: pressClick(down.press, on),
        copy: input.alt,
      };
      return true;
    },
    move(input) {
      const d = drag;
      if (!d || d.still) return;
      const dx = input.at.x - d.origin.x;
      const dy = input.at.y - d.origin.y;
      ghost = {
        box: { x: d.box.x + dx, y: d.box.y + dy, w: d.box.w, h: d.box.h },
        d: d.ghostShape(d.box.w, d.box.h),
      };
      landing = landingAt(input.at);
      ctx.changed();
    },
    end(input, moved) {
      const d = drag;
      const l = landing;
      if (!d) return;
      clear();
      if (!moved || d.still) {
        ctx.select(d.click);
        return;
      }
      if (!l || l.kind === 'none') return;
      if (l.kind === 'stack') {
        const args = { group: l.gap.stack, index: l.gap.index };
        if (d.copy)
          landCopies(ctx, d.ids, (ids, edit) =>
            edit.run(setGroup, { ...args, ids })
          );
        else ctx.store.run(setGroup, { ...args, ids: d.ids });
        return;
      }
      // Out: each at the place it was let go at, in whole units.
      const dx = Math.round(input.at.x - d.origin.x);
      const dy = Math.round(input.at.y - d.origin.y);
      const boxes: Record<Id, Rect> = {};
      for (const [id, b] of d.boxes)
        boxes[id] = { ...b, x: b.x + dx, y: b.y + dy };
      const group = l.frame ?? null;
      if (!d.copy) {
        ctx.store.run(setGroup, { ids: d.ids, group, boxes });
        return;
      }
      // The copies take their sources' boxes, in the same order.
      landCopies(ctx, d.ids, (ids, edit) => {
        const placed: Record<Id, Rect> = {};
        ids.forEach((id, i) => {
          const b = boxes[d.ids[i] as Id];
          if (b) placed[id] = b;
        });
        edit.run(setGroup, { ids, group, boxes: placed });
      });
    },
    cancel() {
      if (drag) clear();
    },
    overlay() {
      const d = drag;
      if (!d || !ghost) return null;
      const l = landing;
      let drop: Outline | null = null;
      if (l?.kind === 'stack' || (l?.kind === 'out' && l.frame !== undefined)) {
        const id = l.kind === 'stack' ? l.gap.stack : (l.frame as Id);
        const box = ctx.picture()?.box(id);
        if (box) drop = { type: 'group', id, box };
      }
      return {
        ghost,
        drop,
        insert: l?.kind === 'stack' ? l.gap.line : null,
      };
    },
    cursor: () => (drag && ghost ? ctx.feel().cursors.grabbing : null),
  };
};
