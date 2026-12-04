/**
 * How message indices follow changes to the message order. A message's index
 * is its position among the message edges, so adding, removing or moving a
 * message renumbers the ones after it. Every index in the document
 * (`createAt`, `destroyAt`, `messageRange`, fragment `branches[].at`) is kept
 * pointing at the message it named:
 *
 * - **Insert at k:** indices from k on go up by one. A range takes in the new
 *   message when it lands after the range's first message and no later than
 *   its last (`from < k <= to`).
 * - **Remove k:** indices after k go down by one. An index that named the
 *   removed message names the one that takes its place; a range ends one
 *   earlier when it covered the removed message, and a range that covered
 *   nothing else stays where it was.
 * - **Move i to j:** every index follows its message. A range keeps the
 *   messages it covered, so it ends at the new positions of its first and
 *   last remaining message; a range that covered only the moved message
 *   follows it. A section that started at the moved message starts at the
 *   message after it, as a range's start does, so its line stays where it
 *   was and the moved message changes section.
 *
 * Indices past the last message move the same way. An index already at the
 * format's limit stays there.
 */

import { LIMITS } from '../model/constants';

/** A change to the message order. */
export type Shift =
  | { t: 'insert'; k: number }
  | { t: 'remove'; k: number }
  | { t: 'move'; i: number; j: number };

const MAX = LIMITS.messageIndex;

/** Where the message at index `p` ends up. */
export function shiftPoint(s: Shift, p: number): number {
  if (s.t === 'insert') return p >= s.k ? Math.min(MAX, p + 1) : p;
  if (s.t === 'remove') return p > s.k ? p - 1 : p;
  const { i, j } = s;
  if (p === i) return j;
  if (i < j && p > i && p <= j) return p - 1;
  if (j < i && p >= j && p < i) return p + 1;
  return p;
}

/** Where a fragment section that starts at message `at` starts after the
 *  change: on its message, or for the moved message on the one after it. */
export function shiftAt(s: Shift, at: number): number {
  return s.t === 'move' && at === s.i
    ? shiftPoint(s, at + 1)
    : shiftPoint(s, at);
}

/** Where the range `[f, t]` ends up. */
export function shiftRange(s: Shift, f: number, t: number): [number, number] {
  if (s.t === 'insert') return [shiftPoint(s, f), shiftPoint(s, t)];
  if (s.t === 'remove')
    return [f > s.k ? f - 1 : f, t > s.k || (t === s.k && f < t) ? t - 1 : t];
  if (f === s.i && t === s.i) return [s.j, s.j];
  return [
    shiftPoint(s, f === s.i ? f + 1 : f),
    shiftPoint(s, t === s.i ? t - 1 : t),
  ];
}
