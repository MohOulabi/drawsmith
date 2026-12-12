/* Commands that place things: moving, resizing, bending edges, aligning and
   distributing. They stand for direct manipulation, so locked elements are
   left where they are. */

import { normalAngle, resizedAbout, rotatedBounds } from '../geometry/angle';
import type { MovedBox } from '../geometry/bends';
import type { Rect } from '../geometry/types';
import { angleOf, mayTurn } from '../model/angle';
import { editingOf } from '../model/editing';
import { seatsMembers } from '../model/region';
import { isSeated, isStack, stackOf } from '../model/stack';
import type { DiagramDoc, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { bendOps } from './bends';
import { boxOf, type DrawnBoxes, type DrawnBoxesArgs } from './boxes';
import { editorGrid } from './document';
import type { TargetArgs } from './elements';
import { laneResize } from './lanes';
import {
  childrenOf,
  isLocked,
  lookup,
  targets,
  withDescendants,
} from './model';
import type {
  BoxesById,
  MoveQuestion,
  MoveSource,
  ResizeQuestion,
  ResizeSource,
} from './policy';
import { type ResizeSelectionArgs, selectionResized } from './resize-selection';
import { sequenceOf } from './sequence';
import { alignLifelineTops, spaceLifelines } from './sequence-lifeline';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** The nodes and groups among `ids` that a drag may carry: not edges, not
 *  locked, not a group that holds something locked, not a member of a
 *  stack or of a region whose rule seats its members (`isSeated`), whose
 *  place is the rule's, not a node without a position, and
 *  not a group with no position of its own that holds no node with one
 *  (where the layout places everything), unless it is a stack that no
 *  stack holds, whose corner is its own, or a region whose rule places its
 *  members and that stores its origin. */
function movable(ctx: CommandContext, ids: readonly Id[]): Id[] {
  return ids.filter(id => {
    const found = lookup(ctx.doc, id);
    if (!found || found.kind === 'edge' || isSeated(ctx.doc, id)) return false;
    // A region that places its members moves by its origin, as it stores
    // one once drawn.
    if (found.kind === 'group' && seatsMembers(found.el.layout?.name))
      return (
        found.el.x !== undefined &&
        !withDescendants(ctx.doc, [id]).some(d => isLocked(ctx, d))
      );
    if (found.kind === 'node')
      return found.el.x !== undefined && !isLocked(ctx, id);
    const held = withDescendants(ctx.doc, [id]);
    if (held.some(d => isLocked(ctx, d))) return false;
    return (
      found.el.x !== undefined ||
      isStack(found.el) ||
      held.some(d => {
        const el = lookup(ctx.doc, d);
        return el?.kind === 'node' && el.el.x !== undefined;
      })
    );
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

/** The box element `id` is drawn in on the page: a turned node's bounds,
 *  else its box as drawn. */
function drawnBounds(
  ctx: CommandContext,
  boxes: DrawnBoxes | undefined,
  id: Id
): Rect | undefined {
  const box = boxOf(ctx.doc, boxes, id);
  const found = lookup(ctx.doc, id);
  if (!box || found?.kind !== 'node') return box;
  const angle = angleOf(ctx.doc, found.el, ctx);
  return angle === 0 ? box : rotatedBounds({ ...box, angle });
}

/** Each of `ids` with the box it is drawn in before and after it moves by
 *  `by`. */
function shifted(
  ctx: CommandContext,
  ids: Iterable<Id>,
  by: Point,
  boxes: DrawnBoxes | undefined
): Map<Id, MovedBox> {
  const out = new Map<Id, MovedBox>();
  for (const id of ids) {
    const was = drawnBounds(ctx, boxes, id);
    if (was)
      out.set(id, { was, now: { ...was, x: was.x + by.x, y: was.y + by.y } });
  }
  return out;
}

/** Arguments of `moveBy`. */
export interface MoveArgs extends TargetArgs, DrawnBoxesArgs {
  /** The offset. */
  by: Point;
  /** When true and the document shows a grid, `by` counts grid cells, as
   *  the arrow keys move by one. Absent: canvas units. */
  grid?: boolean;
  /** Who asks for the move, as the store's `onMove` is told: `keys` for
   *  an arrow key, `pointer` for a drag, whose place the editor has asked
   *  about already. Absent: a command. @internal */
  source?: MoveSource | undefined;
}

/** The box round `a` and `b`. */
function around(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** Everything a move of `ids` carries, as `moveBy` moves it: each node
 *  and group, what each group holds, and the notes pinned to a moving
 *  lifeline. @internal */
export function carriedBy(doc: DiagramDoc, ids: readonly Id[]): Id[] {
  return [...carried(doc, ids)];
}

/** What `onMove` is asked about `moveBy` run with `args` in `ctx`, but
 *  `via`, which the asker adds: what the move carries and the box round
 *  it as drawn before and after. Undefined when the move moves nothing,
 *  or nothing it moves has a box. @internal */
export function moveQuestion(
  ctx: CommandContext,
  args: MoveArgs
): Omit<MoveQuestion, 'via'> | undefined {
  const by = args.by as Partial<Point> | undefined;
  if (
    typeof by?.x !== 'number' ||
    typeof by.y !== 'number' ||
    !Number.isFinite(by.x) ||
    !Number.isFinite(by.y) ||
    (by.x === 0 && by.y === 0)
  )
    return undefined;
  const ids = movable(ctx, targets(ctx, args.ids));
  if (ids.length === 0) return undefined;
  const all = carried(ctx.doc, ids);
  let from: Rect | undefined;
  for (const id of all) {
    const b = drawnBounds(ctx, args.boxes, id);
    if (!b) continue;
    from = from ? around(from, b) : b;
  }
  if (!from) return undefined;
  const grid = args.grid ? editorGrid(ctx.doc) : null;
  const step = grid && grid.style !== 'none' ? grid.size : 1;
  return {
    ids: [...all],
    from,
    to: { ...from, x: from.x + by.x * step, y: from.y + by.y * step },
    doc: ctx.doc,
  };
}

/**
 * Moves nodes and groups by an offset, as a drag does: each frame of a drag
 * is one `moveBy` with the distance since the last frame. A group carries
 * what it holds and nodes pinned to what moves come along. A line with
 * both ends moved is carried whole; one with a single moved end keeps its
 * bends but those it would now turn back at, or that the moved box covers.
 * A line at a node with no box (neither drawn nor whole in the document)
 * keeps its bends. A stack that no stack holds moves by its corner alone,
 * its members going with it as it seats them; one without bounds yet is
 * first given the box it is drawn at. A region whose rule places its
 * members (a mind map, a sequence diagram), and that no such region holds,
 * moves by its stored origin alone, and what it holds goes with it.
 */
export const moveBy: Command<MoveArgs> = (ctx, args) => {
  const ids = movable(ctx, targets(ctx, args.ids));
  if (ids.length === 0 || (args.by.x === 0 && args.by.y === 0)) return NOTHING;
  const grid = args.grid ? editorGrid(ctx.doc) : null;
  const step = grid && grid.style !== 'none' ? grid.size : 1;
  const by = { x: args.by.x * step, y: args.by.y * step };
  const moved = shifted(ctx, carried(ctx.doc, ids), by, args.boxes);
  const ops: Op[] = [];
  const rest: Id[] = [];
  for (const id of ids) {
    const found = lookup(ctx.doc, id);
    const el = found?.kind === 'group' ? found.el : undefined;
    if (el && seatsMembers(el.layout?.name)) {
      // A region whose rule places its members moves by its origin alone:
      // what it holds has no place of its own and follows it.
      if (el.x !== undefined && el.y !== undefined)
        ops.push({
          op: 'update',
          id,
          set: { x: el.x + by.x, y: el.y + by.y },
        });
      continue;
    }
    if (!isStack(el) || el?.x !== undefined) {
      rest.push(id);
      continue;
    }
    const b = boxOf(ctx.doc, args.boxes, id);
    if (!b) continue;
    // A stack drawn where layout seated it takes that box as its bounds.
    ops.push({
      op: 'update',
      id,
      set: {
        x: Math.round(b.x) + by.x,
        y: Math.round(b.y) + by.y,
        w: Math.round(b.w),
        h: Math.round(b.h),
      },
    });
  }
  if (rest.length > 0) ops.unshift({ op: 'move', ids: rest, by });
  return { ops: [...ops, ...bendOps(ctx, moved, args.boxes)] };
};

/** Arguments of `resize`. */
export interface ResizeArgs extends DrawnBoxesArgs, AskedResizeArgs {
  /** A node, or a group whose frame is resized. */
  id: Id;
  /** The new box. Absent: the box stays, as when only `stem` is given. */
  box?: Rect;
  /** For a lifeline of a sequence diagram: how long its tail is below its
   *  header, in canvas units (the document's `stem`); null gives the
   *  length back to the layout. Absent: the tail stays as it is. */
  stem?: number | null;
  /** The box it had where the change began, as the host's `onResize` is
   *  told: a drag's box at the press, whose frames each run from the
   *  box of the frame before. Absent: its box now. @internal */
  from?: Rect | undefined;
}

/** What the store adds to a resize command's arguments for the host's
 *  `onResize`. */
export interface AskedResizeArgs {
  /** Who asks for the resize, as the store's `onResize` is told: `keys`
   *  for a key, `pointer` for a drag of a handle, whose boxes the editor
   *  has asked about already. Absent: a command. @internal */
  source?: ResizeSource | undefined;
  /** The boxes the host's `onResize` answered, by id, written in place of
   *  the command's own for those elements. @internal */
  answered?: BoxesById | undefined;
}

/** One element a resize gives a new box: its own box (before turning)
 *  before, when it has one, and after. @internal */
export interface Resized {
  readonly id: Id;
  readonly from: Rect | undefined;
  readonly to: Rect;
}

/** The element `resize` gives a new box, or undefined where it writes
 *  none, or only a size the layout places (a lifeline's header, a note
 *  pinned to a lifeline). */
function resizeTarget(
  ctx: CommandContext,
  args: ResizeArgs
): Resized | undefined {
  const { id, box } = args;
  const found = lookup(ctx.doc, id);
  if (!found || found.kind === 'edge' || isLocked(ctx, id) || !box)
    return undefined;
  if (!editingOf(ctx.doc, id, ctx).byPosition) return undefined;
  if (stackOf(ctx.doc, id) || (found.kind === 'group' && isStack(found.el)))
    return undefined;
  return { id, from: args.from ?? boxOf(ctx.doc, args.boxes, id), to: box };
}

/** Gives a node or a group frame a new box. The node's lines keep their
 *  bends but those they would now turn back at, or that the new box
 *  covers. A stack and its members are sized and placed by the stack,
 *  and left as they are, and so is everything in a diagram whose layout
 *  sets every place itself (`editingOf(doc, id).byPosition` false), where a
 *  box written would move a topic out of its map or be drawn nowhere. A
 *  lifeline of a sequence diagram is the one exception: its header takes
 *  the width and height of `box` and never its place, which the layout
 *  gives, and its tail the length `stem` says. A note pinned to a lifeline
 *  takes the width and height of `box` the same way. A lane of a set of
 *  swimlanes (`lanesOf`) moves an edge it shares with its neighbours for
 *  them too (`laneResize`), so the set stays a set. */
export const resize: Command<ResizeArgs> = (ctx, args) => {
  const { id } = args;
  const found = lookup(ctx.doc, id);
  if (!found || found.kind === 'edge' || isLocked(ctx, id)) return NOTHING;
  const editing = editingOf(ctx.doc, id, ctx);
  if (
    found.kind === 'node' &&
    found.el.shape === 'lifeline' &&
    editing.drawnAs === 'sequence'
  )
    return lifelineSized(id, args.box, args.stem);
  // A note pinned to a lifeline is sized by hand and placed by the layout.
  if (
    found.kind === 'node' &&
    found.el.shape === 'note' &&
    found.el.lifeline !== undefined &&
    editing.drawnAs === 'sequence'
  )
    return lifelineSized(id, args.box, undefined);
  const target = resizeTarget(ctx, args);
  if (!target) return NOTHING;
  let box = args.answered?.[id] ?? target.to;
  // A lane's shared edges move for its neighbours too, so the set stays
  // a set.
  const lane =
    found.kind === 'group' ? laneResize(ctx, id, box, args.boxes) : undefined;
  if (lane) box = lane.box;
  const { x, y, w, h } = box;
  const ops: Op[] = [{ op: 'update', id, set: { x, y, w, h } }];
  if (lane) ops.push(...lane.ops);
  const was = boxOf(ctx.doc, args.boxes, id);
  if (found.kind === 'node' && was) {
    // A turned node's lines meet the box it is drawn in.
    const angle = angleOf(ctx.doc, found.el, ctx);
    const moved: MovedBox = {
      was: rotatedBounds({ ...was, angle }),
      now: rotatedBounds({ ...box, angle }),
    };
    ops.push(...bendOps(ctx, new Map([[id, moved]]), args.boxes));
  }
  return { ops };
};

/* A lifeline's header size and tail length, as `resize` writes them: a
   whole positive size, a whole length of at least 0, never a place. */
function lifelineSized(
  id: Id,
  box: Rect | undefined,
  stem: number | null | undefined
): CommandResult {
  const set: Record<string, number> = {};
  if (box && box.w > 0 && box.h > 0) {
    set.w = Math.round(box.w) || 1;
    set.h = Math.round(box.h) || 1;
  }
  if (typeof stem === 'number' && Number.isFinite(stem))
    set.stem = Math.max(0, Math.round(stem));
  const op: Op = { op: 'update', id };
  if (Object.keys(set).length > 0) op.set = set;
  if (stem === null) op.unset = ['stem'];
  return op.set || op.unset ? { ops: [op] } : NOTHING;
}

/** Arguments of `rotate`. */
export interface RotateArgs extends TargetArgs, DrawnBoxesArgs {
  /** The angle to give each node, in degrees clockwise about the centre of
   *  its own box; brought into 0 up to but not 360, and 0 takes the
   *  field away. */
  angle: number;
  /** False keeps each place as it is, even on a quarter turn, as a turn
   *  still being dragged does until it is let go. Absent: true. */
  whole?: boolean;
}

/**
 * Turns each target node to `angle` about the centre of its box, keeping
 * its box before turning. A node left on a quarter turn has its place
 * shifted so that the box it is drawn in starts on whole units (unless
 * `whole` is false), and a node given a quarter turn and turned back
 * stands where it stood. Locked nodes, members of
 * a stack, fork and join bars and every node of a diagram that places its
 * own nodes (`mayTurn`) are left as they are. A line at a turned node
 * loses the bends the box it is drawn in now covers.
 */
export const rotate: Command<RotateArgs> = (ctx, args) => {
  if (!Number.isFinite(args.angle)) return NOTHING;
  const angle = normalAngle(args.angle);
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'node' || isLocked(ctx, id)) continue;
    const el = found.el;
    if (!mayTurn(ctx.doc, el, ctx)) continue;
    const before = el.angle === undefined ? 0 : normalAngle(el.angle);
    const box = boxOf(ctx.doc, args.boxes, id);
    let shift: Point = { x: 0, y: 0 };
    if (
      args.whole !== false &&
      box &&
      el.x !== undefined &&
      el.y !== undefined &&
      angle % 90 === 0
    ) {
      const b = rotatedBounds({ ...box, angle });
      // A half unit rounds up while the box lies across and down while it
      // stands upright, so a quarter turn and back puts it where it was.
      const whole =
        angle % 180 === 0 ? (v: number) => Math.ceil(v - 0.5) : Math.round;
      shift = { x: whole(b.x) - b.x, y: whole(b.y) - b.y };
    }
    if (angle === before && shift.x === 0 && shift.y === 0) continue;
    const set: Record<string, number> = {};
    if (angle !== 0) set.angle = angle;
    if (shift.x !== 0 || shift.y !== 0) {
      set.x = round2((el.x as number) + shift.x);
      set.y = round2((el.y as number) + shift.y);
    }
    ops.push({
      op: 'update',
      id,
      set,
      ...(angle === 0 && el.angle !== undefined ? { unset: ['angle'] } : {}),
    });
    if (box) {
      const now = { ...box, x: box.x + shift.x, y: box.y + shift.y };
      moved.set(id, {
        was: rotatedBounds({ ...box, angle: before }),
        now: rotatedBounds({ ...now, angle }),
      });
    }
  }
  if (ops.length === 0) return NOTHING;
  return { ops: [...ops, ...bendOps(ctx, moved, args.boxes)] };
};

/* `n` to 0.01, as places off whole units are kept. */
function round2(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

/**
 * The place node `id`, drawn in `was`, takes when it takes the size `w` by
 * `h` and keeps its top left corner: for a turned node, the place that
 * keeps its own top left corner where it is drawn (`resizedAbout`), so
 * that it never creeps across the page; else none, the place it has.
 */
function cornerKept(
  ctx: CommandContext,
  id: Id,
  was: Rect | undefined,
  w: number,
  h: number
): Point | undefined {
  if (!was) return undefined;
  const found = lookup(ctx.doc, id);
  const angle = found?.kind === 'node' ? angleOf(ctx.doc, found.el, ctx) : 0;
  if (angle === 0) return undefined;
  const now = resizedAbout({ ...was, angle }, { x: 0, y: 0, w, h });
  return { x: now.x, y: now.y };
}

/** The box node `id` is drawn in on the page when its own box is `box`:
 *  its bounds when it is turned. */
function pageBox(ctx: CommandContext, id: Id, box: Rect): Rect {
  const found = lookup(ctx.doc, id);
  const angle = found?.kind === 'node' ? angleOf(ctx.doc, found.el, ctx) : 0;
  return angle === 0 ? box : rotatedBounds({ ...box, angle });
}

/** One node a resize that keeps corners changes: the fields it writes,
 *  and its own box before and after. */
interface Sizing extends Resized {
  readonly set: Record<string, number>;
}

/** The ops for `sizings`, each written as the host's `onResize` answered
 *  where it did, with the bends of their lines. */
function sizingOps(
  ctx: CommandContext,
  sizings: readonly Sizing[],
  args: DrawnBoxesArgs & AskedResizeArgs
): CommandResult {
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const { id, from, to, set } of sizings) {
    const answer = args.answered?.[id];
    const now = answer ?? to;
    if (from)
      moved.set(id, {
        was: pageBox(ctx, id, from),
        now: pageBox(ctx, id, now),
      });
    ops.push({
      op: 'update',
      id,
      set: answer
        ? { x: answer.x, y: answer.y, w: answer.w, h: answer.h }
        : set,
    });
  }
  if (ops.length === 0) return NOTHING;
  return { ops: [...ops, ...bendOps(ctx, moved, args.boxes)] };
}

/** One node's sizing to `w` by `h` from `was`, keeping its corner: the
 *  fields written, with `place` for a node whose place is layout's. */
function sizing(
  ctx: CommandContext,
  id: Id,
  was: Rect | undefined,
  w: number,
  h: number,
  place: Point | undefined
): Sizing {
  const set: Record<string, number> = { w, h };
  // A node placed by layout gets the place it is drawn at, so it grows
  // from there rather than being laid out again round its new size.
  if (place) {
    set.x = place.x;
    set.y = place.y;
  }
  const corner = cornerKept(ctx, id, was, w, h);
  if (corner) {
    set.x = corner.x;
    set.y = corner.y;
  }
  const to = was
    ? { x: set.x ?? was.x, y: set.y ?? was.y, w, h }
    : { x: set.x ?? 0, y: set.y ?? 0, w, h };
  return { id, from: was, to, set };
}

/** Arguments of `resizeBy`. */
export interface ResizeByArgs
  extends TargetArgs,
    DrawnBoxesArgs,
    AskedResizeArgs {
  /** How much wider (`x`) and taller (`y`), negative to shrink. */
  by: Point;
  /** When true and the document shows a grid, `by` counts grid cells, as
   *  Mod with an arrow key does. Absent: canvas units. */
  grid?: boolean;
  /** The least size each node may take, as the view measures its label
   *  at its new width. Absent: one unit. */
  least?: Readonly<Record<Id, { w: number; h: number }>>;
}

/** The nodes `resizeBy` changes, each with what it writes. */
function resizeBySizings(ctx: CommandContext, args: ResizeByArgs): Sizing[] {
  const by = args.by as Partial<Point> | undefined;
  if (typeof by?.x !== 'number' || typeof by.y !== 'number') return [];
  const grid = args.grid ? editorGrid(ctx.doc) : null;
  const step = grid && grid.style !== 'none' ? grid.size : 1;
  const out: Sizing[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'node' || isLocked(ctx, id) || isSeated(ctx.doc, id))
      continue;
    const el = found.el;
    const box = args.boxes?.[id];
    const was = boxOf(ctx.doc, args.boxes, id);
    const w0 = was?.w ?? el.w;
    const h0 = was?.h ?? el.h;
    if (w0 === undefined || h0 === undefined) continue;
    const least = args.least?.[id] ?? { w: 1, h: 1 };
    const w = Math.max(Math.ceil(least.w), w0 + by.x * step);
    const h = Math.max(Math.ceil(least.h), h0 + by.y * step);
    if (w === el.w && h === el.h) continue;
    out.push(sizing(ctx, id, was, w, h, el.x === undefined ? box : undefined));
  }
  return out;
}

/**
 * Makes the selected nodes wider or taller (or narrower and shorter) by
 * `by`, keeping their top-left corners (a turned node its own top left
 * corner, where it is drawn), as Mod with an arrow key does: a run of
 * presses is one undo step in the editor. Nodes already at their
 * least size in a direction stay so; locked nodes and members of a stack
 * stay as they are.
 */
export const resizeBy: Command<ResizeByArgs> = (ctx, args) =>
  sizingOps(ctx, resizeBySizings(ctx, args), args);

/** Arguments of `matchSize`. */
export interface MatchSizeArgs
  extends TargetArgs,
    DrawnBoxesArgs,
    AskedResizeArgs {
  /** Which to match. Absent: both. */
  size?: 'width' | 'height' | 'both';
}

/** The nodes `matchSize` changes, each with what it writes. */
function matchSizings(ctx: CommandContext, args: MatchSizeArgs): Sizing[] {
  const nodes = targets(ctx, args.ids).filter(
    id => lookup(ctx.doc, id)?.kind === 'node'
  );
  const sizeOf = (id: Id) => {
    const el = lookup(ctx.doc, id)?.el as { w?: number; h?: number };
    const box = boxOf(ctx.doc, args.boxes, id);
    const w = box?.w ?? el.w;
    const h = box?.h ?? el.h;
    return w === undefined || h === undefined ? null : { w, h };
  };
  const first = nodes[0];
  const to = first === undefined ? null : sizeOf(first);
  if (!to) return [];
  const which = args.size ?? 'both';
  const out: Sizing[] = [];
  for (const id of nodes.slice(1)) {
    if (isLocked(ctx, id) || isSeated(ctx.doc, id)) continue;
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
    const box = args.boxes?.[id];
    out.push(
      sizing(
        ctx,
        id,
        boxOf(ctx.doc, args.boxes, id),
        w,
        h,
        el.x === undefined ? box : undefined
      )
    );
  }
  return out;
}

/**
 * Gives every selected node the width, the height or both of the first
 * selected node, keeping its top-left corner (a turned node its own top
 * left corner, where it is drawn). Locked nodes and members of a stack
 * stay as they are.
 */
export const matchSize: Command<MatchSizeArgs> = (ctx, args) =>
  sizingOps(ctx, matchSizings(ctx, args), args);

/** What `onResize` is asked about the resize command `name` run with
 *  `args` in `ctx`, but `via`, which the asker adds: the elements it
 *  gives a new box, each with its own box before and after. Undefined
 *  for any other command, and when the command changes no box the host
 *  is asked about. @internal */
export function resizeQuestion(
  ctx: CommandContext,
  name: string,
  args: unknown
): Omit<ResizeQuestion, 'via'> | undefined {
  if (typeof args !== 'object' || args === null) return undefined;
  let changed: readonly Resized[];
  if (name === 'resize') {
    const t = resizeTarget(ctx, args as ResizeArgs);
    changed = t ? [t] : [];
  } else if (name === 'resizeBy')
    changed = resizeBySizings(ctx, args as ResizeByArgs);
  else if (name === 'matchSize')
    changed = matchSizings(ctx, args as MatchSizeArgs);
  else if (name === 'resizeSelection')
    changed = selectionResized(ctx, args as ResizeSelectionArgs);
  else return undefined;
  const ids: Id[] = [];
  const from: Record<Id, Rect> = {};
  const to: Record<Id, Rect> = {};
  for (const r of changed) {
    // An element with no box before is not asked about: there is no
    // change to judge.
    if (!r.from) continue;
    const a = r.from;
    const b = r.to;
    if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) continue;
    ids.push(r.id);
    from[r.id] = { x: a.x, y: a.y, w: a.w, h: a.h };
    to[r.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
  }
  return ids.length === 0 ? undefined : { ids, from, to, doc: ctx.doc };
}

/** Arguments of `setWaypoints`. */
export interface WaypointsArgs {
  /** The edge. */
  id: Id;
  /** Every bend point, in order. Empty or null: none, so the router
   *  decides. */
  waypoints: readonly Point[] | null;
}

/** Sets an edge's bend points; every waypoint edit sets the whole list.
 *  Sets none in a diagram whose layout draws every line (`editingOf`:
 *  a mind map or a sequence diagram), where a bend would not be kept;
 *  clearing them works everywhere. */
export const setWaypoints: Command<WaypointsArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'edge' || isLocked(ctx, args.id)) return NOTHING;
  const list = args.waypoints ?? [];
  if (list.length === 0)
    return found.el.waypoints === undefined
      ? NOTHING
      : { ops: [{ op: 'update', id: args.id, unset: ['waypoints'] }] };
  if (!editingOf(ctx.doc, args.id, ctx).bends) return NOTHING;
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
 *  with `at: null` gives it back to the placer. Not for a locked line, a
 *  sequence message, or a line in a diagram whose layout draws every line
 *  (`editingOf`), whose label's place is layout's. */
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
  if (!Number.isFinite(args.at) || !editingOf(ctx.doc, args.id, ctx).bends)
    return NOTHING;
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

/** Arguments of `align` and `distribute`. */
export interface ArrangeArgs extends TargetArgs, DrawnBoxesArgs {}

/** The movable units among the targets, with their boxes: a member of a
 *  stack is not one. */
function boxed(ctx: CommandContext, args: ArrangeArgs): [Id, Rect][] {
  const out: [Id, Rect][] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (!found || found.kind === 'edge' || isLocked(ctx, id)) continue;
    if (isSeated(ctx.doc, id)) continue;
    if (
      found.kind === 'group' &&
      withDescendants(ctx.doc, childrenOf(ctx.doc, id)).some(d =>
        isLocked(ctx, d)
      )
    )
      continue;
    // A turned node is lined up by the box it is drawn in.
    const box = drawnBounds(ctx, args.boxes, id);
    if (box) out.push([id, box]);
  }
  return out;
}

