/* Tidy up: the diagram, or the selection, straightened where it is (see
   straighten.ts for the rules). It is plain arithmetic over the boxes as
   drawn, so it runs at once inside the command, as one change. Laying a
   diagram out again from scratch is Auto layout (auto-layout.ts).

   Nothing joins or leaves a frame. Locked nodes, and the members of
   locked frames, keep their places, as does whatever a stack holds,
   whose place is the stack's. Mind maps are placed by their own
   layouts, so there is nothing to tidy in them. A sequence diagram keeps
   a person's spacing as room, which `tidySequence` tidies in the same
   step. */

import { rotatedBounds } from '../geometry/angle';
import { keptBends, type MovedBox } from '../geometry/bends';
import { frameLeast, frameRoom } from '../geometry/frame-room';
import type { Rect, Size } from '../geometry/types';
import { angleOf } from '../model/angle';
import { backdropIds } from '../model/backdrop';
import { editingOf, placesByHand } from '../model/editing';
import { isSeated, isStack } from '../model/stack';
import type { DiagramGroup, Id, Padding, Point } from '../model/types';
import type { Op } from '../ops/types';
import { bendOp } from './bends';
import { boxOf, type DrawnBoxes, type DrawnBoxesArgs, wholeBox } from './boxes';
import { editorGrid } from './document';
import type { TargetArgs } from './elements';
import { laneRefusal } from './lanes';
import { ancestors, isLocked, lookup, targets, withDescendants } from './model';
import { allows } from './policy';
import { holdsSpacing, tidySequence } from './sequence-tidy';
import { straighten, type TidyBox } from './straighten';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/* `n` to 0.01, as the places of turned nodes are kept. */
function round2(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

/** Arguments of `tidy`. */
export interface TidyArgs extends DrawnBoxesArgs {
  /** The size of each frame's title as drawn, so a frame is fitted round
   *  its members as layout fits it. Absent: frames are fitted as if they
   *  had no title. */
  titles?: Readonly<Record<Id, Size>>;
  /** The room inside a frame whose group gives no `style.padding`, as the
   *  theme gives it (`Sizes.framePadding`). Absent: the default room. */
  framePadding?: number | Padding;
}

/** Arguments of `tidySelection`. */
export interface TidySelectionArgs extends TidyArgs, TargetArgs {}

/** A group drawn as a frame. */
function drawn(g: DiagramGroup): boolean {
  return g.frame !== false && !g.hidden;
}

/** What a tidy works on: the boxes, and for each its element. */
interface Scene {
  boxes: TidyBox[];
  /** How many boxes in the selection (or the diagram) may move. */
  free: number;
}

/**
 * The boxes of the document as drawn, nested as its frames are. With
 * `reach`, only what it holds may move; everything else stays as it is
 * and is only kept clear of.
 */
function sceneOf(
  ctx: CommandContext,
  args: TidyArgs,
  reach: ReadonlySet<Id> | null
): Scene {
  const { doc } = ctx;
  const boxes: TidyBox[] = [];
  const at = new Map<Id, number>();
  const box = (id: Id) => boxOf(doc, args.boxes, id);
  // The nearest drawn frame round something, skipping groups not drawn;
  // undefined when it sits in a collapsed frame, which moves as one box.
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const home = (id: Id): Id | null | undefined => {
    let out: Id | null = null;
    for (const a of ancestors(doc, id)) {
      const g = groups.get(a);
      if (!g || !drawn(g)) continue;
      if (g.collapsed) return undefined;
      out ??= a;
    }
    return out;
  };
  const locked = (id: Id) =>
    isLocked(ctx, id) ||
    isSeated(doc, id) ||
    ancestors(doc, id).some(a => isStack(groups.get(a)));
  const parents: (Id | null)[] = [];
  for (const g of doc.groups ?? []) {
    const r = box(g.id);
    const up = home(g.id);
    if (!drawn(g) || !r || up === undefined) continue;
    const title = args.titles?.[g.id];
    const bounds = wholeBox(g);
    at.set(g.id, boxes.length);
    parents.push(up);
    boxes.push({
      id: g.id,
      parent: -1,
      at: { ...r },
      ...(g.collapsed
        ? {}
        : {
            frame: {
              pad: frameRoom(title, g.style?.padding ?? args.framePadding),
              minW: frameLeast(title, g.style?.padding ?? args.framePadding),
              ...(bounds ? { bounds } : {}),
            },
          }),
      ...(locked(g.id) ? { fixed: true } : {}),
      ...(reach && !reach.has(g.id) ? { still: true } : {}),
    });
  }
  let free = 0;
  // Backdrops are left where they are and nothing is kept clear of them.
  const backdrops = backdropIds(doc);
  for (const n of doc.nodes) {
    // A turned node is straightened by the box it is drawn in.
    const own = box(n.id);
    const angle = own ? angleOf(doc, n, ctx) : 0;
    const r = own && angle !== 0 ? rotatedBounds({ ...own, angle }) : own;
    const up = home(n.id);
    if (n.hidden || !r || up === undefined || backdrops.has(n.id)) continue;
    at.set(n.id, boxes.length);
    parents.push(up);
    const fixed = locked(n.id);
    const still = reach !== null && !reach.has(n.id);
    if (!fixed && !still) free++;
    boxes.push({
      id: n.id,
      parent: -1,
      at: { ...r },
      ...(fixed ? { fixed: true } : {}),
      ...(still ? { still: true } : {}),
    });
  }
  boxes.forEach((b, i) => {
    const p = parents[i];
    b.parent = p === null || p === undefined ? -1 : (at.get(p) ?? -1);
  });
  // A frame holding something that cannot move cannot move either.
  boxes.forEach(b => {
    if (!b.fixed || b.frame) return;
    for (let p = b.parent, d = 0; p >= 0 && d < boxes.length; d++) {
      const f = boxes[p] as TidyBox;
      f.fixed = true;
      p = f.parent;
    }
  });
  return { boxes, free };
}

type Shift = Point | 'changed' | null;

/** The ops that put each box where `after` says, carry the bends of the
 *  edges whose ends moved together and drop those a line with one end
 *  moved would now turn back at. */
function write(
  ctx: CommandContext,
  boxes: TidyBox[],
  after: Rect[],
  given: DrawnBoxes | undefined
): Op[] {
  const { doc } = ctx;
  const ops: Op[] = [];
  const shift = new Map<Id, Shift>();
  boxes.forEach((b, i) => {
    const r = after[i] as Rect;
    const dx = r.x - b.at.x;
    const dy = r.y - b.at.y;
    const resized = r.w !== b.at.w || r.h !== b.at.h;
    if (dx === 0 && dy === 0 && !resized) return;
    const found = lookup(doc, b.id);
    if (found?.kind === 'node') {
      // A turned node, straightened by its bounds, moves by as much as
      // they did, off whole units as its place may be.
      const own = angleOf(doc, found.el, ctx) !== 0 && boxOf(doc, given, b.id);
      const set = own
        ? { x: round2(own.x + dx), y: round2(own.y + dy) }
        : { x: Math.round(r.x), y: Math.round(r.y) };
      if (own && set.x === found.el.x && set.y === found.el.y) return;
      shift.set(b.id, { x: dx, y: dy });
      ops.push({ op: 'update', id: b.id, set });
    } else if (found?.kind === 'group') {
      shift.set(b.id, resized ? 'changed' : { x: dx, y: dy });
      const g = found.el;
      if (!b.frame) {
        // A collapsed frame moves as one, with what it holds.
        ops.push({ op: 'move', ids: [b.id], by: { x: dx, y: dy } });
        for (const id of withDescendants(doc, [b.id]))
          if (!shift.has(id)) shift.set(id, { x: dx, y: dy });
      } else if (wholeBox(g)) {
        ops.push({
          op: 'update',
          id: b.id,
          set: {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.w),
            h: Math.round(r.h),
          },
        });
      }
    }
  });
  if (shift.size === 0) return ops;
  // What happened to an edge's end: moved by an offset, changed (a frame
  // fitted again, or a group not drawn whose members moved), or nothing.
  const endShift = (id: Id): Shift => {
    const s = shift.get(id);
    if (s !== undefined) return s;
    const found = lookup(doc, id);
    if (found?.kind !== 'group') return null;
    return withDescendants(doc, [id]).some(d => shift.has(d))
      ? 'changed'
      : null;
  };
  // Each box that changed, before and after, for the bends of lines with
  // one end that moved on its own.
  const moved = new Map<Id, MovedBox>();
  const drawnAt = new Map<Id, Rect>();
  boxes.forEach((b, i) => {
    drawnAt.set(b.id, b.at);
    const r = after[i] as Rect;
    if (r.x !== b.at.x || r.y !== b.at.y || r.w !== b.at.w || r.h !== b.at.h)
      moved.set(b.id, { was: b.at, now: r });
  });
  for (const e of doc.edges) {
    if (!e.waypoints || isLocked(ctx, e.id)) continue;
    const a = endShift(e.from);
    const b = endShift(e.to);
    if (a === null && b === null) continue;
    if (
      a !== null &&
      b !== null &&
      a !== 'changed' &&
      b !== 'changed' &&
      a.x === b.x &&
      a.y === b.y
    ) {
      ops.push({
        op: 'update',
        id: e.id,
        set: {
          waypoints: e.waypoints.map(p => ({
            ...p,
            x: Math.round(p.x + a.x),
            y: Math.round(p.y + a.y),
          })),
        },
      });
      continue;
    }
    // An end whose box is not known (a group that is not drawn, round
    // members that moved) leaves nothing to judge the bends by.
    const known = (id: Id, s: Shift) => s === null || moved.has(id);
    const kept =
      known(e.from, a) && known(e.to, b)
        ? keptBends(e, moved, id => drawnAt.get(id))
        : [];
    const op = bendOp(e, kept);
    if (op) ops.push(op);
  }
  return ops;
}

