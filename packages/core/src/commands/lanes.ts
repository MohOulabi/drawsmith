/* Swimlanes: frames placed by hand edge to edge, one under another (lanes
   across the page, as rows) or side by side (lanes down the page, as
   columns), each the same size across. Nothing in the document names
   them lanes: a frame is a lane when a sibling frame of the same breadth
   meets it edge to edge in line with it. A lane keeps the steps it holds
   (they are its members, and move with it), so editing the lanes is
   moving whole frames along the set: a lane added after another, a copy
   of one, a lane taken away, or one moved to another place, the lanes
   after it moving along to make room or to close the gap. */

import type { MovedBox } from '../geometry/bends';
import type { Rect } from '../geometry/types';
import type { DiagramDoc, DiagramGroup, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { bendOps } from './bends';
import { boxOf, type DrawnBoxes, type DrawnBoxesArgs } from './boxes';
import { isLocked, lookup, withDescendants } from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** How far apart two edges may be and still meet, in canvas units. */
const MEETS = 1;

/** The lanes a lane belongs to, in the order they are drawn: top to
 *  bottom for rows, left to right for columns. */
export interface LaneSet {
  /** `down` for rows one under another, `across` for columns side by
   *  side: the way the lanes follow one another. */
  axis: 'down' | 'across';
  /** The lanes, as drawn along the axis. */
  lanes: readonly DiagramGroup[];
}

/** A frame placed by hand with a whole box, which a lane must be. */
function laneLike(g: DiagramGroup): g is DiagramGroup & Rect {
  return (
    g.frame !== false &&
    g.layout === undefined &&
    !g.hidden &&
    !g.collapsed &&
    g.x !== undefined &&
    g.y !== undefined &&
    g.w !== undefined &&
    g.h !== undefined
  );
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= MEETS;

/** The frames that meet `start` edge to edge along `axis`, in line with
 *  it and as broad, `start` among them, in drawn order. */
function chainOf(
  frames: readonly (DiagramGroup & Rect)[],
  start: DiagramGroup & Rect,
  axis: 'down' | 'across'
): (DiagramGroup & Rect)[] {
  const down = axis === 'down';
  const inLine = frames.filter(f =>
    down
      ? near(f.x, start.x) && near(f.w, start.w)
      : near(f.y, start.y) && near(f.h, start.h)
  );
  const lo = (f: Rect) => (down ? f.y : f.x);
  const hi = (f: Rect) => (down ? f.y + f.h : f.x + f.w);
  const chain = [start];
  for (let grew = true; grew; ) {
    grew = false;
    const first = chain[0] as DiagramGroup & Rect;
    const last = chain[chain.length - 1] as DiagramGroup & Rect;
    const before = inLine.find(
      f => !chain.includes(f) && near(hi(f), lo(first))
    );
    if (before) {
      chain.unshift(before);
      grew = true;
    }
    const after = inLine.find(f => !chain.includes(f) && near(lo(f), hi(last)));
    if (after) {
      chain.push(after);
      grew = true;
    }
  }
  return chain;
}

/**
 * The lanes the group `id` of `doc` is one of: two or more frames, each
 * placed by hand with a whole box, in the same group, one under another
 * with the same left edge and width, or side by side with the same top
 * edge and height, each meeting the next edge to edge. Undefined when
 * `id` is not such a frame.
 */
export function lanesOf(doc: DiagramDoc, id: Id): LaneSet | undefined {
  const found = lookup(doc, id);
  if (found?.kind !== 'group' || !laneLike(found.el)) return undefined;
  const start = found.el;
  const frames = (doc.groups ?? []).filter(
    (g): g is DiagramGroup & Rect => g.group === start.group && laneLike(g)
  );
  for (const axis of ['down', 'across'] as const) {
    const lanes = chainOf(frames, start, axis);
    if (lanes.length > 1) return { axis, lanes };
  }
  return undefined;
}

/** A lane's size along its set's axis. */
function sizeOf(set: LaneSet, lane: DiagramGroup): number {
  return (set.axis === 'down' ? lane.h : lane.w) ?? 0;
}

/** A step of `by` along the set's axis. */
function stepOf(set: LaneSet, by: number): Point {
  return set.axis === 'down' ? { x: 0, y: by } : { x: by, y: 0 };
}

/** Whether a lane's frame and everything it holds may move. */
function free(ctx: CommandContext, lane: Id): boolean {
  return !withDescendants(ctx.doc, [lane]).some(d => isLocked(ctx, d));
}

/** The ops that move each lane by its own step, with everything it holds,
 *  and drop the bends of lines between lanes that no longer hold. */
function moveLanes(
  ctx: CommandContext,
  steps: ReadonlyMap<Id, Point>,
  boxes: DrawnBoxes | undefined
): Op[] {
  const ops: Op[] = [];
  const moved = new Map<Id, MovedBox>();
  for (const [lane, by] of steps) {
    if (by.x === 0 && by.y === 0) continue;
    ops.push({ op: 'move', ids: [lane], by });
    for (const id of withDescendants(ctx.doc, [lane])) {
      const was = boxOf(ctx.doc, boxes, id);
      if (was)
        moved.set(id, {
          was,
          now: { ...was, x: was.x + by.x, y: was.y + by.y },
        });
    }
  }
  return [...ops, ...bendOps(ctx, moved, boxes)];
}

/** The lanes after the lane at `index` in reading order: after it along
 *  the axis, or for columns in a document that reads right to left, the
 *  ones drawn to its left. Each with the way they move to make room. */
function after(
  ctx: CommandContext,
  set: LaneSet,
  index: number
): { lanes: DiagramGroup[]; sign: 1 | -1 } {
  const rtl = set.axis === 'across' && ctx.doc.direction === 'RL';
  return rtl
    ? { lanes: set.lanes.slice(0, index), sign: -1 }
    : { lanes: set.lanes.slice(index + 1), sign: 1 };
}

/**
 * Adds an empty lane after the lane `id` in reading order, as broad and
 * as deep as it, with no title for the person to give one, and selects
 * it; the lanes after it move along to make room, with their steps. One
 * step. Nothing when a lane that would move holds something locked, or
 * the group round the lanes is locked. `frameSelection` runs this with
 * one lane selected. @internal
 */
export function addLane(
  ctx: CommandContext,
  id: Id,
  set: LaneSet,
  boxes?: DrawnBoxes
): CommandResult {
  const lane = set.lanes.find(l => l.id === id) as DiagramGroup & Rect;
  const parent = lane.group;
  if (parent !== undefined && isLocked(ctx, parent)) return NOTHING;
  const index = set.lanes.indexOf(lane);
  const later = after(ctx, set, index);
  if (later.lanes.some(l => !free(ctx, l.id))) return NOTHING;
  const size = sizeOf(set, lane);
  const by = stepOf(set, later.sign * size);
  const steps = new Map(later.lanes.map(l => [l.id, by] as const));
  const made = ctx.newId('group');
  const groups = ctx.doc.groups ?? [];
  const add: Op = {
    op: 'add',
    group: {
      id: made,
      label: '',
      ...(parent === undefined ? {} : { group: parent }),
      x: lane.x + by.x,
      y: lane.y + by.y,
      w: lane.w,
      h: lane.h,
    },
  };
  const at = groups.indexOf(lane) + 1;
  if (at < groups.length) add.at = at;
  return { ops: [...moveLanes(ctx, steps, boxes), add], select: [made] };
}

/** The ops that make room for a copy of lane `id` after it, and the step
 *  the copy is placed by; undefined when a lane that would move holds
 *  something locked. `duplicate` runs this with one lane selected.
 *  @internal */
export function roomForLane(
  ctx: CommandContext,
  id: Id,
  set: LaneSet,
  boxes?: DrawnBoxes
): { ops: Op[]; offset: Point } | undefined {
  const lane = set.lanes.find(l => l.id === id) as DiagramGroup;
  const later = after(ctx, set, set.lanes.indexOf(lane));
  if (later.lanes.some(l => !free(ctx, l.id))) return undefined;
  const offset = stepOf(set, later.sign * sizeOf(set, lane));
  const steps = new Map(later.lanes.map(l => [l.id, offset] as const));
  return { ops: moveLanes(ctx, steps, boxes), offset };
}

/** The ops that close the gaps the lanes in `going` leave in their sets:
 *  each lane that stays moves back by the size of the lanes that go
 *  before it in reading order. Lanes that hold something locked stay.
 *  `deleteElements` runs this. @internal */
export function closeLanes(
  ctx: CommandContext,
  going: ReadonlySet<Id>,
  boxes?: DrawnBoxes
): Op[] {
  const steps = new Map<Id, Point>();
  const seen = new Set<Id>();
  for (const id of going) {
    if (seen.has(id)) continue;
    const set = lanesOf(ctx.doc, id);
    if (!set) continue;
    for (const l of set.lanes) seen.add(l.id);
    const rtl = set.axis === 'across' && ctx.doc.direction === 'RL';
    const order = rtl ? [...set.lanes].reverse() : set.lanes;
    let gap = 0;
    for (const l of order) {
      if (going.has(l.id)) {
        gap += sizeOf(set, l);
        continue;
      }
      if (gap > 0 && free(ctx, l.id))
        steps.set(l.id, stepOf(set, (rtl ? 1 : -1) * gap));
    }
  }
  return moveLanes(ctx, steps, boxes);
}

/** Arguments of `moveLane`. */
export interface MoveLaneArgs extends DrawnBoxesArgs {
  /** The lane: a frame `lanesOf` finds among its set. */
  id: Id;
  /** Its new place among the lanes, counted without it in reading order:
   *  top to bottom for rows, and for columns left to right, or right to
   *  left in a document that reads that way. */
  index: number;
}

/**
 * Moves a swimlane to another place among its lanes, with the steps it
 * holds, as one step: the lanes are set edge to edge again from where
 * the first one starts, in the new order, each carrying what it holds,
 * and the bends of lines between lanes that no longer hold are dropped.
 * Nothing happens for a lane already at that place, or when a lane that
 * would move holds something locked.
 */
export const moveLane: Command<MoveLaneArgs> = (ctx, args) => {
  const set = lanesOf(ctx.doc, args.id);
  if (!set) return NOTHING;
  const rtl = set.axis === 'across' && ctx.doc.direction === 'RL';
  const reading = rtl ? [...set.lanes].reverse() : [...set.lanes];
  const lane = reading.find(l => l.id === args.id) as DiagramGroup & Rect;
  const now = reading.indexOf(lane);
  const others = reading.filter(l => l !== lane);
  const want = Math.max(
    0,
    Math.min(
      others.length,
      Math.floor(Number.isFinite(args.index) ? args.index : now)
    )
  );
  if (want === now) return NOTHING;
  others.splice(want, 0, lane);
  const drawn = rtl ? others.reverse() : others;
  const down = set.axis === 'down';
  const first = set.lanes[0] as DiagramGroup & Rect;
  let at = down ? first.y : first.x;
  const steps = new Map<Id, Point>();
  for (const l of drawn) {
    const from = (down ? l.y : l.x) ?? 0;
    if (from !== at) steps.set(l.id, stepOf(set, at - from));
    at += sizeOf(set, l);
  }
  for (const id of steps.keys()) if (!free(ctx, id)) return NOTHING;
  return { ops: moveLanes(ctx, steps, args.boxes) };
};
