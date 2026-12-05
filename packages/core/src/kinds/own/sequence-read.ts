/* What the moves of the sequence diagram's kind read from the unit as it
   is drawn: which lifeline's column a point is in, where each message's
   line runs, the place in time a height falls at, and the unit's words. */

import type { Rect } from '../../geometry/types';
import { fillWord, turnAt as turnAmong } from '../../kind-kit/places';
import type { DiagramDoc, Id, Point } from '../../model/types';
import type { KindBox, KindContext, KindStart } from '../moves';
import { lifelinesOf, messagesOf } from './sequence-place';

/** How near a lifeline's tail, in screen pixels, a pointer is on its
 *  column when its header is narrower than that. */
export const COLUMN_REACH = 14;
/** How far past the first or last line the rule that marks a place is
 *  drawn, in the diagram's units. */
export const RULE_OUT = 12;

/** The unit's word under `key`, each `{name}` in it filled in. */
export function say(
  ctx: KindContext,
  key: string,
  fill: Readonly<Record<string, string>> = {}
): string {
  return fillWord(ctx.words[key] ?? '', fill);
}

/** The words of element `id`: its name, else its label, on one line. */
export function wordsOf(doc: DiagramDoc, id: Id): string {
  const el = (doc.nodes.find(n => n.id === id) ??
    doc.edges.find(e => e.id === id)) as
    | { name?: string; label?: string }
    | undefined;
  return String(el?.name ?? el?.label ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The words for a stop at the part `at`. */
export function stopWords(ctx: KindContext, at: Id): string {
  const name = wordsOf(ctx.start.doc, at);
  return name ? say(ctx, 'stopsAt', { name }) : say(ctx, 'stopsHere');
}

export function isLifeline(ctx: KindContext, id: Id): boolean {
  return ctx.node(id)?.shape === 'lifeline';
}

export function isMessage(ctx: KindContext, id: Id): boolean {
  return messagesOf(ctx.doc).some(m => m.id === id);
}

export function middle(b: Rect): number {
  return b.x + b.w / 2;
}

/** The lifeline whose column holds `at`: its header across, from its
 *  header's top to the end of its tail down; the nearest tail when
 *  columns overlap. */
export function lifelineAt(
  doc: DiagramDoc,
  boxes: ReadonlyMap<Id, KindBox>,
  at: Point,
  px: number
): Id | undefined {
  let best: Id | undefined;
  let gap = Number.POSITIVE_INFINITY;
  for (const l of lifelinesOf(doc)) {
    const b = boxes.get(l.id);
    if (!b) continue;
    const reach = Math.max(b.w / 2, COLUMN_REACH * px);
    const bottom = b.y + b.h + (b.stem ?? 0) + COLUMN_REACH * px;
    const d = Math.abs(at.x - middle(b));
    if (d > reach || at.y < b.y || at.y > bottom || d >= gap) continue;
    best = l.id;
    gap = d;
  }
  return best;
}

/** The line of each drawn message at `start`, but `skip`, in time
 *  order. */
export function rows(start: KindStart, skip?: Id): number[] {
  const out: number[] = [];
  for (const m of messagesOf(start.doc)) {
    if (m.id === skip) continue;
    const y = start.lines.get(m.id)?.[0]?.y;
    if (y !== undefined) out.push(y);
  }
  return out;
}

/** The place in time a drop at height `y` takes among `lines`: before the
 *  first line below it, and the height of the rule that marks it. */
export function placeAt(
  lines: readonly number[],
  y: number
): { index: number; rule: number } {
  return turnAmong(lines, y, RULE_OUT);
}

/** The rule across the diagram at height `y`, from its first tail to its
 *  last. */
export function across(
  start: KindStart,
  y: number
): { from: Point; to: Point } | undefined {
  const xs: number[] = [];
  for (const l of lifelinesOf(start.doc)) {
    const b = start.boxes.get(l.id);
    if (b) xs.push(middle(b));
  }
  if (xs.length === 0) return undefined;
  return {
    from: { x: Math.min(...xs) - RULE_OUT, y },
    to: { x: Math.max(...xs) + RULE_OUT, y },
  };
}

/** Whether the unit can be moved live: it is a region, laid out at
 *  once. */
export function laidOutNow(ctx: KindContext): boolean {
  return ctx.region !== null && ctx.layout(ctx.doc) !== undefined;
}
