/* Commands that place things: moving, resizing, bending edges, aligning and
   distributing. They stand for direct manipulation, so locked elements are
   left where they are. */

import type { MovedBox } from '../geometry/bends';
import type { Rect } from '../geometry/types';
import type { DiagramDoc, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { bendOps, boxOf } from './bends';
import { editorGrid } from './document';
import type { TargetArgs } from './elements';
import {
  childrenOf,
  isLocked,
  lookup,
  targets,
  withDescendants,
} from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** A box in canvas units: the same record as `Rect`. */
export type Box = Rect;

/** The nodes and groups among `ids` that a drag may carry: not edges, not
 *  locked, not a group that holds something locked, not a node without a
 *  position. */
function movable(ctx: CommandContext, ids: readonly Id[]): Id[] {
  return ids.filter(id => {
    const found = lookup(ctx.doc, id);
    if (!found || found.kind === 'edge') return false;
    if (found.kind === 'node')
      return found.el.x !== undefined && !isLocked(ctx, id);
    return !withDescendants(ctx.doc, [id]).some(d => isLocked(ctx, d));
  });
}

/** Everything a `move` of `ids` carries, as the op computes it. */
function carried(doc: DiagramDoc, ids: readonly Id[]): Set<Id> {
  const moved = new Set(withDescendants(doc, ids));
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of doc.nodes)
      if (!moved.has(n.id) && n.lifeline && moved.has(n.lifeline)) {
        moved.add(n.id);
        grew = true;
      }
  }
  return moved;
}

/** Each of `ids` with its box before and after it moves by `by`. */
function shifted(
  ctx: CommandContext,
  ids: Iterable<Id>,
  by: Point,
  boxes: Readonly<Record<Id, Box>> | undefined
): Map<Id, MovedBox> {
  const out = new Map<Id, MovedBox>();
  for (const id of ids) {
    const was = boxOf(ctx, id, boxes);
    if (was)
      out.set(id, { was, now: { ...was, x: was.x + by.x, y: was.y + by.y } });
  }
  return out;
}

/** Arguments of `moveBy`. */
export interface MoveArgs extends TargetArgs {
  /** The offset. */
  by: Point;
  /** When true and the document shows a grid, `by` counts grid cells, as
   *  the arrow keys move by one. Absent: canvas units. */
  grid?: boolean;
  /** Boxes of nodes whose size the document leaves to layout, as the view
   *  measured them, so the bends of lines with one moved end can be
   *  judged. Without one, such a line keeps its bends. */
  boxes?: Readonly<Record<Id, Box>>;
}

/**
 * Moves nodes and groups by an offset, as a drag does: each frame of a drag
 * is one `moveBy` with the distance since the last frame. A group carries
 * what it holds and nodes pinned to what moves come along. A line with
 * both ends moved is carried whole; one with a single moved end keeps its
 * bends but those it would now turn back at, or that the moved box covers.
 */
export const moveBy: Command<MoveArgs> = (ctx, args) => {
  const ids = movable(ctx, targets(ctx, args.ids));
  if (ids.length === 0 || (args.by.x === 0 && args.by.y === 0)) return NOTHING;
  const grid = args.grid ? editorGrid(ctx.doc) : null;
  const step = grid && grid.style !== 'none' ? grid.size : 1;
  const by = { x: args.by.x * step, y: args.by.y * step };
  const moved = shifted(ctx, carried(ctx.doc, ids), by, args.boxes);
  return {
    ops: [{ op: 'move', ids, by }, ...bendOps(ctx, moved, args.boxes)],
  };
};

/** Arguments of `resize`. */
export interface ResizeArgs {
  /** A node, or a group whose frame is resized. */
  id: Id;
  /** The new box. */
  box: Box;
  /** Boxes of nodes whose size or place the document leaves to layout, as
   *  the view measured them, so the bends of the node's lines can be
   *  judged. */
  boxes?: Readonly<Record<Id, Box>>;
}

/** Gives a node or a group frame a new box. The node's lines keep their
 *  bends but those they would now turn back at, or that the new box
 *  covers. */
export const resize: Command<ResizeArgs> = (ctx, args) => {
  const { id, box } = args;
  const found = lookup(ctx.doc, id);
  if (!found || found.kind === 'edge' || isLocked(ctx, id)) return NOTHING;
  const { x, y, w, h } = box;
  const ops: Op[] = [{ op: 'update', id, set: { x, y, w, h } }];
  const was = boxOf(ctx, id, args.boxes);
  if (found.kind === 'node' && was)
    ops.push(...bendOps(ctx, new Map([[id, { was, now: box }]]), args.boxes));
  return { ops };
};

