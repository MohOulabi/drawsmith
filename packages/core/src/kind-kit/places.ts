/* Small sums over where a kind's things stand: giving nodes their
   places from a layout, finding the thing nearest a point, the turn a
   point falls in among a row of things, and the order things are read
   in as drawn. */

import type { Rect } from '../geometry/types';
import type { KindWords } from '../kinds/kind';
import { numberWriterOf } from '../kinds/words';
import type { DiagramDoc, Id, Point } from '../model/types';

/** Where a layout puts one node: its corner, and its size when the layout
 *  sets that too. */
export interface Place {
  readonly x: number;
  readonly y: number;
  /** Its width. Absent: the node's own. */
  readonly w?: number;
  /** Its height. Absent: the node's own. */
  readonly h?: number;
}

/**
 * `doc` with each node `places` names given its place, and every other
 * node as it was: what a kind's layout returns as its `doc`. The document
 * given is not changed.
 */
export function placed(
  doc: DiagramDoc,
  places: Readonly<Record<Id, Place>>
): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const p = Object.hasOwn(places, n.id) ? places[n.id] : undefined;
      if (!p) return n;
      return {
        ...n,
        x: p.x,
        y: p.y,
        ...(p.w !== undefined ? { w: p.w } : {}),
        ...(p.h !== undefined ? { h: p.h } : {}),
      };
    }),
  };
}

/** The id in `boxes` whose box is nearest `at`, nought for a box that
 *  holds it; of two as near, the first. Undefined when `boxes` is empty
 *  or `only` takes none of them. */
export function nearestTo(
  boxes: ReadonlyMap<Id, Rect>,
  at: Point,
  only?: (id: Id) => boolean
): Id | undefined {
  let best: Id | undefined;
  let far = Number.POSITIVE_INFINITY;
  for (const [id, b] of boxes) {
    if (only && !only(id)) continue;
    const dx = Math.max(b.x - at.x, 0, at.x - (b.x + b.w));
    const dy = Math.max(b.y - at.y, 0, at.y - (b.y + b.h));
    const d = dx * dx + dy * dy;
    if (d < far) {
      far = d;
      best = id;
    }
  }
  return best;
}

/**
 * The turn a point at `at` along one axis takes among things standing at
 * `values` (each thing's line or middle, least first): before the first
 * one past it. `rule` is where the mark of that turn goes: half way
 * between the two either side, or `reach` beyond the end one, or `at`
 * with nothing to go by.
 */
export function turnAt(
  values: readonly number[],
  at: number,
  reach = 12
): { index: number; rule: number } {
  let index = 0;
  while (index < values.length && (values[index] as number) < at) index++;
  const before = values[index - 1];
  const after = values[index];
  const rule =
    before !== undefined && after !== undefined
      ? (before + after) / 2
      : before !== undefined
        ? before + reach
        : after !== undefined
          ? after - reach
          : at;
  return { index, rule };
}

/** A thing as `readingOrder` reads it: its id and where it is drawn. */
export interface Placed extends Rect {
  readonly id: Id;
}

/**
 * The ids of `items` in the order a person reads them: in rows from the
 * top, two sharing a row when their middles are closer than half the
 * shorter of the two, each row read left to right, or right to left with
 * `rtl`. What a kind's `editing.order` gives when it follows the drawing.
 */
export function readingOrder(items: readonly Placed[], rtl = false): Id[] {
  const mid = (b: Placed) => b.y + b.h / 2;
  const sorted = items.slice().sort((a, b) => mid(a) - mid(b) || a.x - b.x);
  const out: Id[] = [];
  let row: Placed[] = [];
  const flush = () => {
    row.sort((a, b) => (rtl ? b.x + b.w - (a.x + a.w) : a.x - b.x));
    for (const b of row) out.push(b.id);
    row = [];
  };
  for (const b of sorted) {
    const first = row[0];
    if (first && mid(b) - mid(first) > Math.min(first.h, b.h) / 2) flush();
    row.push(b);
  }
  flush();
  return out;
}

/** The box round `points`, named `id`, for reading a line in with boxes. */
export function aroundPoints(id: Id, points: readonly Point[]): Placed {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { id, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * The kind's word under `key`, each `{name}` in it filled from `values`,
 * as a kind's word for a landing is written once and filled each time
 * (`Stops at {name}`). A number is written as the editor that gave
 * `words` writes numbers (`ctx.words` in a move: Arabic digits in Arabic),
 * and as digits for words no editor gave, as a kind's `describe` is
 * given. A name `values` lacks is left as written, and a key `words`
 * lacks gives an empty string.
 */
export function fillWord(
  words: KindWords,
  key: string,
  values: Readonly<Record<string, string | number>> = {}
): string {
  const word = words[key];
  if (typeof word !== 'string') return '';
  const write = numberWriterOf(words);
  return word.replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => {
    if (!Object.hasOwn(values, name)) return all;
    const value = values[name];
    return typeof value === 'number' && write ? write(value) : String(value);
  });
}
