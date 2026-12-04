/* The two ends of a line: turning a line round, and putting the ends of
   several lines on one point of a node, where lines that look alike run
   in as one, or taking them off it. */

import type { Side } from '../model';
import { isSide } from '../model/constants';
import { editingOf } from '../model/editing';
import {
  END_FIELDS,
  ENDS,
  type EndName,
  endOf,
  type MergeRefusal,
} from '../model/ends';
import { regionLines } from '../model/region';
import type { DiagramEdge, Id, PortName } from '../model/types';
import type { Op } from '../ops/types';
import { busKey, unlikeEnds } from '../routing/ends';
import type { ShapeRegistry } from '../shapes/registry';
import { boxOf, type DrawnBoxesArgs } from './boxes';
import type { TargetArgs } from './elements';
import { isLocked, lookup, targets } from './model';
import { policyAllows } from './policy';
import type { Command, CommandContext, CommandResult } from './types';

/** One field that belongs to an end of a line, as the pair of its `from`
 *  and `to` names, with what each means when absent where the two differ. */
export interface EndPair {
  readonly from: keyof DiagramEdge;
  readonly to: keyof DiagramEdge;
  /** The values an absent field stands for at the `from` and the `to`
   *  end, when they are not the same (heads); absent: an absent field
   *  means nothing at either end. */
  readonly absent?: readonly [unknown, unknown];
}

/**
 * Every field of a line that belongs to one of its ends, from
 * `END_FIELDS`. Reversing a line swaps each pair.
 */
export const END_PAIRS: readonly EndPair[] = (
  ['id', 'port', 'at', 'label', 'head'] as const
).map(k => ({
  from: END_FIELDS.from[k],
  to: END_FIELDS.to[k],
  ...(k === 'head' && { absent: ['none', 'solid'] as const }),
}));

const NOTHING: CommandResult = { ops: [] };

/** The op that turns line `e` round, or null when it would not change. */
function reversed(e: DiagramEdge): Op | null {
  const set: Partial<Record<keyof DiagramEdge, unknown>> = {};
  const unset: (keyof DiagramEdge)[] = [];
  const put = (
    key: keyof DiagramEdge,
    value: unknown,
    absent: unknown
  ): void => {
    if (value === undefined || value === absent) {
      if (e[key] !== undefined) unset.push(key);
    } else set[key] = value;
  };
  for (const p of END_PAIRS) {
    const [fa, ta] = p.absent ?? [undefined, undefined];
    const a = e[p.from] ?? fa;
    const b = e[p.to] ?? ta;
    put(p.from, b, fa);
    put(p.to, a, ta);
  }
  // Written even when the order cannot change: an update that moves an end
  // and says nothing of the bends gives them back to the router.
  if (e.waypoints && e.waypoints.length > 0)
    set.waypoints = [...e.waypoints].reverse();
  // A label's place is counted from the `from` end and its offset to the
  // left of travel, so both turn with the line and the label stays put.
  if (e.labelAt !== undefined) {
    set.labelAt = 1 - e.labelAt;
    if (e.labelOffset !== undefined && e.labelOffset !== 0)
      set.labelOffset = -e.labelOffset;
  }
  // Each value is a string, a number or a list of points, which compare
  // alike written out.
  const changed =
    unset.length > 0 ||
    (Object.keys(set) as (keyof DiagramEdge)[]).some(
      k => JSON.stringify(set[k]) !== JSON.stringify(e[k])
    );
  if (!changed) return null;
  return {
    op: 'update',
    id: e.id,
    ...(Object.keys(set).length > 0 ? { set } : {}),
    ...(unset.length > 0 ? { unset } : {}),
  } as Op;
}

/** The lines among the targets of `args` that `reverseEdge` would turn
 *  round: not messages, whose direction is the conversation, and not
 *  locked. Asked by the policy gate too. @internal */
export function reversible(
  ctx: CommandContext,
  args: TargetArgs
): DiagramEdge[] {
  const out: DiagramEdge[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'edge' || found.el.variant === 'message') continue;
    if (!isLocked(ctx, id)) out.push(found.el);
  }
  return out;
}

/**
 * Turns the selected lines round: each end's node, side or port, place
 * along its side, label and head go to the other end, bends are kept in
 * reverse order, and the middle label stays where it is drawn. Messages,
 * whose direction is the conversation, and locked lines are left alone.
 * Run through the store, a line the host's `canConnect` refuses the other
 * way round is left alone too (the policy gate asks for each line).
 */
export const reverseEdge: Command<TargetArgs> = (ctx, args) => {
  const ops: Op[] = [];
  for (const e of reversible(ctx, args)) {
    const op = reversed(e);
    if (op) ops.push(op);
  }
  return ops.length > 0 ? { ops } : NOTHING;
};

/** Arguments of `mergeEnds`: the lines (absent: the selection) and the
 *  boxes as drawn, which give an end with no side the side that faces
 *  its line's other end. */
export interface MergeEndsArgs extends TargetArgs, DrawnBoxesArgs {}

/** Arguments of `separateEnds`: the lines (absent: the selection), and
 *  which of their ends (absent: both). */