/** Arguments of `resizeBy`. */
export interface ResizeByArgs extends TargetArgs {
  /** How much wider (`x`) and taller (`y`), negative to shrink. */
  by: Point;
  /** When true and the document shows a grid, `by` counts grid cells, as
   *  Mod with an arrow key does. Absent: canvas units. */
  grid?: boolean;
  /** Boxes of nodes whose size the document leaves to layout, as the view
   *  measured them. */
  boxes?: Readonly<Record<Id, Box>>;
  /** The least size each node may take, as the view measures its label
   *  at its new width. Absent: one unit. */
  least?: Readonly<Record<Id, { w: number; h: number }>>;
}

/**
 * Makes the selected nodes wider or taller (or narrower and shorter) by
 * `by`, keeping their top-left corners, as Mod with an arrow key does: a
 * run of presses is one undo step in the editor. Nodes already at their
 * least size in a direction stay so; locked nodes stay as they are.
 */
export const resizeBy: Command<ResizeByArgs> = (ctx, args) => {
  const grid = args.grid ? editorGrid(ctx.doc) : null;
  const step = grid && grid.style !== 'none' ? grid.size : 1;
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'node' || isLocked(ctx, id)) continue;
    const el = found.el;
    const box = args.boxes?.[id];
    const w0 = el.w ?? box?.w;
    const h0 = el.h ?? box?.h;
    if (w0 === undefined || h0 === undefined) continue;
    const least = args.least?.[id] ?? { w: 1, h: 1 };
    const w = Math.max(Math.ceil(least.w), w0 + args.by.x * step);
    const h = Math.max(Math.ceil(least.h), h0 + args.by.y * step);
    if (w === el.w && h === el.h) continue;
    const set: Record<string, number> = { w, h };
    // A node placed by layout gets the place it is drawn at, so it grows
    // from there rather than being laid out again round its new size.
    if (el.x === undefined && box) {
      set.x = box.x;
      set.y = box.y;
    }
    ops.push({ op: 'update', id, set });
    const was = boxOf(ctx, id, args.boxes);
    if (was) moved.set(id, { was, now: { ...was, w, h } });
  }
  if (ops.length === 0) return NOTHING;
  return { ops: [...ops, ...bendOps(ctx, moved, args.boxes)] };
};

/** Arguments of `matchSize`. */
export interface MatchSizeArgs extends TargetArgs {
  /** Which to match. Absent: both. */
  size?: 'width' | 'height' | 'both';
  /** Boxes of nodes whose size the document leaves to layout, as the view
   *  measured them. */
  boxes?: Readonly<Record<Id, Box>>;
}

/**
 * Gives every selected node the width, the height or both of the first
 * selected node, keeping its top-left corner. Locked nodes stay as they
 * are.
 */
export const matchSize: Command<MatchSizeArgs> = (ctx, args) => {
  const nodes = targets(ctx, args.ids).filter(
    id => lookup(ctx.doc, id)?.kind === 'node'
  );
  const sizeOf = (id: Id) => {
    const el = lookup(ctx.doc, id)?.el as { w?: number; h?: number };
    const box = args.boxes?.[id];
    const w = el.w ?? box?.w;
    const h = el.h ?? box?.h;
    return w === undefined || h === undefined ? null : { w, h };
  };
  const first = nodes[0];
  const to = first === undefined ? null : sizeOf(first);
  if (!to) return NOTHING;
  const which = args.size ?? 'both';
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const id of nodes.slice(1)) {
    if (isLocked(ctx, id)) continue;
    const now = sizeOf(id);
    if (!now) continue;
    const w = which === 'height' ? now.w : to.w;
    const h = which === 'width' ? now.h : to.h;
    const el = lookup(ctx.doc, id)?.el as {
      w?: number;
      h?: number;
      x?: number;
    };
    if (w === el.w && h === el.h) continue;
    const set: Record<string, number> = { w, h };
    const box = args.boxes?.[id];
    if (el.x === undefined && box) {
      set.x = box.x;
      set.y = box.y;
    }
    ops.push({ op: 'update', id, set });
    const was = boxOf(ctx, id, args.boxes);
    if (was) moved.set(id, { was, now: { ...was, w, h } });
  }
  if (ops.length === 0) return NOTHING;
  return { ops: [...ops, ...bendOps(ctx, moved, args.boxes)] };
};

/** Arguments of `setWaypoints`. */
export interface WaypointsArgs {
  /** The edge. */
  id: Id;
  /** Every bend point, in order. Empty or null: none, so the router
   *  decides. */
  waypoints: readonly Point[] | null;
}

