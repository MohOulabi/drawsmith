/* Seating: where the members of a stack (a group whose `layout` is the
   `stack` rule) go. A stack places
   its members one after another, in document order, inside the room a
   frame leaves round its members (`frameRoom`), so the frame `fitFrames`
   then fits round them is exactly the box worked out here. Only + - and
   comparisons are used, so the boxes are the same in every engine. */

import { frameLeast, frameRoom } from '../geometry/frame-room';
import type { Rect, Size } from '../geometry/types';
import { isStack, stackOf } from '../model/stack';
import type { DiagramDoc, DiagramGroup, Id } from '../model/types';
import type { Prepared } from './graph';

/** Space between one member of a stack and the next when the stack does
 *  not say. */
export const STACK_GAP = 16;

/** Space between outermost stacks that have no bounds of their own, which
 *  stand in a row from the origin. */
export const STACKS_APART = 32;

/** The room inside an empty stack, so it is drawn and can take a drop.
 *  An empty stack that is a member of another stack is as wide as the
 *  widest of its sibling stacks that hold something, when that is wider. */
export const EMPTY_STACK: Size = { w: 160, h: 48 };

function hasBounds(g: DiagramGroup): boolean {
  return (
    g.x !== undefined &&
    g.y !== undefined &&
    g.w !== undefined &&
    g.h !== undefined
  );
}

/**
 * Seats every stack of `doc`: sets the box of each member in `boxes`, and
 * of each stack and each group inside one, given the boxes of the visible
 * nodes already there. Members are the stack's visible nodes in `nodes`
 * order, then its groups in `groups` order; a backdrop is not one and
 * keeps its box. A member that is a group but not a stack moves as one
 * block, with everything in it. A stack's stored bounds say only where it
 * stands; an outermost stack without them stands in a row from the origin
 * with the others that have none, `STACKS_APART` apart. When the document
 * reads right to left (`Prepared.fromRight`, its direction `RL`), every
 * stack starts at its right side: `across` runs right to left from there,
 * a column stands its members against it, and a frame wider than what it
 * holds leaves its spare room on the left, as `fitFrames` fits it. A
 * stack's box, size and stored corner are the same either way. Does
 * nothing for a document with no stack.
 */
