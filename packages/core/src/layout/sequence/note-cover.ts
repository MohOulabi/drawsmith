/* Which lifelines a note belongs to. A note is drawn in a row of its own,
   so this decides only where it sits across the diagram. */

import type { Id } from '../../model/types';
import type { Note, SequenceModel } from './model';

/** Over its lifelines (stretched across them), or beside one of them. */
export type NoteSide = 'over' | 'left' | 'right';

/** The lifelines a note covers, leftmost and rightmost as drawn, and how
 *  it sits against them. With `left` or `right` the note is beside
 *  `first`, and `last` is the same lifeline. */
export interface NoteCover {
  first: Id;
  last: Id;
  side: NoteSide;
}

/**
 * The lifelines something at message `at` covers when nothing names them:
 * those of the nearest drawn message before it, or the first lifeline.
 * Undefined when there are no lifelines.
 */
export function coverBefore(
  m: SequenceModel,
  at: number
): NoteCover | undefined {
  for (let i = Math.min(at, m.messages.length) - 1; i >= 0; i--) {
    const msg = m.messages[i];
    if (msg?.drawn) return spanned(m, [msg.edge.from, msg.edge.to]);
  }
  const first = m.lifelines[0];
  return first ? { first: first.id, last: first.id, side: 'over' } : undefined;
}

/** The leftmost and rightmost of `ids` as drawn, over them. */
function spanned(m: SequenceModel, ids: Id[]): NoteCover | undefined {
  let first: Id | undefined;
  let last: Id | undefined;
  for (const id of ids) {
    const c = m.column.get(id);
    if (c === undefined) continue;
    if (first === undefined || c < (m.column.get(first) as number)) first = id;
    if (last === undefined || c > (m.column.get(last) as number)) last = id;
  }
  return first !== undefined && last !== undefined
    ? { first, last, side: 'over' }
    : undefined;
}

/**
 * Which lifelines a note covers, and on which side.
 *
 * A note that names its `lifeline` is over it, or beside it on its
 * `noteSide`; with `lifelineTo` as well it stretches over both and every
 * lifeline between them, whichever order they are named in, and its side
 * is ignored. A note that names no lifeline stretches over every lifeline
 * that the messages its range spans touch; when its range spans no
 * message (it comes after the last one), over those of the message before
 * it. A note whose lifelines are not drawn falls back to the same rule.
 */
export function noteCover(m: SequenceModel, note: Note): NoteCover | undefined {
  const { lifeline, lifelineTo, noteSide } = note.node;
  if (lifeline !== undefined && m.column.has(lifeline)) {
    if (lifelineTo !== undefined && m.column.has(lifelineTo))
      return spanned(m, [lifeline, lifelineTo]);
    return { first: lifeline, last: lifeline, side: noteSide ?? 'over' };
  }
  const span = note.span;
  const ids: Id[] = [];
  for (let i = span.from; i <= span.to && i < m.messages.length; i++) {
    const msg = m.messages[i];
    if (msg?.drawn) ids.push(msg.edge.from, msg.edge.to);
  }
  return spanned(m, ids) ?? coverBefore(m, note.anchor);
}
