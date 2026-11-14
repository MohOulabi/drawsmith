/* The two ends of a line, and turning a line round. */

import { END_FIELDS } from '../model/ends';
import type { DiagramEdge } from '../model/types';
import type { Op } from '../ops/types';
import type { TargetArgs } from './elements';
import { isLocked, lookup, targets } from './model';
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