export function seatStacks(
  doc: DiagramDoc,
  p: Prepared,
  boxes: Map<Id, Rect>
): void {
  const stacks = p.groups.filter(isStack);
  if (stacks.length === 0) return;
  const rtl = p.fromRight;
  const byId = new Map(p.groups.map(g => [g.id, g]));

  // What each group holds, nodes first, each in document order.
  const held = new Map<Id, Id[]>();
  const add = (group: Id, id: Id): void => {
    const list = held.get(group);
    if (list) list.push(id);
    else held.set(group, [id]);
  };
  for (const n of p.nodes) {
    const group = p.nodeGroup.get(n.id);
    if (group !== undefined) add(group, n.id);
  }
  for (const g of p.groups) {
    const parent = p.groupParent.get(g.id);
    if (parent !== undefined) add(parent, g.id);
  }
  const members = (g: DiagramGroup): Id[] =>
    (held.get(g.id) ?? []).filter(id => stackOf(doc, id) === g);

  // Every node and group inside a group, at any depth.
  const inside = (id: Id, out: Id[] = []): Id[] => {
    for (const m of held.get(id) ?? []) {
      out.push(m);
      if (byId.has(m)) inside(m, out);
    }
    return out;
  };

  const sizes = new Map<Id, Size>();
  const blocks = new Map<Id, Rect | undefined>();
  const busy = new Set<Id>();

  /** A stack's size: its members in a row or a column, in its frame. */
  const stackSize = (g: DiagramGroup): Size => {
    const known = sizes.get(g.id);
    if (known) return known;
    busy.add(g.id);
    const down = g.layout?.axis !== 'across';
    const gap = g.layout?.gap ?? STACK_GAP;
    let along = 0;
    let across = 0;
    let count = 0;
    for (const id of members(g)) {
      const s = sizeOf(id);
      if (!s) continue;
      along += (count > 0 ? gap : 0) + (down ? s.h : s.w);
      across = Math.max(across, down ? s.w : s.h);
      count++;
    }
    let content: Size = down
      ? { w: across, h: along }
      : { w: along, h: across };
    if (count === 0) content = EMPTY_STACK;
    const title = p.titles.get(g.id);
    const pad = p.padding.get(g.id);
    const [t, r, b, l] = frameRoom(title, pad);
    const size = {
      w: Math.max(
        l + content.w + r,
        frameLeast(title, pad),
        count === 0 ? widestSibling(g) : 0
      ),
      h: t + content.h + b,
    };
    busy.delete(g.id);
    sizes.set(g.id, size);
    return size;
  };

  /** Whether a stack holds a member that takes room. */
  const filled = (g: DiagramGroup): boolean =>
    members(g).some(id => !busy.has(id) && sizeOf(id) !== undefined);

  /** The width of the widest stack beside `g` in the stack that holds it
   *  that is not empty, or 0. */
  const widestSibling = (g: DiagramGroup): number => {
    const parent = stackOf(doc, g.id);
    if (!parent) return 0;
    let w = 0;
    for (const id of members(parent)) {
      const s = byId.get(id);
      if (!s || !isStack(s) || id === g.id || busy.has(id) || !filled(s))
        continue;
      w = Math.max(w, stackSize(s).w);
    }
    return w;
  };

  /** The size of a member, or undefined when it takes no room. */
  const sizeOf = (id: Id): Size | undefined => {
    const g = byId.get(id);
    if (!g) return p.nodeSize.get(id);
    // A loop in the nesting: a valid document has none.
    if (busy.has(id)) return undefined;
    if (isStack(g)) return stackSize(g);
    const box = block(g);
    return box && { w: box.w, h: box.h };
  };

  /**
   * A group that is not a stack that is a member of one: everything in it as
   * it stands, stacks inside it seated where they stand, and its frame
   * fitted round that as `fitFrames` fits one. Undefined when it holds
   * nothing with a box.
   */
  const block = (g: DiagramGroup): Rect | undefined => {
    if (blocks.has(g.id)) return blocks.get(g.id);
    busy.add(g.id);
    let box: Rect | undefined;
    const content: Rect[] = [];
    for (const id of held.get(g.id) ?? []) {
      const c = byId.get(id);
      let r: Rect | undefined;
      if (!c) r = boxes.get(id);
      else if (isStack(c)) {
        const at = hasBounds(c) ? { x: c.x ?? 0, y: c.y ?? 0 } : { x: 0, y: 0 };
        r = seat(c, at.x, at.y);
      } else r = busy.has(c.id) ? undefined : block(c);
      if (r) content.push(r);
    }
    if (hasBounds(g))
      box = { x: g.x ?? 0, y: g.y ?? 0, w: g.w ?? 0, h: g.h ?? 0 };
    else if (content.length > 0) {
      const title = p.titles.get(g.id);
      const pad = p.padding.get(g.id);
      const [t, r, b, l] = frameRoom(title, pad);
      let x0 = Number.POSITIVE_INFINITY;
      let y0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let y1 = Number.NEGATIVE_INFINITY;
      for (const q of content) {
        x0 = Math.min(x0, q.x);
        y0 = Math.min(y0, q.y);
        x1 = Math.max(x1, q.x + q.w);
        y1 = Math.max(y1, q.y + q.h);
      }
      box = {
        x: x0 - l,
        y: y0 - t,
        w: Math.max(x1 - x0 + l + r, frameLeast(title, pad)),
        h: y1 - y0 + t + b,
      };
    }
    if (box) boxes.set(g.id, box);
    busy.delete(g.id);
    blocks.set(g.id, box);
    return box;
  };

  /** Moves a block and everything in it by `dx`, `dy`. */
  const shift = (g: DiagramGroup, dx: number, dy: number): void => {
    if (dx === 0 && dy === 0) return;
    for (const id of [g.id, ...inside(g.id)]) {
      const r = boxes.get(id);
      if (r) boxes.set(id, { x: r.x + dx, y: r.y + dy, w: r.w, h: r.h });
    }
  };

  /** Puts a member's top left corner at `x`, `y`. */
  const put = (id: Id, x: number, y: number): void => {
    const g = byId.get(id);
    if (!g) {
      const s = p.nodeSize.get(id);
      if (s) boxes.set(id, { x, y, w: s.w, h: s.h });
    } else if (isStack(g)) seat(g, x, y);
    else {
      const box = block(g);
      if (box) shift(g, x - box.x, y - box.y);
    }
  };

  /** Seats a stack with its top left corner at `x`, `y`. */
  const seat = (g: DiagramGroup, x: number, y: number): Rect => {
    const size = stackSize(g);
    const box = { x, y, w: size.w, h: size.h };
    boxes.set(g.id, box);
    const down = g.layout?.axis !== 'across';
    const gap = g.layout?.gap ?? STACK_GAP;
    const [t, r, , l] = frameRoom(p.titles.get(g.id), p.padding.get(g.id));
    const list: [Id, Size][] = [];
    for (const id of members(g)) {
      const s = sizeOf(id);
      if (s) list.push([id, s]);
    }
    // Right to left, everything starts at the right side, inside the room
    // the frame leaves there.
    const end = x + size.w - r;
    let at = down ? y + t : rtl ? end : x + l;
    for (const [id, s] of list) {
      if (down) {
        put(id, rtl ? end - s.w : x + l, at);
        at += s.h + gap;
      } else if (rtl) {
        put(id, at - s.w, y + t);
        at -= s.w + gap;
      } else {
        put(id, at, y + t);
        at += s.w + gap;
      }
    }
    return box;
  };

  // Outermost stacks: those no stack holds, and that no plain group seated
  // above already placed.
  let next = 0;
  for (const g of stacks) {
    if (stackOf(doc, g.id) || boxes.has(g.id)) continue;
    if (insideMember(g.id)) continue;
    if (hasBounds(g)) seat(g, g.x ?? 0, g.y ?? 0);
    else {
      const box = seat(g, next, 0);
      next = box.x + box.w + STACKS_APART;
    }
  }

  /** Whether a group lies inside a member of some stack, which seats it
   *  with that member. */
  function insideMember(id: Id): boolean {
    let at = p.groupParent.get(id);
    let depth = 0;
    while (at !== undefined && depth++ < 64) {
      if (stackOf(doc, at)) return true;
      at = p.groupParent.get(at);
    }
    return false;
  }
}