/** The targets when every node among them is a lifeline of a sequence
 *  diagram, which is spaced by room and lined up by its headers' drop,
 *  not by places; else null. Lines among the targets are passed over. */
function lifelineTargets(ctx: CommandContext, args: ArrangeArgs): Id[] | null {
  const out: Id[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (!found || found.kind === 'edge') continue;
    if (
      found.kind !== 'node' ||
      found.el.shape !== 'lifeline' ||
      !sequenceOf(ctx.doc, id, ctx.kinds)
    )
      return null;
    out.push(id);
  }
  return out.length > 0 ? out : null;
}

/** Where each lifeline of the diagram round `id` has its tail across, from
 *  the middle of its drawn box; ids with no box are left out. */
function stemsOf(
  ctx: CommandContext,
  id: Id,
  boxes: DrawnBoxes | undefined
): Record<Id, number> {
  const out: Record<Id, number> = {};
  for (const l of sequenceOf(ctx.doc, id, ctx.kinds)?.lifelines ?? []) {
    const b = boxOf(ctx.doc, boxes, l.id);
    if (b) out[l.id] = b.x + b.w / 2;
  }
  return out;
}

/** Ops that put each unit's box at its new top-left corner, with the
 *  bends of lines at what moved kept as a move keeps them. */
function place(
  ctx: CommandContext,
  moves: [Id, Rect, Point][],
  boxes: DrawnBoxes | undefined
): CommandResult {
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const [id, box, to] of moves) {
    const by = { x: to.x - box.x, y: to.y - box.y };
    if (by.x === 0 && by.y === 0) continue;
    for (const [m, change] of shifted(ctx, carried(ctx.doc, [id]), by, boxes))
      moved.set(m, change);
    const found = lookup(ctx.doc, id);
    // A node placed by layout has no position to move from; give it one,
    // its own corner moved as far as the box it is drawn in.
    if (found?.kind === 'node' && found.el.x === undefined) {
      const own = boxOf(ctx.doc, boxes, id);
      const turned = own && angleOf(ctx.doc, found.el, ctx) !== 0;
      ops.push({
        op: 'update',
        id,
        set: turned
          ? { x: round2(own.x + by.x), y: round2(own.y + by.y) }
          : { x: to.x, y: to.y },
      });
    } else ops.push({ op: 'move', ids: [id], by });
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

/** Lines up two or more nodes and groups on a side or a centre line, a
 *  turned node by the box it is drawn in. Centres are rounded to whole
 *  units. Lifelines of a sequence diagram are lined up by their headers
 *  alone: `top` puts them on one row (`alignLifelineTops`), and the other
 *  lines do nothing, since the order places them across. */
export const align: Command<AlignArgs> = (ctx, args) => {
  const lifelines = lifelineTargets(ctx, args);
  if (lifelines)
    return args.edge === 'top'
      ? alignLifelineTops(ctx, { ids: lifelines })
      : NOTHING;
  const units = boxed(ctx, args);
  if (units.length < 2) return NOTHING;
  const boxes = units.map(([, b]) => b);
  const horizontal = ['left', 'center', 'right'].includes(args.edge);
  let to: (b: Rect) => number;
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
 *  between the outermost two, rounded to whole units, a turned node by the
 *  box it is drawn in. Lifelines of a sequence diagram are spaced across
 *  by their tails (`spaceLifelines`, which needs the box of every lifeline
 *  of their diagram in `boxes`), and `v` does nothing for them. */
export const distribute: Command<DistributeArgs> = (ctx, args) => {
  const lifelines = lifelineTargets(ctx, args);
  if (lifelines)
    return args.axis === 'h'
      ? spaceLifelines(ctx, {
          ids: lifelines,
          stems: stemsOf(ctx, lifelines[0] as Id, args.boxes),
        })
      : NOTHING;
  const units = boxed(ctx, args);
  if (units.length < 3) return NOTHING;
  const h = args.axis === 'h';
  const center = (b: Rect) => (h ? b.x + b.w / 2 : b.y + b.h / 2);
  units.sort((a, b) => center(a[1]) - center(b[1]));
  const c0 = center((units[0] as [Id, Rect])[1]);
  const step =
    (center((units[units.length - 1] as [Id, Rect])[1]) - c0) /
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
