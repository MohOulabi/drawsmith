/* Where a stack's rail runs (`GroupStyle.rail`): a line along the way the
   stack runs, beneath its members. A rail on its own runs through the
   middle of the members, from the top of the room inside to the middle
   of the last member. A rail over stacks that have rails of their own
   running the other way runs the whole length of its stack, across them
   where their rails begin, so the two join as a timeline's line through
   its periods joins the lines its events hang on. Only + - and
   comparisons are used, so the lines are the same in every engine. */

import type { Rect, Size } from '../../geometry/types';
import { isStack, stackOf } from '../../model/stack';
import type { DiagramDoc, DiagramGroup, Id, Point } from '../../model/types';

/** A rail: from one point to another, along one axis. */
export interface Rail {
  from: Point;
  to: Point;
}

/** What working out the rails reads from a drawing. */
export interface RailInput {
  doc: DiagramDoc;
  /** The drawn box of each group and visible node. */
  boxes: ReadonlyMap<Id, Rect>;
  /** The groups drawn as frames. */
  frames: ReadonlySet<Id>;
  /** The size of the title of each group drawn as a frame that has one. */
  titles: ReadonlyMap<Id, Size>;
  /** How far into a frame its title starts, the theme's `titleInset`. */
  titleInset: number;
}

/**
 * How deep the band at the top of a frame is: the room its title takes
 * with the space above and below it, the same either side, or that space
 * alone for a frame with no title. A header (`GroupStyle.header`) is
 * drawn this deep, and a rail starts below it.
 * @internal
 */
export function headerDepth(title: Size | undefined, inset: number): number {
  return 2 * Math.round(inset * 0.6) + (title?.h ?? 0);
}

/** The rails of every stack of `doc` that has one and holds something
 *  drawn, by the stack's id. */
export function railsOf(input: RailInput): Map<Id, Rail> {
  const { doc, boxes } = input;
  const out = new Map<Id, Rail>();
  const groups = doc.groups ?? [];
  if (!groups.some(g => g.style?.rail !== undefined && isStack(g))) return out;
  const rtl = doc.direction === 'RL';

  /** A stack's direct members that are drawn, in their turns. */
  const members = (g: DiagramGroup): Rect[] => {
    const list: Rect[] = [];
    for (const n of doc.nodes) {
      if (n.group !== g.id || stackOf(doc, n.id) !== g) continue;
      const b = boxes.get(n.id);
      if (b) list.push(b);
    }
    for (const c of groups) {
      if (c.group !== g.id || stackOf(doc, c.id) !== g) continue;
      const b = boxOf(c);
      if (b) list.push(b);
    }
    return list;
  };

  /** A group's drawn box, or for a group not drawn the box round what
   *  it holds. */
  const boxOf = (g: DiagramGroup, seen = new Set<Id>()): Rect | undefined => {
    const own = boxes.get(g.id);
    if (own) return own;
    seen.add(g.id);
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    const take = (b: Rect | undefined): void => {
      if (!b) return;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    };
    for (const n of doc.nodes) if (n.group === g.id) take(boxes.get(n.id));
    for (const c of groups)
      if (c.group === g.id && !seen.has(c.id)) take(boxOf(c, seen));
    return x0 > x1 ? undefined : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };

  const down = (g: DiagramGroup): boolean => g.layout?.axis !== 'across';

  /** Where a rail of its own starts along its stack's axis: below the
   *  band at the top of a column, at the leading edge of a row. */
  const startOf = (g: DiagramGroup, box: Rect): number => {
    if (!down(g)) return rtl ? box.x + box.w : box.x;
    const lead = input.frames.has(g.id)
      ? headerDepth(input.titles.get(g.id), input.titleInset)
      : 0;
    return box.y + lead;
  };

  /** Where what a stack holds starts along its axis: the leading edge of
   *  its members, or where its own rail starts when it holds none. */
  const contentStart = (g: DiagramGroup, box: Rect): number => {
    const ends: number[] = [];
    const add = (b: Rect | undefined) => {
      if (!b) return;
      ends.push(down(g) ? b.y : rtl ? b.x + b.w : b.x);
    };
    for (const n of doc.nodes) if (n.group === g.id) add(boxes.get(n.id));
    for (const c of groups) if (c.group === g.id) add(boxOf(c));
    if (ends.length === 0) return startOf(g, box);
    return down(g) || !rtl ? Math.min(...ends) : Math.max(...ends);
  };

  /** The stacks with rails that a rail over `g` meets: the stacks it
   *  holds, at any depth through stacks with no rail, running the other
   *  way. */
  const inner = (g: DiagramGroup, seen = new Set<Id>()): DiagramGroup[] => {
    const found: DiagramGroup[] = [];
    seen.add(g.id);
    for (const c of groups) {
      if (c.group !== g.id || seen.has(c.id) || !isStack(c)) continue;
      if (c.style?.rail !== undefined) {
        if (down(c) !== down(g) && boxOf(c)) found.push(c);
      } else found.push(...inner(c, seen));
    }
    return found;
  };

  for (const g of groups) {
    if (g.style?.rail === undefined || !isStack(g)) continue;
    const box = boxOf(g);
    if (!box) continue;
    const meets = inner(g);
    if (meets.length > 0) {
      // Across the stacks it meets, where their rails begin: halfway from
      // the start of each one's rail to what it holds, the furthest in.
      let at = Number.NEGATIVE_INFINITY;
      for (const c of meets) {
        const cb = boxOf(c) as Rect;
        const join = (startOf(c, cb) + contentStart(c, cb)) / 2;
        at = Math.max(at, rtl && down(g) ? -join : join);
      }
      if (rtl && down(g)) at = -at;
      out.set(
        g.id,
        down(g)
          ? { from: { x: at, y: box.y }, to: { x: at, y: box.y + box.h } }
          : rtl
            ? { from: { x: box.x + box.w, y: at }, to: { x: box.x, y: at } }
            : { from: { x: box.x, y: at }, to: { x: box.x + box.w, y: at } }
      );
      continue;
    }
    const held = members(g);
    const last = held[held.length - 1];
    if (!last) continue;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const m of held) {
      lo = Math.min(lo, down(g) ? m.x : m.y);
      hi = Math.max(hi, down(g) ? m.x + m.w : m.y + m.h);
    }
    const mid = (lo + hi) / 2;
    const start = startOf(g, box);
    out.set(
      g.id,
      down(g)
        ? {
            from: { x: mid, y: start },
            to: { x: mid, y: last.y + last.h / 2 },
          }
        : {
            from: { x: start, y: mid },
            to: { x: last.x + last.w / 2, y: mid },
          }
    );
  }
  return out;
}
