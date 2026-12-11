/* Flipping a selection: the nodes and frames are mirrored as one picture
   about the centre of the box round them, so places, turns, the ways each
   node is mirrored and the lines between them all change together, in one
   step. */

import { normalAngle, rotatedBounds } from '../geometry/angle';
import type { MovedBox } from '../geometry/bends';
import { type Flips, mirrorAt, mirrorSide } from '../geometry/flip';
import type { Rect } from '../geometry/types';
import { shapesWithKinds } from '../kinds/shapes';
import { angleOf, type FlipShapes, mayFlip, mayTurn } from '../model/angle';
import { isSide } from '../model/constants';
import { editingReader } from '../model/editing';
import { seatsMembers } from '../model/region';
import { isSeated, isStack } from '../model/stack';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { bendOp, bendOps } from './bends';
import { boxOf, type DrawnBoxesArgs, wholeBox } from './boxes';
import type { TargetArgs } from './elements';
import { ancestors, childrenOf, isLocked, lookup, targets } from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `flip`. */
export interface FlipArgs extends TargetArgs, DrawnBoxesArgs {
  /** Which way to mirror: `h` left to right and `v` top to bottom, as
   *  `distribute` names its axes. */
  axis: 'h' | 'v';
}

/* `n` to 0.01, as places off whole units are kept. */
function round2(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

/** What a flip of the selection takes in. */
interface FlipParts {
  /** Nodes and frames mirrored one by one, with the box each is drawn
   *  in before the flip. */
  readonly boxes: Map<Id, Rect>;
  /** Of those, the nodes that take the flag and have their turn negated
   *  (`mayFlip`), and those that may turn but show nothing mirrored, whose
   *  turn is negated alone. */
  readonly flagged: Set<Id>;
  readonly turned: Set<Id>;
  /** Stacks and regions that place their members, moved whole by their
   *  corner or their origin. */
  readonly units: Map<Id, Rect>;
  /** Everything that moves in the mirrored picture: the parts, what the
   *  units and the frames hold, and the frames fitted round them. */
  readonly inside: Set<Id>;
}

/* The definitions of the host's own shapes and those its kinds bring,
   joined as every drawing joins them, by name: where a shape says
   `flips: false`. */
function hostShapes(ctx: CommandContext): FlipShapes {
  const list = shapesWithKinds(ctx.shapes, ctx.kinds) ?? [];
  return {
    get: name => list.find(d => d?.name === name) ?? {},
  };
}

/* Gathers the parts of a flip of `ids`: a node unless it is locked or
   seated by a stack or a region; a drawn frame with everything it holds,
   unless it or anything in it is locked; a group that is not drawn stands
   for its members; a stack or a region that places its members, unless
   anything in it is locked, as a whole. */
function flipParts(
  ctx: CommandContext,
  ids: readonly Id[],
  boxes: DrawnBoxesArgs['boxes']
): FlipParts {
  const doc = ctx.doc;
  const editing = editingReader(doc, ctx);
  const shapes = hostShapes(ctx);
  const parts: FlipParts = {
    boxes: new Map(),
    flagged: new Set(),
    turned: new Set(),
    units: new Map(),
    inside: new Set(),
  };
  const given = new Set(ids);
  const seen = new Set<Id>();
  const holdsLocked = (id: Id): boolean =>
    isLocked(ctx, id) ||
    childrenOf(doc, id).some(c =>
      lookup(doc, c)?.kind === 'group' ? holdsLocked(c) : isLocked(ctx, c)
    );
  /** Takes everything `id` holds in as moving with it. */
  const carry = (id: Id) => {
    for (const c of childrenOf(doc, id)) {
      parts.inside.add(c);
      if (lookup(doc, c)?.kind === 'group') carry(c);
    }
  };
  const visit = (id: Id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const found = lookup(doc, id);
    if (!found || found.kind === 'edge') return;
    if (found.kind === 'node') {
      if (isLocked(ctx, id) || isSeated(doc, id)) return;
      if (!editing(id).byPosition) return;
      const box = boxOf(doc, boxes, id);
      if (!box || !(box.w > 0 && box.h > 0)) return;
      const angle = angleOf(doc, found.el, ctx);
      parts.boxes.set(id, angle === 0 ? box : rotatedBounds({ ...box, angle }));
      parts.inside.add(id);
      if (mayFlip(doc, found.el, ctx, shapes)) parts.flagged.add(id);
      else if (mayTurn(doc, found.el, ctx)) parts.turned.add(id);
      return;
    }
    const g = found.el;
    if (isSeated(doc, id)) return;
    if (isStack(g) || seatsMembers(g.layout?.name)) {
      if (holdsLocked(id)) return;
      const box = boxOf(doc, boxes, id);
      if (!box) return;
      parts.units.set(id, box);
      parts.inside.add(id);
      carry(id);
      return;
    }
    if (g.frame === false) {
      if (isLocked(ctx, id)) return;
      for (const c of childrenOf(doc, id)) visit(c);
      return;
    }
    if (holdsLocked(id)) return;
    const box = wholeBox(g) ? boxOf(doc, boxes, id) : undefined;
    if (box) parts.boxes.set(id, box);
    parts.inside.add(id);
    for (const c of childrenOf(doc, id)) visit(c);
  };
  for (const id of given) {
    if (ancestors(doc, id).some(a => given.has(a))) continue;
    visit(id);
  }
  return parts;
}

/** The box round `rects`, or undefined for none. */
function around(rects: Iterable<Rect>): Rect | undefined {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const b of rects) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Number.POSITIVE_INFINITY
    ? undefined
    : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The end fields of `e` at `end` mirrored as `flips` say, for an end on
 *  something that moves but is not mirrored itself: a side swapped and a
 *  place along it reversed, so the picture is a true mirror. A named port
 *  is kept. */
function mirroredEnd(
  e: DiagramEdge,
  end: 'from' | 'to',
  flips: Flips,
  set: Record<string, unknown>
): void {
  const portKey = end === 'from' ? 'fromPort' : 'toPort';
  const atKey = end === 'from' ? 'fromAt' : 'toAt';
  const port = e[portKey];
  if (!isSide(port)) return;
  const side = mirrorSide(port, flips);
  if (side !== port) set[portKey] = side;
  const at = e[atKey];
  if (at !== undefined) {
    // An update that changes the side drops the place unless it sets it.
    const next = round2(mirrorAt(port, at, flips));
    if (next !== at || side !== port) set[atKey] = next;
  }
}

/**
 * Mirrors the selected nodes and groups (or `ids`) as one picture about
 * the middle of the box round them: `h` left to right, `v` top to bottom.
 * Each node's place is mirrored, its turn is negated, and its own flip that
 * way (`flipX` for `h`, `flipY` for `v`) is given or taken away, so a
 * single node stays where it is and is drawn mirrored. A node that shows
 * nothing mirrored (a fork or join bar, words alone, an icon, a box with
 * compartments) moves with the picture and gets no flip. A frame with
 * bounds of its own is mirrored as a box. Frames are never flipped, and
 * those fitted round what they hold are fitted again. A stack, and a
 * region whose rule places its members, moves whole. Locked nodes, frames
 * holding one, and members a stack or a region places stay as they are.
 *
 * A line with both ends in the picture has its bends mirrored and its
 * middle label put on the other side of it (`labelOffset` negated). A line
 * with one end there keeps the bends a move of that end would keep. An
 * end on a flipped node keeps its side, its place and its loop side, which
 * are the node's own and are mirrored with it. An end on something that
 * moves but gets no flip has its side swapped, its place along the side
 * reversed and a self loop's side swapped, so the picture is a true
 * mirror. A node placed or sized by layout takes a stored box from
 * `boxes`. Running it twice gives back the document it started from. One
 * run is one undo step, governed by the `rotate` switch.
 */
export const flip: Command<FlipArgs> = (ctx, args) => {
  if (args.axis !== 'h' && args.axis !== 'v') return NOTHING;
  const doc: DiagramDoc = ctx.doc;
  const across = args.axis === 'h';
  const flips: Flips = across ? { flipX: true } : { flipY: true };
  const flag = across ? 'flipX' : 'flipY';
  const parts = flipParts(ctx, targets(ctx, args.ids), args.boxes);
  if (parts.boxes.size === 0 && parts.units.size === 0) return NOTHING;
  const fitted: Rect[] = [];
  for (const id of parts.inside) {
    const found = lookup(doc, id);
    if (
      found?.kind === 'group' &&
      !parts.boxes.has(id) &&
      !parts.units.has(id) &&
      args.boxes?.[id]
    )
      fitted.push(args.boxes[id] as Rect);
  }
  const bounds = around([
    ...parts.boxes.values(),
    ...parts.units.values(),
    ...fitted,
  ]) as Rect;
  // Twice the centre, the line every place is mirrored across.
  const c2 = across ? 2 * bounds.x + bounds.w : 2 * bounds.y + bounds.h;
  const mirrorPoint = (p: Point): Point =>
    across ? { x: round2(c2 - p.x), y: p.y } : { x: p.x, y: round2(c2 - p.y) };
  /** How far a box drawn at `b` moves when mirrored. */
  const shiftOf = (b: Rect): Point =>
    across
      ? { x: round2(c2 - 2 * b.x - b.w), y: 0 }
      : { x: 0, y: round2(c2 - 2 * b.y - b.h) };

  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const [id, drawn] of parts.boxes) {
    const found = lookup(doc, id);
    if (!found || found.kind === 'edge') continue;
    const by = shiftOf(drawn);
    const now = { ...drawn, x: drawn.x + by.x, y: drawn.y + by.y };
    moved.set(id, { was: drawn, now });
    const own = boxOf(doc, args.boxes, id) as Rect;
    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    if (by.x !== 0 || by.y !== 0) {
      set.x = round2(own.x + by.x);
      set.y = round2(own.y + by.y);
    }
    if (found.kind === 'node') {
      const el = found.el;
      if (parts.flagged.has(id) || parts.turned.has(id)) {
        const angle = angleOf(doc, el, ctx);
        if (angle !== 0) set.angle = normalAngle(-angle);
      }
      if (parts.flagged.has(id)) {
        if (el[flag] === true) unset.push(flag);
        else set[flag] = true;
      }
    }
    if (Object.keys(set).length === 0 && unset.length === 0) continue;
    ops.push({
      op: 'update',
      id,
      ...(Object.keys(set).length > 0 ? { set } : {}),
      ...(unset.length > 0 ? { unset } : {}),
    });
  }
  for (const [id, b] of parts.units) {
    const found = lookup(doc, id);
    if (found?.kind !== 'group') continue;
    const by = shiftOf(b);
    if (by.x === 0 && by.y === 0) continue;
    const el = found.el;
    // A unit drawn where layout placed it takes that box as its own, as a
    // move gives it.
    const set =
      el.x !== undefined && el.y !== undefined
        ? { x: round2(el.x + by.x), y: round2(el.y + by.y) }
        : {
            x: round2(b.x + by.x),
            y: round2(b.y + by.y),
            w: Math.round(b.w),
            h: Math.round(b.h),
          };
    ops.push({ op: 'update', id, set });
    moved.set(id, { was: b, now: { ...b, x: b.x + by.x, y: b.y + by.y } });
    for (const d of parts.inside) {
      if (!ancestors(doc, d).includes(id)) continue;
      const db = boxOf(doc, args.boxes, d);
      if (db)
        moved.set(d, {
          was: db,
          now: { ...db, x: db.x + by.x, y: db.y + by.y },
        });
    }
  }
  // Ends on what moves without a flip of its own.
  const plain = (id: Id) => parts.inside.has(id) && !parts.flagged.has(id);
  const whole = new Set<Id>();
  for (const e of doc.edges) {
    const fromIn = parts.inside.has(e.from);
    const toIn = parts.inside.has(e.to);
    if ((!fromIn && !toIn) || isLocked(ctx, e.id)) continue;
    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    if (plain(e.from)) mirroredEnd(e, 'from', flips, set);
    if (plain(e.to)) mirroredEnd(e, 'to', flips, set);
    if (e.from === e.to && plain(e.from)) {
      const side = mirrorSide(e.loopSide ?? 'right', flips);
      if (side !== (e.loopSide ?? 'right')) {
        if (side === 'right') unset.push('loopSide');
        else set.loopSide = side;
      }
    }
    if (fromIn && toIn) {
      whole.add(e.id);
      if (e.labelOffset !== undefined && e.labelOffset !== 0)
        set.labelOffset = -e.labelOffset;
    }
    if (Object.keys(set).length > 0 || unset.length > 0)
      ops.push({
        op: 'update',
        id: e.id,
        ...(Object.keys(set).length > 0 ? { set } : {}),
        ...(unset.length > 0 ? { unset } : {}),
      });
    if (fromIn && toIn && e.waypoints && e.waypoints.length > 0) {
      const op = bendOp(e, e.waypoints.map(mirrorPoint));
      if (op) ops.push(op);
    }
  }
  // A line with one end in the picture keeps the bends a move keeps.
  for (const op of bendOps(ctx, moved, args.boxes))
    if (!('id' in op) || !whole.has(op.id as Id)) ops.push(op);
  return ops.length === 0 ? NOTHING : { ops };
};
