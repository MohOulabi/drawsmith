/* Resizing several elements together, as dragging a handle of the box
   round a selection does: the box is given a new box, and every node's
   place and size, and every frame's that has bounds of its own, is scaled
   by the box's change about the point that stays, so the arrangement keeps
   its shape. Frames fitted round what they hold are fitted again, as
   always. Locked elements stay where they are. */

import { rotatedBounds } from '../geometry/angle';
import { keptBends, type MovedBox } from '../geometry/bends';
import type { Rect } from '../geometry/types';
import { angleOf } from '../model/angle';
import { editingReader } from '../model/editing';
import { lockedBy } from '../model/locked';
import { isSeated, isStack } from '../model/stack';
import type { DiagramDoc, DiagramGroup, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { bendOp } from './bends';
import { boxOf, type DrawnBoxesArgs, wholeBox } from './boxes';
import { editorGrid } from './document';
import type { TargetArgs } from './elements';
import type { AskedResizeArgs, Resized } from './geometry';
import { ancestors, childrenOf, isLocked, lookup, targets } from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** What a resize of several elements takes in. */
export interface ResizeParts {
  /** The targets that take part, outermost first in the order given:
   *  nodes and groups, never edges, none inside another. */
  readonly units: readonly Id[];
  /** The nodes, and the frames with bounds of their own, whose boxes are
   *  scaled: the units and what they hold. */
  readonly scaled: readonly Id[];
  /** The drawn frames fitted round what they hold, among the units and
   *  inside them, which are fitted again round their scaled members. */
  readonly fitted: readonly Id[];
}

/** A drawn frame whose author gave it a box: it is scaled as a node is. */
function bounded(g: DiagramGroup): boolean {
  return g.frame !== false && wholeBox(g) !== undefined;
}

/**
 * What resizing `ids` together scales: a node unless it is locked; a drawn
 * frame with everything it holds, unless it or anything in it is locked;
 * a group that is not drawn stands for its members, each by the same rule.
 * A stack and its members are never parts: the stack sizes and places
 * them. Edges are carried and are never parts. With `ignoreLocks`, locked
 * elements count as any other, as a program's own edit takes them.
 */
export function resizeParts(
  doc: DiagramDoc,
  ids: readonly Id[],
  ignoreLocks = false
): ResizeParts {
  const locked = (id: Id) => !ignoreLocks && lockedBy(doc, id) !== undefined;
  const given = new Set<Id>();
  for (const id of ids) {
    const kind = lookup(doc, id)?.kind;
    if (kind === 'node' || kind === 'group') given.add(id);
  }
  const units: Id[] = [];
  const scaled: Id[] = [];
  const fitted: Id[] = [];
  const seen = new Set<Id>();
  /** Whether anything in group `id`, or the group, is locked. */
  const holdsLocked = (id: Id): boolean => {
    if (locked(id)) return true;
    return childrenOf(doc, id).some(c =>
      lookup(doc, c)?.kind === 'group' ? holdsLocked(c) : locked(c)
    );
  };
  /** Takes `id` in; true when anything of it takes part. */
  const visit = (id: Id): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    const found = lookup(doc, id);
    if (!found || found.kind === 'edge') return false;
    // A stack sizes and places what it holds, and itself round them, and
    // a region whose rule places its members sizes them.
    if (isSeated(doc, id) || (found.kind === 'group' && isStack(found.el)))
      return false;
    if (found.kind === 'node') {
      if (locked(id)) return false;
      scaled.push(id);
      return true;
    }
    const g = found.el;
    if (g.frame === false) {
      if (locked(id)) return false;
      let any = false;
      for (const c of childrenOf(doc, id)) any = visit(c) || any;
      return any;
    }
    if (holdsLocked(id)) return false;
    if (bounded(g)) scaled.push(id);
    else fitted.push(id);
    for (const c of childrenOf(doc, id)) visit(c);
    return true;
  };
  for (const id of given) {
    if (ancestors(doc, id).some(a => given.has(a))) continue;
    if (visit(id)) units.push(id);
  }
  return { units, scaled, fitted };
}

/** Arguments of `resizeSelection`. */
export interface ResizeSelectionArgs
  extends TargetArgs,
    DrawnBoxesArgs,
    AskedResizeArgs {
  /** The new box round what is resized. */
  to: Rect;
  /** The box round what is resized before the change. Absent: the box
   *  round the boxes of the parts (`boxes`, else the document's). */
  from?: Rect;
  /** The bend points of lines before the change, for a drag that runs the
   *  command once a frame from where it started. Absent for a line: the
   *  document's. */
  waypoints?: Readonly<Record<Id, readonly Point[]>>;
  /** The least size each node or frame may take, as the view measures
   *  its label or title. Absent: one unit. The box stops shrinking along
   *  an axis when any part would go below its own least size there, so
   *  the arrangement never changes shape. */
  least?: Readonly<Record<Id, { w: number; h: number }>>;
  /** When true and the document shows a grid, the edges of `to` that
   *  moved are put on the nearest grid line first. */
  grid?: boolean;
}