export interface SeparateEndsArgs extends TargetArgs {
  end?: EndName;
}

/** One end a merge or a separation writes: the line, the end, the side
 *  or port, and the place (undefined: none). @internal */
export interface EndPoint {
  id: Id;
  end: EndName;
  port: PortName;
  at: number | undefined;
}

/** One end of a line. */
interface LineEnd {
  edge: DiagramEdge;
  end: EndName;
}

/* `busKey` reads a shape only for an end on a named port, and is asked
   here only of ends on a side, so it is given none. */
const NO_SHAPES = {} as ShapeRegistry;

/** Whether end `e`, put on `side` with no place, is of a kind that runs
 *  in as one there by itself (an arrow's tail, a tree head, an org
 *  chart's parent end). */
function byItself(ctx: CommandContext, e: LineEnd, side: PortName): boolean {
  const f = END_FIELDS[e.end];
  const { [f.at]: _, ...edge } = { ...e.edge, [f.port]: side };
  return busKey(edge as DiagramEdge, e.end, ctx.doc, NO_SHAPES) !== undefined;
}

/** The side of node `id`'s box that faces the middle of `other`'s, by the
 *  boxes as drawn, else the document's; undefined without both. */
function facing(
  ctx: CommandContext,
  args: DrawnBoxesArgs,
  id: Id,
  other: Id
): Side | undefined {
  const a = boxOf(ctx.doc, args.boxes, id);
  const b = boxOf(ctx.doc, args.boxes, other);
  if (!a || !b) return undefined;
  const dx = (b.x + b.w / 2 - a.x - a.w / 2) / (a.w || 1);
  const dy = (b.y + b.h / 2 - a.y - a.h / 2) / (a.h || 1);
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'top' : 'bottom';
}

/** The lines among the targets whose ends a person may put on a point:
 *  not messages or self loops, not drawn by their layout, not locked,
 *  with the first reason one was left out. */
function lines(
  ctx: CommandContext,
  args: TargetArgs
): { lines: DiagramEdge[]; refusal: MergeRefusal | null } {
  const out: DiagramEdge[] = [];
  let refusal: MergeRefusal | null = null;
  const own = regionLines(ctx.doc);
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'edge' || found.el.from === found.el.to) continue;
    if (
      found.el.variant === 'message' ||
      own.has(id) ||
      !editingOf(ctx.doc, id, ctx).ends
    )
      refusal ??= 'layout';
    else if (isLocked(ctx, id)) refusal ??= 'locked';
    else out.push(found.el);
  }
  return { lines: out, refusal };
}

/** The ends `mergeEnds` would write, else the first reason it would write
 *  none. */
function mergePlan(
  ctx: CommandContext,
  args: MergeEndsArgs
): { writes: EndPoint[]; refusal: MergeRefusal | null } {
  const taken = lines(ctx, args);
  let refusal = taken.refusal;
  if (taken.lines.length < 2)
    return { writes: [], refusal: refusal ?? 'one-line' };
  // The ends on each node, in the order the lines were given.
  const on = new Map<Id, LineEnd[]>();
  for (const edge of taken.lines)
    for (const end of ENDS) {
      const found = lookup(ctx.doc, edge[end]);
      if (found?.kind !== 'node' || found.el.shape === 'bar') continue;
      const list = on.get(edge[end]);
      if (list) list.push({ edge, end });
      else on.set(edge[end], [{ edge, end }]);
    }
  const writes: EndPoint[] = [];
  let shared = false;
  for (const [id, ends] of on) {
    if (ends.length < 2) continue;
    shared = true;
    const anchor = ends[0] as LineEnd;
    const alike = ends.filter(e => {
      if (e === anchor) return true;
      const why = unlikeEnds(ctx.doc, anchor, e);
      refusal ??= why;
      return why === null;
    });
    if (alike.length < 2) continue;
    // The anchor's point as written, completed: a side with no place
    // where the ends do not run in as one by themselves, and no side at
    // all, take the middle.
    let { port, at } = endOf(anchor.edge, anchor.end);
    if (port === undefined) {
      port = facing(
        ctx,
        args,
        id,
        anchor.edge[anchor.end === 'from' ? 'to' : 'from']
      );
      if (port === undefined) {
        refusal ??= 'no-side';
        continue;
      }
      at = 0.5;
    } else if (isSide(port) && at === undefined && !byItself(ctx, anchor, port))
      at = 0.5;
    for (const e of alike) {
      const was = endOf(e.edge, e.end);
      if (was.port !== port || was.at !== at)
        writes.push({ id: e.edge.id, end: e.end, port, at });
    }
  }
  if (!shared) refusal ??= 'no-shared-node';
  return { writes, refusal: writes.length > 0 ? null : refusal };
}

/** The ends `mergeEnds` would write with `args`: each put on the point of
 *  the first line given that has an end on the same node. Asked by the
 *  policy gate too. @internal */
export function mergeable(
  ctx: CommandContext,
  args: MergeEndsArgs
): EndPoint[] {
  return mergePlan(ctx, args).writes;
}

