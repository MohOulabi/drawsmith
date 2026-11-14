/* A mind map grown from the drawing on screen while its text arrives.

   What is drawn keeps its side and its place round the root, and the map
   is not balanced again until the text is complete and laid out afresh.
   Facing outwards on each side, a node keeps its height and its distance
   out; a new child goes level with its parent when it is the first, else
   just below its last sibling; and a subtree that needs more room pushes
   only what comes after it on its own side: further down on the first
   side, where branches go top to bottom, and further up on the second,
   where they go bottom to top.

   A new first-level branch goes on the first side (the right, or the left
   for `RL`) while the second has none and the first is no taller than its
   tallest branch, so the first two branches of most maps go there, as the
   fresh layout would put them; after that, on the second side, above the
   branches already there, with room below it for a branch as tall as the
   tallest so far, so that it can grow down into that room without moving.

   Only addition, subtraction, multiplication and division are used. */

import type { Rect, Size } from '../../geometry/types';
import type { Id } from '../../model/types';
import { BRANCH_GAP } from './metrics';
import type { Forest } from './tree';

/** What the kept placement needs from the radial layout. */
export interface KeptCtx {
  forest: Forest;
  size: (id: Id) => Size;
  /** The band each subtree takes in a fresh layout. */
  band: Map<Id, number>;
  depth: Map<Id, number>;
  /** Room above and below a subtree for the frames that hold it. */
  pads: (id: Id) => [number, number];
  /** Half the height a node takes on its row: its box or the label of
   *  the edge into it, whichever is taller. */
  half: (id: Id) => number;
  /** Room between a node and its child further out. */
  gapBefore: (id: Id, fromRoot: boolean) => number;
  siblingGap: (depth: number) => number;
  /** Every first-level branch on the first side (`DiagramDoc.oneSided`). */
  oneSided: boolean;
}

/** One side of a placed tree, facing right, with the root's centre at
 *  0, 0. */
export interface KeptSide {
  ids: Id[];
  boxes: Map<Id, Rect>;
}

/**
 * Places the tree of `root` from `was`, the boxes on screen, facing right
 * on each side with the root's centre at 0, 0: `first` and `second` hold
 * the nodes of each side (the root in both), for the caller to mirror.
 * `mirror` says the first side is the left one.
 */