/* `n` to 0.01, as the places of turned nodes are kept. */
function round2(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

/** The scale along one axis after the least sizes: never below what
 *  keeps every part at its least, unless the parts are below it already,
 *  when the scale is kept from shrinking them further. */
function clampScale(k: number, least: number): number {
  return Math.max(k, Math.min(1, least));
}

/** The new start and size along one axis for scale `k`, about the point
 *  the asked change holds still. */
function axis(
  from0: number,
  fromSize: number,
  to0: number,
  toSize: number,
  k: number
): [number, number] {
  const asked = fromSize > 0 ? toSize / fromSize : 1;
  if (k === asked) return [to0, toSize];
  // The point that stays: where start maps to itself under the asked
  // change. A change that only moves holds nothing still, and its scale
  // is never clamped.
  const still = (to0 - from0 * asked) / (1 - asked);
  return [still + (from0 - still) * k, fromSize * k];
}

/** One part as `resizeSelection` plans it: its own box before and
 *  after, and the box it is drawn in on the page before and after. */
interface Planned extends Resized {
  readonly was: Rect;
  readonly now: Rect;
}

/** What `resizeSelection` plans: the parts, each part's change, the
 *  angles of turned parts and how a point is mapped. */
interface Plan {
  readonly parts: ResizeParts;
  readonly sized: readonly Planned[];
  readonly angles: ReadonlyMap<Id, number>;
  readonly mapPoint: (p: Point) => Point;
}

/** What `resizeSelection` with `args` does in `ctx`, worked out once for
 *  the command and for the host's `onResize`; undefined when it resizes
 *  nothing. */
function planned(
  ctx: CommandContext,
  args: ResizeSelectionArgs
): Plan | undefined {
  const doc = ctx.doc;
  // What a region's rule places is the rule's to size.
  const editing = editingReader(doc, ctx);
  const ids = targets(ctx, args.ids).filter(id => editing(id).byPosition);
  const parts = resizeParts(doc, ids, ctx.ignorePolicy);
  if (parts.scaled.length === 0) return undefined;
  // A turned node takes part by the box it is drawn in.
  const start = new Map<Id, Rect>();
  const angles = new Map<Id, number>();
  for (const id of parts.scaled) {
    const b = boxOf(doc, args.boxes, id);
    if (!b || !(b.w > 0 && b.h > 0)) continue;
    const found = lookup(doc, id);
    const angle = found?.kind === 'node' ? angleOf(doc, found.el, ctx) : 0;
    if (angle !== 0) angles.set(id, angle);
    start.set(id, angle === 0 ? b : rotatedBounds({ ...b, angle }));
  }
  /** The least size of part `id` along the page: across for a node
   *  turned a quarter or three quarters. */
  const leastOf = (id: Id): { w: number; h: number } | undefined => {
    const l = args.least?.[id];
    const angle = angles.get(id);
    return l && (angle === 90 || angle === 270) ? { w: l.h, h: l.w } : l;
  };
  if (start.size === 0) return undefined;
  let from = args.from;
  if (!from) {
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    const take = (b: Rect) => {
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    };
    for (const b of start.values()) take(b);
    for (const id of parts.fitted) {
      const b = args.boxes?.[id];
      if (b) take(b);
    }
    from = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  let to = args.to;
  const grid = args.grid ? editorGrid(doc) : null;
  if (grid && grid.style !== 'none') {
    const g = grid.size;
    const on = (v: number, was: number) =>
      v === was ? v : Math.round(v / g) * g;
    const l = on(to.x, from.x);
    const t = on(to.y, from.y);
    const r = on(to.x + to.w, from.x + from.w);
    const b = on(to.y + to.h, from.y + from.h);
    to = { x: l, y: t, w: Math.max(0, r - l), h: Math.max(0, b - t) };
  }
  if (from.w <= 0 || from.h <= 0) return undefined;
  // The least scale on each axis that keeps every part at its least.
  let leastX = 0;
  let leastY = 0;
  for (const [id, b] of start) {
    const l = leastOf(id);
    leastX = Math.max(leastX, Math.max(1, l?.w ?? 1) / b.w);
    leastY = Math.max(leastY, Math.max(1, l?.h ?? 1) / b.h);
  }
  const kx = clampScale(to.w / from.w, leastX);
  const ky = clampScale(to.h / from.h, leastY);
  const [tx, tw] = axis(from.x, from.w, to.x, to.w, kx);
  const [ty, th] = axis(from.y, from.h, to.y, to.h, ky);
  const mapX = (v: number) => Math.round(tx + (v - from.x) * (tw / from.w));
  const mapY = (v: number) => Math.round(ty + (v - from.y) * (th / from.h));
  const mapPoint = (p: Point): Point => ({ x: mapX(p.x), y: mapY(p.y) });
  /** The box to store for part `id` drawn in `now`: a turned node's own
   *  box about the same centre, its sides across for a quarter or three
   *  quarter turn; at any other angle it keeps its size, since a turned
   *  box stretched along the page is no longer a rectangle. */
  function ownBox(id: Id, now: Rect): Rect {
    const angle = angles.get(id);
    if (angle === undefined) return now;
    const was = boxOf(doc, args.boxes, id) as Rect;
    const across = angle === 90 || angle === 270;
    const [w, h] =
      angle % 90 !== 0
        ? [was.w, was.h]
        : across
          ? [now.h, now.w]
          : [now.w, now.h];
    const cx = now.x + now.w / 2;
    const cy = now.y + now.h / 2;
    return { x: round2(cx - w / 2), y: round2(cy - h / 2), w, h };
  }

  const sized: Planned[] = [];
  for (const [id, b] of start) {
    const x = mapX(b.x);
    const y = mapY(b.y);
    // Rounding never takes a part below its least size.
    const l = leastOf(id);
    const w = Math.max(1, Math.ceil((l?.w ?? 1) - 1e-6), mapX(b.x + b.w) - x);
    const h = Math.max(1, Math.ceil((l?.h ?? 1) - 1e-6), mapY(b.y + b.h) - y);
    const now = { x, y, w, h };
    sized.push({
      id,
      from: boxOf(doc, args.boxes, id),
      to: ownBox(id, now),
      was: b,
      now,
    });
  }
  return { parts, sized, angles, mapPoint };
}

/** Each part `resizeSelection` resizes, with its own box (before turning)
 *  before and after. @internal */
export function selectionResized(
  ctx: CommandContext,
  args: ResizeSelectionArgs
): readonly Resized[] {
  const to = (args as Partial<ResizeSelectionArgs>).to;
  if (typeof to !== 'object' || to === null) return [];
  return planned(ctx, args)?.sized ?? [];
}

/**
 * Scales the selected nodes and groups (or `ids`) from the box round them
 * to `to`: each node's place and size, and each frame's with bounds of its
 * own, is mapped by the change, rounded to whole units at its edges, so
 * gaps and sizes keep their proportions. A turned node is mapped by the
 * box it is drawn in and keeps its angle; one off a quarter turn only
 * moves with the change, keeping its size. Frames fitted round what they
 * hold are fitted again; a group that is not drawn stands for its members;
 * locked nodes, and frames holding one, stay as they are. A node placed or
 * sized by layout takes a stored box from `boxes`. Bend points of lines
 * with both ends resized are scaled with them; a line with one end
 * resized keeps the bend points a move of that end would keep. Text
 * size is not scaled. Running it again with the same box changes nothing.
 */
export const resizeSelection: Command<ResizeSelectionArgs> = (ctx, args) => {
  const plan = planned(ctx, args);
  if (!plan) return NOTHING;
  const doc = ctx.doc;
  const { parts, mapPoint } = plan;
  const ops: Op[] = [];
  const moved = new Set<Id>();
  const changed = new Map<Id, MovedBox>();
  for (const { id, to, was, now } of plan.sized) {
    const answer = args.answered?.[id];
    const set = answer ?? to;
    const el = lookup(doc, id)?.el as {
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    };
    if (el.x === set.x && el.y === set.y && el.w === set.w && el.h === set.h)
      continue;
    ops.push({
      op: 'update',
      id,
      set: { x: set.x, y: set.y, w: set.w, h: set.h },
    });
    moved.add(id);
    const angle = plan.angles.get(id);
    changed.set(id, {
      was,
      now: !answer
        ? now
        : angle === undefined
          ? answer
          : rotatedBounds({ ...answer, angle }),
    });
  }
  if (ops.length === 0) return NOTHING;
  // Frames fitted round what changed change with it.
  for (const id of parts.fitted) moved.add(id);
  for (const e of doc.edges) {
    const ends = Number(moved.has(e.from)) + Number(moved.has(e.to));
    if (ends === 0 || isLocked(ctx, e.id)) continue;
    const was = args.waypoints?.[e.id] ?? e.waypoints;
    let waypoints: readonly Point[];
    if (ends === 1) {
      // One end stays: the bends are kept as a move of that end keeps
      // them, judged from where the drag began. An end whose box is not
      // known here (a frame fitted round what changed) gives them up.
      if (!was || was.length === 0) continue;
      const judged = changed.has(e.from) || changed.has(e.to);
      waypoints = judged
        ? (keptBends({ ...e, waypoints: [...was] }, changed, id =>
            boxOf(doc, args.boxes, id)
          ) ?? [])
        : [];
    } else {
      if (!was || was.length === 0) continue;
      waypoints = was.map(mapPoint);
    }
    const op = bendOp(e, waypoints);
    if (op) ops.push(op);
  }
  return { ops };
};
