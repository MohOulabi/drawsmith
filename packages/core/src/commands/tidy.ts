/* Tidy up: the diagram, or the selection, straightened where it is (see
   straighten.ts for the rules). It is plain arithmetic over the boxes as
   drawn, so it runs at once inside the command, as one change. Laying a
   diagram out again from scratch is Auto layout (auto-layout.ts).

   Nothing joins or leaves a frame. Locked nodes, and the members of
   locked frames, keep their places. Sequence diagrams and mind maps are
   placed by their own layouts, so there is nothing to tidy in them. */

import { keptBends, type MovedBox } from '../geometry/bends';
import type { Rect, Size } from '../geometry/types';
import { backdropIds } from '../model/backdrop';
import type { DiagramDoc, DiagramGroup, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { frameInsets, frameMinWidth } from '../routing/frames';
import { editorGrid } from './document';
import type { TargetArgs } from './elements';
import type { Box } from './geometry';
import { ancestors, isLocked, lookup, targets, withDescendants } from './model';
import { allows } from './policy';
import { straighten, type TidyBox } from './straighten';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `tidy`. */
export interface TidyArgs {
  /** The boxes of nodes and frames as drawn, for those whose place or
   *  size the document leaves to layout. Without one, an element counts
   *  only when the document gives its whole box. */
  boxes?: Readonly<Record<Id, Box>>;
  /** The size of each frame's title as drawn, so a frame is fitted round
   *  its members as layout fits it. Absent: frames are fitted as if they
   *  had no title. */
  titles?: Readonly<Record<Id, Size>>;
}

/** Arguments of `tidySelection`. */
export interface TidySelectionArgs extends TidyArgs, TargetArgs {}

/** Whether a document's own layout places its nodes: a sequence diagram
 *  or a mind map, which have nothing to tidy or resize together. */
export function placedByLayout(doc: DiagramDoc): boolean {
  return (
    doc.kind === 'sequence' ||
    doc.layout === 'radial' ||
    (!doc.layout && doc.kind === 'mindmap') ||
    doc.edges.some(e => e.variant === 'message') ||
    doc.nodes.some(n => n.shape === 'lifeline')
  );
}

/** A group drawn as a frame. */
function drawn(g: DiagramGroup): boolean {
  return g.frame !== false && !g.hidden;
}

function full(r: {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}): Rect | undefined {
  return r.x !== undefined &&
    r.y !== undefined &&
    r.w !== undefined &&
    r.h !== undefined
    ? { x: r.x, y: r.y, w: r.w, h: r.h }
    : undefined;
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
  const box = (
    id: Id,
    el: { x?: number; y?: number; w?: number; h?: number }
  ) => args.boxes?.[id] ?? full(el);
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
    isLocked(ctx, id) || ancestors(doc, id).some(a => isLocked(ctx, a));
  const parents: (Id | null)[] = [];
  for (const g of doc.groups ?? []) {
    const r = box(g.id, g);
    const up = home(g.id);
    if (!drawn(g) || !r || up === undefined) continue;
    const title = args.titles?.[g.id];
    const bounds = full(g);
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
              pad: frameInsets(title),
              minW: frameMinWidth(title),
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
    const r = box(n.id, n);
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
function write(ctx: CommandContext, boxes: TidyBox[], after: Rect[]): Op[] {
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
      shift.set(b.id, { x: dx, y: dy });
      ops.push({
        op: 'update',
        id: b.id,
        set: { x: Math.round(r.x), y: Math.round(r.y) },
      });
    } else if (found?.kind === 'group') {
      shift.set(b.id, resized ? 'changed' : { x: dx, y: dy });
      const g = found.el;
      if (!b.frame) {
        // A collapsed frame moves as one, with what it holds.
        ops.push({ op: 'move', ids: [b.id], by: { x: dx, y: dy } });
        for (const id of withDescendants(doc, [b.id]))
          if (!shift.has(id)) shift.set(id, { x: dx, y: dy });
      } else if (full(g)) {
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
    if (kept === e.waypoints) continue;
    if (!kept || kept.length === 0)
      ops.push({ op: 'update', id: e.id, unset: ['waypoints'] });
    else
      ops.push({
        op: 'update',
        id: e.id,
        set: { waypoints: kept.map(p => ({ x: p.x, y: p.y })) },
      });
  }
  return ops;
}

function run(ctx: CommandContext, args: TidyArgs, reach: Set<Id> | null) {
  if (placedByLayout(ctx.doc)) return NOTHING;
  const scene = sceneOf(ctx, args, reach);
  if (scene.free < (reach ? 2 : 1)) return NOTHING;
  const grid = editorGrid(ctx.doc);
  const after = straighten(scene.boxes, grid.style === 'none' ? 0 : grid.size);
  return { ops: write(ctx, scene.boxes, after) };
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
 * gives them), which nodes placed by layout need. A diagram already tidy
 * gives no change.
 */
export const tidy: Command<TidyArgs> = (ctx, args) => run(ctx, args, null);

/**
 * Straightens the selected nodes (or `ids`) among themselves; nothing
 * else moves. A selected node that would land on one that is not selected
 * is kept off it; the members of a frame that is not selected stay inside
 * the room it has, so it never grows. Needs two nodes free to move.
 */
export const tidySelection: Command<TidySelectionArgs> = (ctx, args) =>
  run(ctx, args, reachOf(ctx, args.ids));

/** Whether a tidy of the whole diagram (`whole`) or of the selection (or
 *  `ids`) has anything it may move, without working out where: for a
 *  control to say whether it is enabled. False while the policy keeps
 *  things from moving. */
export function canTidy(
  ctx: CommandContext,
  whole: boolean,
  ids?: readonly Id[]
): boolean {
  if (placedByLayout(ctx.doc) || !allows(ctx, 'move')) return false;
  const reach = whole ? null : reachOf(ctx, ids);
  let free = 0;
  const backdrops = backdropIds(ctx.doc);
  for (const n of ctx.doc.nodes) {
    if (n.hidden || backdrops.has(n.id) || (reach && !reach.has(n.id)))
      continue;
    if (
      isLocked(ctx, n.id) ||
      ancestors(ctx.doc, n.id).some(a => isLocked(ctx, a))
    )
      continue;
    if (++free >= (whole ? 1 : 2)) return true;
  }
  return false;
}
