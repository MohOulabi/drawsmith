/* The frames of a fresh layered layout, fitted round the nodes where ELK put
   them with the code that fits frames from positions (`fitFrames`), so
   that once the node places are written into the document, drawing it
   again gives the same frames. ELK's own group boxes are not used: ELK
   leaves room inside a frame for edges that bend there or cross its border,
   which a frame fitted round its members does not keep.

   A group's bounds in the document are where it was drawn before. Every
   writer of places (Auto layout, the command line) takes them off a group
   that holds a node, so here they are left out for such a group, and a
   group holding no node is drawn at its bounds, as it is from positions,
   or not at all without them.

   A frame fitted round its members can reach past the room ELK kept for
   it, and so cover a frame it is not nested with or a node it does not
   hold. Room is then made by pushing every node past a line between the
   two further along one axis. A line that runs through no node keeps every
   other pair as far apart as it was, so a few pushes settle it. The pushes
   are given back so the routes can follow them. */

import type { GroupBox, Rect } from '../geometry/types';
import type { DiagramDoc, DiagramGroup, Id } from '../model/types';
import type { Prepared } from './graph';
import type { LayoutNote } from './notes';
import { fitFrames } from './positioned';

/** Every node at or past `at` on `axis` moved on by `by`. */
export interface Push {
  axis: 'x' | 'y';
  at: number;
  by: number;
}

/** The frames of a fresh layout. */
export interface FreshFrames {
  /** The box of every group that has one, drawn or not. */
  boxes: Map<Id, Rect>;
  /** The frames that are drawn, in document order. */
  groups: GroupBox[];
  /** The pushes made, in order, already applied to the node boxes. */
  pushes: Push[];
}

/** The room left between two things a push parts. */
const GAP = 24;
/** The most pushes tried before what overlaps is left as it is. */
const MAX_PUSHES = 64;

const SPAN = { x: 'w', y: 'h' } as const;

function overlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - 0.5 &&
    b.x < a.x + a.w - 0.5 &&
    a.y < b.y + b.h - 0.5 &&
    b.y < a.y + a.h - 0.5
  );
}

/** Moves a coordinate as `push` moves what is at or past its line. */
export function pushed(v: number, push: Push): number {
  return v >= push.at ? v + push.by : v;
}

/**
 * Fits the frames of `p` round `nodes` (ELK's node boxes, by id), pushing
 * nodes apart where a frame would cover what it does not hold. `nodes` is
 * changed in place by the pushes. Notes for drawn groups with nothing to
 * fit go into `notes`.
 */
export function freshFrames(
  doc: DiagramDoc,
  p: Prepared,
  nodes: Map<Id, Rect>,
  notes: LayoutNote[]
): FreshFrames {
  const parent = new Map<Id, Id | undefined>();
  for (const g of doc.groups ?? []) parent.set(g.id, g.parent);
  const holding = new Set<Id>();
  for (const n of doc.nodes)
    for (
      let at = n.group, d = 0;
      at !== undefined && d < 1000 && !holding.has(at);
      at = parent.get(at), d++
    )
      holding.add(at);
  const q: Prepared = {
    ...p,
    groups: p.groups.map((g): DiagramGroup => {
      if (!holding.has(g.id)) return g;
      const { x: _x, y: _y, w: _w, h: _h, ...rest } = g;
      return rest;
    }),
  };

  // What each drawn frame holds, at any depth, and which frames are drawn
  // at bounds of their own somewhere inside, so cannot be moved.
  const up = (id: Id) => p.nodeGroup.get(id) ?? p.groupParent.get(id);
  const members = new Map<Id, Id[]>();
  for (const n of p.nodes)
    for (let at = up(n.id), d = 0; at !== undefined && d < 1000; d++) {
      const list = members.get(at);
      if (list) list.push(n.id);
      else members.set(at, [n.id]);
      at = p.groupParent.get(at);
    }
  const fixed = new Set<Id>();
  for (const g of q.groups)
    if (g.x !== undefined)
      for (
        let at: Id | undefined = g.id, d = 0;
        at !== undefined && d < 1000;
        at = p.groupParent.get(at), d++
      )
        fixed.add(at);
  const within = (a: Id, b: Id) => {
    for (let at = up(a), d = 0; at !== undefined && d < 1000; d++) {
      if (at === b) return true;
      at = p.groupParent.get(at);
    }
    return false;
  };
  const drawn = q.groups.filter(g => p.drawn.has(g.id)).map(g => g.id);

  const pushes: Push[] = [];
  const quiet: LayoutNote[] = [];
  for (let round = 0; round < MAX_PUSHES; round++) {
    const boxes = new Map<Id, Rect>(nodes);
    fitFrames(q, boxes, quiet);
    const push = clash(boxes);
    if (!push) break;
    pushes.push(push);
    for (const [id, b] of nodes)
      if (b[push.axis] >= push.at)
        nodes.set(id, { ...b, [push.axis]: b[push.axis] + push.by });
  }
  const boxes = new Map<Id, Rect>(nodes);
  const groups = fitFrames(q, boxes, notes);
  for (const id of nodes.keys()) boxes.delete(id);
  return { boxes, groups, pushes };

  /** The push that parts the first frame found over what it does not
   *  hold, or undefined when there is none or it cannot be parted. */
  function clash(boxes: Map<Id, Rect>): Push | undefined {
    for (const [i, f] of drawn.entries()) {
      const a = boxes.get(f);
      if (!a) continue;
      for (const o of [...drawn.slice(i + 1), ...nodes.keys()]) {
        const b = boxes.get(o);
        if (!b || within(o, f) || within(f, o) || !overlap(a, b)) continue;
        const push = part(f, a, o, b);
        if (push) return push;
      }
    }
    return undefined;
  }

  /** The smallest push that moves one of the two clear of the other. */
  function part(f: Id, a: Rect, o: Id, b: Rect): Push | undefined {
    let best: Push | undefined;
    for (const axis of ['x', 'y'] as const)
      for (const [lead, l, next, r] of [
        [f, a, o, b],
        [o, b, f, a],
      ] as const) {
        const push = along(axis, lead, l, next, r);
        if (push && (!best || push.by < best.by)) best = push;
      }
    return best;
  }

  /** A push along `axis` that moves `next` (box `r`) past `lead` (box `l`):
   *  a line after every node `lead` holds and at or before every node
   *  `next` holds, through no node. */
  function along(
    axis: 'x' | 'y',
    lead: Id,
    l: Rect,
    next: Id,
    r: Rect
  ): Push | undefined {
    const span = SPAN[axis];
    if (l[axis] > r[axis] || fixed.has(next)) return undefined;
    const held = (id: Id) => (nodes.has(id) ? [id] : (members.get(id) ?? []));
    let lo = Number.NEGATIVE_INFINITY;
    for (const id of held(lead)) {
      const n = nodes.get(id) as Rect;
      lo = Math.max(lo, n[axis] + n[span]);
    }
    let at = Number.POSITIVE_INFINITY;
    for (const id of held(next))
      at = Math.min(at, (nodes.get(id) as Rect)[axis]);
    if (at === Number.POSITIVE_INFINITY) return undefined;
    for (let moved = true; moved && at > lo; ) {
      moved = false;
      for (const n of nodes.values())
        if (n[axis] < at && at < n[axis] + n[span]) {
          at = n[axis];
          moved = true;
        }
    }
    if (at <= lo) return undefined;
    return { axis, at, by: l[axis] + l[span] - r[axis] + GAP };
  }
}