function run(ctx: CommandContext, args: TidyArgs, reach: Set<Id> | null) {
  // Tidying fits each frame round its members, which would take a set of
  // swimlanes apart: they are left as they are.
  if (laneRefusal(ctx.doc, reach ? [...reach] : undefined)) return NOTHING;
  const ops = [...spacing(ctx, args, reach)];
  if (!editingOf(ctx.doc, null, ctx).byPosition)
    return ops.length > 0 ? { ops } : NOTHING;
  const scene = sceneOf(ctx, args, reach);
  if (scene.free >= (reach ? 2 : 1)) {
    const grid = editorGrid(ctx.doc);
    const after = straighten(
      scene.boxes,
      grid.style === 'none' ? 0 : grid.size
    );
    ops.unshift(...write(ctx, scene.boxes, after, args.boxes));
  }
  return ops.length > 0 ? { ops } : NOTHING;
}

/** The spacing of the sequence diagrams within reach tidied
 *  (`tidySequence`), each message's line read from its drawn box. */
function spacing(
  ctx: CommandContext,
  args: TidyArgs,
  reach: Set<Id> | null
): readonly Op[] {
  if (!ctx.doc.nodes.some(n => n.shape === 'lifeline')) return [];
  const lines: Record<Id, number> = {};
  if (args.boxes)
    for (const e of ctx.doc.edges) {
      const b = args.boxes[e.id];
      if (e.variant === 'message' && b) lines[e.id] = b.y;
    }
  return tidySequence(ctx, {
    ...(reach ? { ids: [...reach] } : {}),
    ...(args.boxes ? { boxes: args.boxes, lines } : {}),
  }).ops;
}