/** Sets an edge's bend points; every waypoint edit sets the whole list. */
export const setWaypoints: Command<WaypointsArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'edge' || isLocked(ctx, args.id)) return NOTHING;
  const list = args.waypoints ?? [];
  if (list.length === 0)
    return found.el.waypoints === undefined
      ? NOTHING
      : { ops: [{ op: 'update', id: args.id, unset: ['waypoints'] }] };
  const waypoints = list.map(p => ({ x: p.x, y: p.y }));
  return { ops: [{ op: 'update', id: args.id, set: { waypoints } }] };
};

/** Arguments of the commands that change one bend point. */
export interface WaypointArgs {
  /** The edge. */
  id: Id;
  /** The bend point's index. */
  index: number;
  /** Where it goes. Not used by `removeWaypoint`. */
  at?: Point;
}

function editWaypoints(
  ctx: CommandContext,
  args: WaypointArgs,
  edit: (list: Point[]) => boolean
): CommandResult {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'edge') return NOTHING;
  const list = [...(found.el.waypoints ?? [])];
  if (!edit(list)) return NOTHING;
  return setWaypoints(ctx, { id: args.id, waypoints: list });
}

/** Moves one bend point. */
export const moveWaypoint: Command<WaypointArgs> = (ctx, args) =>
  editWaypoints(ctx, args, list => {
    if (!args.at || !list[args.index]) return false;
    list[args.index] = args.at;
    return true;
  });

/** Inserts a bend point before `index` (at the end when `index` is the
 *  number of points). */
export const addWaypoint: Command<WaypointArgs> = (ctx, args) =>
  editWaypoints(ctx, args, list => {
    if (!args.at || args.index < 0 || args.index > list.length) return false;
    list.splice(args.index, 0, args.at);
    return true;
  });

/** Removes one bend point; removing the last leaves the edge to the
 *  router. */
export const removeWaypoint: Command<WaypointArgs> = (ctx, args) =>
  editWaypoints(ctx, args, list => list.splice(args.index, 1).length > 0);

/** Gives edges back to the router: clears the bend points of the selected
 *  edges (or `ids`) that are not locked. */
export const clearWaypoints: Command<TargetArgs> = (ctx, args) => {
  const ops: Op[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind === 'edge' && found.el.waypoints && !isLocked(ctx, id))
      ops.push({ op: 'update', id, unset: ['waypoints'] });
  }
  return { ops };
};

/** Arguments of `setLabelAt`. */
export interface LabelAtArgs {
  /** The line. */
  id: Id;
  /** Where along the line its middle label's centre sits, by length: 0 at
   *  the `from` end, 1 at the `to` end. `null` gives the label back to the
   *  placer, unsetting its place and its offset. */
  at: number | null;
  /** How far to the side of the line, in canvas units, positive to the
   *  left of the direction of travel. Absent or 0: on the line. */
  offset?: number;
}

/** Sets the place of a line's middle label (`labelAt`, `labelOffset`), or
 *  with `at: null` gives it back to the placer. Not for a locked line or a
 *  sequence message, whose label's place is layout's. */
export const setLabelAt: Command<LabelAtArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'edge' || isLocked(ctx, args.id)) return NOTHING;
  const e = found.el;
  if (e.variant === 'message') return NOTHING;
  if (args.at === null) {
    const unset = (['labelAt', 'labelOffset'] as const).filter(
      k => e[k] !== undefined
    );
    return unset.length === 0
      ? NOTHING
      : { ops: [{ op: 'update', id: args.id, unset }] };
  }
  if (!Number.isFinite(args.at)) return NOTHING;
  const at = Math.max(0, Math.min(1, args.at));
  const offset =
    args.offset !== undefined && Number.isFinite(args.offset) ? args.offset : 0;
  if (e.labelAt === at && (e.labelOffset ?? 0) === offset) return NOTHING;
  return {
    ops: [
      offset === 0
        ? {
            op: 'update',
            id: args.id,
            set: { labelAt: at },
            ...(e.labelOffset !== undefined ? { unset: ['labelOffset'] } : {}),
          }
        : {
            op: 'update',
            id: args.id,
            set: { labelAt: at, labelOffset: offset },
          },
    ],
  };
};

/** Arguments of `setMessageY`. */
export interface MessageYArgs {
  /** The message edge. */
  id: Id;
  /** Vertical position of its line. */
  y: number;
}

/** Drags a sequence message up or down. */
export const setMessageY: Command<MessageYArgs> = (ctx, { id, y }) => {
  const found = lookup(ctx.doc, id);
  if (found?.kind !== 'edge' || found.el.variant !== 'message') return NOTHING;
  if (isLocked(ctx, id) || found.el.y === y) return NOTHING;
  return { ops: [{ op: 'update', id, set: { y } }] };
};