export function placeKept(
  ctx: KeptCtx,
  root: Id,
  was: Map<Id, Rect>,
  mirror: boolean
): { first: KeptSide; second: KeptSide } {
  const r = was.get(root) as Rect;
  const rx = r.x + r.w / 2;
  const ry = r.y + r.h / 2;
  /* Where a drawn node was, facing outwards from the root on its side. */
  const outward = (id: Id, flip: boolean): { x: number; cy: number } => {
    const b = was.get(id) as Rect;
    return {
      x: flip ? rx - b.x - b.w : b.x - rx,
      cy: b.y + b.h / 2 - ry,
    };
  };

  /* Sides of the first-level branches. */
  const kids = ctx.forest.children.get(root) ?? [];
  const onFirst = new Map<Id, boolean>();
  for (const k of kids) {
    const b = was.get(k);
    if (b) onFirst.set(k, ctx.oneSided || b.x + b.w / 2 >= rx !== mirror);
  }
  let second = [...onFirst.values()].some(v => !v);
  let height = 0;
  let tallest = 0;
  for (const k of kids) {
    const band = ctx.band.get(k) as number;
    let first = onFirst.get(k);
    if (first === undefined) {
      first = ctx.oneSided || (!second && height <= tallest);
      onFirst.set(k, first);
    }
    if (first) {
      height += (height > 0 ? BRANCH_GAP : 0) + band;
      tallest = Math.max(tallest, band);
    } else second = true;
  }
  let reserve = 0;
  for (const k of kids) reserve = Math.max(reserve, ctx.band.get(k) as number);

  const place = (isFirst: boolean): KeptSide => {
    const flip = isFirst === mirror;
    const upwards = !isFirst;
    const side = kids.filter(k => onFirst.get(k) === isFirst);
    const ids: Id[] = [root];
    const boxes = new Map<Id, Rect>();
    const rs = ctx.size(root);
    boxes.set(root, { x: -rs.w / 2, y: -rs.h / 2, w: rs.w, h: rs.h });
    /* Every node of the side, parents before children, with where it
       would be before any subtree is pushed. */
    const order: Id[] = [];
    const x = new Map<Id, number>();
    const cy = new Map<Id, number>();
    const drawn = new Set<Id>();
    for (const k of side) {
      const at = was.has(k) ? outward(k, flip) : undefined;
      x.set(k, at ? at.x : rs.w / 2 + ctx.gapBefore(k, true));
      cy.set(k, at ? at.cy : 0);
      if (at) drawn.add(k);
      order.push(k);
    }
    for (let i = 0; i < order.length; i++) {
      const id = order[i] as Id;
      const right = (x.get(id) as number) + ctx.size(id).w;
      for (const c of ctx.forest.children.get(id) ?? []) {
        x.set(c, right + ctx.gapBefore(c, false));
        if (was.has(c)) {
          cy.set(c, outward(c, flip).cy);
          drawn.add(c);
        } else cy.set(c, cy.get(id) as number);
        order.push(c);
      }
    }
    /* Children before parents: each node's children are stacked below
       one another, each subtree pushed down just clear of the one before,
       and the subtree's top and bottom worked out. */
    const shift = new Map<Id, number>();
    const top = new Map<Id, number>();
    const bottom = new Map<Id, number>();
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i] as Id;
      const c0 = cy.get(id) as number;
      const [pt, pb] = ctx.pads(id);
      let t = c0 - ctx.half(id);
      let b = c0 + ctx.half(id);
      let floor = Number.NEGATIVE_INFINITY;
      const gap = ctx.siblingGap((ctx.depth.get(id) as number) + 1);
      for (const c of ctx.forest.children.get(id) ?? []) {
        const d = Math.max(0, floor - (top.get(c) as number));
        shift.set(c, d);
        const ct = (top.get(c) as number) + d;
        const cb = (bottom.get(c) as number) + d;
        t = Math.min(t, ct);
        b = Math.max(b, cb);
        floor = cb + gap;
      }
      top.set(id, t - pt);
      bottom.set(id, b + pb);
    }
    /* The branches: top to bottom on the first side, each pushed down
       clear of the one above; bottom to top on the second, each pushed up
       clear of the one below, a new one placed with room under it. */
    let edge = upwards ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    for (const k of side) {
      let d = 0;
      const t = top.get(k) as number;
      const b = bottom.get(k) as number;
      if (!upwards) d = Math.max(0, edge - t);
      else {
        /* A new branch with others below it: its node at the top of the
           room left for it. */
        if (!drawn.has(k) && edge !== Number.POSITIVE_INFINITY)
          d = edge - reserve + ctx.half(k) - (cy.get(k) as number);
        d = Math.min(d, edge - b);
      }
      shift.set(k, d);
      edge = upwards ? t + d - BRANCH_GAP : b + d + BRANCH_GAP;
    }
    /* Parents before children: every node takes the pushes of its
       subtree and of each subtree it is in. */
    const total = new Map<Id, number>();
    for (const id of order) {
      const up = ctx.forest.parent.get(id);
      const s =
        (shift.get(id) ?? 0) +
        (up === undefined || up === root ? 0 : (total.get(up) as number));
      total.set(id, s);
      const sz = ctx.size(id);
      const y = (cy.get(id) as number) + s;
      boxes.set(id, {
        x: x.get(id) as number,
        y: y - sz.h / 2,
        w: sz.w,
        h: sz.h,
      });
      ids.push(id);
    }
    return { ids, boxes };
  };
  return { first: place(true), second: place(false) };
}