/** The ids a tidy of the selection (or `ids`) may move: what is selected
 *  and everything inside it. */
function reachOf(ctx: CommandContext, ids?: readonly Id[]): Set<Id> {
  return new Set(withDescendants(ctx.doc, targets(ctx, ids)));
}

/**
 * Straightens the whole diagram where it is: rows level, columns in line,
 * nearly equal gaps equal, overlaps parted, frames fitted round their
 * members, each node moved as little as that needs; order and membership
 * kept; locked nodes stay. `boxes` are the boxes as drawn (the session
 * gives them), which nodes placed by layout need. A sequence diagram's
 * spacing is tidied in the same step (`tidySequence`), each message's line
 * read from its box in `boxes`. A diagram already tidy gives no change,
 * and so does one with swimlanes (`laneRefusal`), until a layout for
 * lanes exists.
 */
export const tidy: Command<TidyArgs> = (ctx, args) => run(ctx, args, null);

/**
 * Straightens the selected nodes (or `ids`) among themselves; nothing
 * else moves. A selected node that would land on one that is not selected
 * is kept off it; the members of a frame that is not selected stay inside
 * the room it has, so it never grows. Needs two nodes free to move. A
 * selection that reaches a swimlane is left as it is (`laneRefusal`).
 */
export const tidySelection: Command<TidySelectionArgs> = (ctx, args) =>
  run(ctx, args, reachOf(ctx, args.ids));

/** Whether a tidy of the whole diagram (`whole`) or of the selection (or
 *  `ids`) has anything it may move, without working out where: for a
 *  control to say whether it is enabled. False while the policy keeps
 *  things from moving, and where no node is placed by hand
 *  (`placesByHand`: every place is the layout's or a stack's) and no
 *  sequence diagram within reach holds spacing a person gave; false too
 *  for a diagram with swimlanes, or a selection that reaches one
 *  (`laneRefusal`). */
export function canTidy(
  ctx: CommandContext,
  whole: boolean,
  ids?: readonly Id[]
): boolean {
  if (!allows(ctx, 'move')) return false;
  const reach = whole ? null : reachOf(ctx, ids);
  if (laneRefusal(ctx.doc, reach ? [...reach] : undefined)) return false;
  if (holdsSpacing(ctx, reach)) return true;
  if (!placesByHand(ctx.doc, ctx)) return false;
  let free = 0;
  const backdrops = backdropIds(ctx.doc);
  for (const n of ctx.doc.nodes) {
    if (
      n.hidden ||
      backdrops.has(n.id) ||
      isSeated(ctx.doc, n.id) ||
      (reach && !reach.has(n.id))
    )
      continue;
    if (isLocked(ctx, n.id)) continue;
    if (++free >= (whole ? 1 : 2)) return true;
  }
  return false;
}