/** Arguments of `align` and `distribute`. */
export interface ArrangeArgs extends TargetArgs {
  /** Boxes of elements whose size or position the document leaves to
   *  layout, as the view measured them. Without one, an element counts only
   *  when the document gives its whole box. */
  boxes?: Readonly<Record<Id, Box>>;
}

/** The movable units among the targets, with their boxes. */
function boxed(ctx: CommandContext, args: ArrangeArgs): [Id, Box][] {
  const out: [Id, Box][] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (!found || found.kind === 'edge' || isLocked(ctx, id)) continue;
    if (
      found.kind === 'group' &&
      withDescendants(ctx.doc, childrenOf(ctx.doc, id)).some(d =>
        isLocked(ctx, d)
      )
    )
      continue;
    const { x, y, w, h } = found.el;
    const box =
      args.boxes?.[id] ??
      (x !== undefined && y !== undefined && w !== undefined && h !== undefined
        ? { x, y, w, h }
        : undefined);
    if (box) out.push([id, box]);
  }
  return out;
}

/** Ops that put each unit's box at its new top-left corner, with the
 *  bends of lines at what moved kept as a move keeps them. */
function place(
  ctx: CommandContext,
  moves: [Id, Box, Point][],
  boxes: Readonly<Record<Id, Box>> | undefined
): CommandResult {
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const [id, box, to] of moves) {
    const by = { x: to.x - box.x, y: to.y - box.y };
    if (by.x === 0 && by.y === 0) continue;
    for (const [m, change] of shifted(ctx, carried(ctx.doc, [id]), by, boxes))
      moved.set(m, change);
    const found = lookup(ctx.doc, id);
    // A node placed by layout has no position to move from; give it one.
    if (found?.kind === 'node' && found.el.x === undefined)
      ops.push({ op: 'update', id, set: { x: to.x, y: to.y } });
    else ops.push({ op: 'move', ids: [id], by });
  }
  return { ops: [...ops, ...bendOps(ctx, moved, boxes)] };
}

/** Which side or centre line `align` lines up. */
export type AlignEdge =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom';

/** Arguments of `align`. */
export interface AlignArgs extends ArrangeArgs {
  /** The line to align on. */
  edge: AlignEdge;
}

function average(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Lines up two or more nodes and groups on a side or a centre line. Centres
 *  are rounded to whole units. */
export const align: Command<AlignArgs> = (ctx, args) => {
  const units = boxed(ctx, args);
  if (units.length < 2) return NOTHING;
  const boxes = units.map(([, b]) => b);
  const horizontal = ['left', 'center', 'right'].includes(args.edge);
  let to: (b: Box) => number;
  if (args.edge === 'left') {
    const m = Math.min(...boxes.map(b => b.x));
    to = () => m;
  } else if (args.edge === 'right') {
    const m = Math.max(...boxes.map(b => b.x + b.w));
    to = b => m - b.w;
  } else if (args.edge === 'center') {
    const m = average(boxes.map(b => b.x + b.w / 2));
    to = b => Math.round(m - b.w / 2);
  } else if (args.edge === 'top') {
    const m = Math.min(...boxes.map(b => b.y));
    to = () => m;
  } else if (args.edge === 'bottom') {
    const m = Math.max(...boxes.map(b => b.y + b.h));
    to = b => m - b.h;
  } else {
    const m = average(boxes.map(b => b.y + b.h / 2));
    to = b => Math.round(m - b.h / 2);
  }
  return place(
    ctx,
    units.map(([id, b]) => [
      id,
      b,
      horizontal ? { x: to(b), y: b.y } : { x: b.x, y: to(b) },
    ]),
    args.boxes
  );
};

/** Arguments of `distribute`. */
export interface DistributeArgs extends ArrangeArgs {
  /** `h` spaces centres evenly left to right, `v` top to bottom. */
  axis: 'h' | 'v';
}

/** Spaces three or more nodes and groups so their centres are evenly apart
 *  between the outermost two, rounded to whole units. */
export const distribute: Command<DistributeArgs> = (ctx, args) => {
  const units = boxed(ctx, args);
  if (units.length < 3) return NOTHING;
  const h = args.axis === 'h';
  const center = (b: Box) => (h ? b.x + b.w / 2 : b.y + b.h / 2);
  units.sort((a, b) => center(a[1]) - center(b[1]));
  const c0 = center((units[0] as [Id, Box])[1]);
  const step =
    (center((units[units.length - 1] as [Id, Box])[1]) - c0) /
    (units.length - 1);
  return place(
    ctx,
    units.map(([id, b], i) => {
      const at = Math.round(c0 + i * step - (h ? b.w : b.h) / 2);
      return [id, b, h ? { x: at, y: b.y } : { x: b.x, y: at }];
    }),
    args.boxes
  );
};