/**
 * The first reason `mergeEnds` would change nothing with `args`, or null
 * when it would merge something: `off`, `one-line`, `locked`, `layout`,
 * `no-shared-node`, `no-side`, or the first way the ends differ.
 */
export function mergeRefusal(
  ctx: CommandContext,
  args: MergeEndsArgs
): MergeRefusal | null {
  return off(ctx) ?? mergePlan(ctx, args).refusal;
}

/** `off` while the policy keeps lines from being connected. */
function off(ctx: CommandContext): MergeRefusal | null {
  return ctx.ignorePolicy || policyAllows(ctx.policy, 'connect') ? null : 'off';
}

/** One update op for each line among `writes`, both its ends at once. */
function endOps(ctx: CommandContext, writes: readonly EndPoint[]): Op[] {
  const byLine = new Map<Id, EndPoint[]>();
  for (const w of writes) byLine.set(w.id, [...(byLine.get(w.id) ?? []), w]);
  const ops: Op[] = [];
  for (const [id, ws] of byLine) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'edge') continue;
    const set: Partial<Record<keyof DiagramEdge, unknown>> = {};
    const unset: (keyof DiagramEdge)[] = [];
    for (const w of ws) {
      const f = END_FIELDS[w.end];
      set[f.port] = w.port;
      if (w.at !== undefined) set[f.at] = w.at;
      else if (found.el[f.at] !== undefined) unset.push(f.at);
    }
    ops.push({
      op: 'update',
      id,
      set,
      ...(unset.length > 0 ? { unset } : {}),
    } as Op);
  }
  return ops;
}

/**
 * Puts the ends of the selected lines that are on one node on one point of
 * it, so that lines that look alike run into it as one line with one mark.
 * At each node two or more of them have an end on, the first line given
 * is the anchor: its named port, or its side and place, is taken as it
 * is; its side with no place is given the middle (`0.5`) unless the ends
 * run in as one there by themselves; with no side it gets the side that
 * faces its line's other end, from the boxes as drawn, at the middle.
 * Lines that differ from the anchor in their mark, dash, width, routing or
 * an end label are left alone; so are messages, self loops, lines a
 * layout draws itself and locked lines. One update op for each line.
 * Run through the store, a line whose end `canConnect` refuses on the
 * point is left alone too (the policy gate asks for each end).
 */
export const mergeEnds: Command<MergeEndsArgs> = (ctx, args) => {
  const ops = endOps(ctx, mergeable(ctx, args));
  return ops.length > 0 ? { ops } : NOTHING;
};

/** Whether another visible line has an end written on the point of `e`
 *  (the same node, side or port and place) that looks alike. */
function shares(ctx: CommandContext, e: LineEnd): boolean {
  const here = endOf(e.edge, e.end);
  return ctx.doc.edges.some(
    o =>
      o.id !== e.edge.id &&
      !o.hidden &&
      ENDS.some(end => {
        const there = endOf(o, end);
        return (
          there.id === here.id &&
          there.port === here.port &&
          there.at === here.at &&
          unlikeEnds(ctx.doc, e, { edge: o, end }) === null
        );
      })
  );
}

/** The ends `separateEnds` would write, else the first reason it would
 *  write none. */
function separatePlan(
  ctx: CommandContext,
  args: SeparateEndsArgs
): { writes: EndPoint[]; refusal: MergeRefusal | null } {
  const taken = lines(ctx, args);
  let refusal = taken.refusal;
  const writes: EndPoint[] = [];
  for (const edge of taken.lines)
    for (const end of args.end ? [args.end] : ENDS) {
      const e = { edge, end };
      const { port, at } = endOf(edge, end);
      if (port === undefined || !shares(ctx, e)) continue;
      if (!isSide(port)) refusal ??= 'named-port';
      else if (at === undefined) refusal ??= 'by-itself';
      else writes.push({ id: edge.id, end, port, at: undefined });
    }
  return {
    writes,
    refusal: writes.length > 0 ? null : (refusal ?? 'not-merged'),
  };
}

/**
 * The first reason `separateEnds` would change nothing with `args`, or
 * null when it would separate something: `off`, `locked`, `layout`, or
 * for the ends themselves `named-port`, `by-itself` and `not-merged`.
 */
export function separateRefusal(
  ctx: CommandContext,
  args: SeparateEndsArgs
): MergeRefusal | null {
  return off(ctx) ?? separatePlan(ctx, args).refusal;
}

/**
 * Takes the selected lines' ends off the points they share with alike
 * ends of other lines: each such end at a side and a place gives its
 * place back and keeps its side, which it shares with the other ends
 * there. `end` names one end; absent, both. The other lines stay where
 * they are. An end on a named port, which may mean something to a host,
 * and an end that runs in as one by itself at a side with no place, are
 * left alone, as are locked lines. One update op for each line.
 */
export const separateEnds: Command<SeparateEndsArgs> = (ctx, args) => {
  const ops = endOps(ctx, separatePlan(ctx, args).writes);
  return ops.length > 0 ? { ops } : NOTHING;
};
