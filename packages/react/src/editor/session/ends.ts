// What a person can see of how a line's end is held: automatic (the
// router picks its side and place), on a side (the middle of that side,
// shared with the other ends there), or fixed (a place along the side, or
// a port the shape names). The overlay's end handles, the words a hover
// shows and the hook a panel reads all ask this one file.

import type { DiagramEdge, Side } from '@drawsmith/core';
import type { Labels } from '../labels';

/** How an end of a line is held: `automatic` with no side, `side` on a
 *  side with no place, `fixed` at a place along its side or at a port its
 *  shape names. */
export type EndSetting = 'automatic' | 'side' | 'fixed';

const SIDE_LIST: readonly string[] = ['top', 'right', 'bottom', 'left'];

/** Whether a port name is one of the four sides. */
export function isSideName(port: string): port is Side {
  return SIDE_LIST.includes(port);
}

/** The port and place an end of `edge` is given, as the document holds
 *  them. */
export function endFields(
  edge: DiagramEdge,
  end: 'from' | 'to'
): { port: string | undefined; at: number | undefined } {
  return end === 'from'
    ? { port: edge.fromPort, at: edge.fromAt }
    : { port: edge.toPort, at: edge.toAt };
}

/** How the `end` of `edge` is held. A place with no side means nothing,
 *  as every drawer reads it. */
export function endSetting(edge: DiagramEdge, end: 'from' | 'to'): EndSetting {
  const { port, at } = endFields(edge, end);
  if (port === undefined) return 'automatic';
  if (!isSideName(port)) return 'fixed';
  return at === undefined ? 'side' : 'fixed';
}

/** A place from 0 to 1 as a whole percentage. */
export function percentOf(at: number): number {
  return Math.round(at * 100);
}

/** What the `end` of `edge` is, in words, with its way back beside it
 *  when it is set. */
export function endWords(
  edge: DiagramEdge,
  end: 'from' | 'to',
  labels: Labels
): { text: string; back: string | null } {
  const words = labels.hints;
  const { port, at } = endFields(edge, end);
  if (port === undefined) return { text: words.automatic, back: null };
  if (!isSideName(port))
    return { text: words.port(port), back: words.sideBack };
  const side = words.sides[port];
  if (at === undefined)
    return { text: words.onSide(side), back: words.sideBack };
  return { text: words.fixed(percentOf(at), side), back: words.fixedBack };
}

/** What the bends of `edge` a person set are, in words with their way
 *  back, or null when it has none. */
export function bendWords(
  edge: DiagramEdge,
  labels: Labels
): { text: string; back: string } | null {
  const n = edge.waypoints?.length ?? 0;
  if (n === 0) return null;
  return { text: labels.hints.bends(n), back: labels.hints.bendsBack };
}
