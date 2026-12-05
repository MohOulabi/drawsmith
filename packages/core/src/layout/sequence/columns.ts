/* Where each lifeline's stem stands across the diagram. Neighbours keep
   their header boxes apart; a message label needs the stretch between the
   ends of its line, so the lifelines it spans move apart until it fits;
   a self-message needs room for its loop and label before the next
   lifeline. Nothing is spaced wider than one of these asks.

   Grown from a drawing on screen, two neighbours that were both drawn
   start as far apart as they were, a lifeline new beside them stands
   `ARRIVING_GAP` away, and what a message still lacks is added to the
   last gap it spans and taken back from the nearest gaps after it that no
   message spans yet, as far as they are wider than they must be: so only
   the lifelines between the two move, and those beyond stay.

   A lifeline a person spaced by hand (`room`) stands that much further
   from the one before it than these rules put it, and every lifeline
   after it moves along. */

import type { Id } from '../../model/types';
import { FRAME_PADDING } from '../graph';
import {
  ARRIVING_GAP,
  HEADER_GAP,
  LABEL_MARGIN,
  LEAST_STEM_GAP,
  LOOP_W,
  MIN_LINE,
  SELF_LABEL_DX,
} from './metrics';
import { barsAt, endOffset, lifelineRoom, type SequenceModel } from './model';

/** At least `need` between the stems of lifelines `a` and `b` (a < b). */
interface Need {
  a: number;
  b: number;
  need: number;
  /** Met when any of these is met; otherwise the first is made so. */
  or?: Need[];
}

/** The drawn groups around a node, innermost first. */
export function framesAround(m: SequenceModel, id: Id): Id[] {
  const out: Id[] = [];
  let at = m.p.nodeGroup.get(id);
  while (at !== undefined && out.length < 1_000) {
    if (m.p.drawn.has(at)) out.push(at);
    at = m.p.groupParent.get(at);
  }
  return out;
}

/** How far a self-message's loop and label reach out from the stem. */
export function selfReach(m: SequenceModel, index: number): number {
  const msg = m.messages[index];
  if (!msg) return 0;
  const s = msg.edge.loopSide === 'left' ? -1 : 1;
  const start = Math.abs(endOffset(m, msg.edge.from, index, s, true));
  const back = Math.abs(endOffset(m, msg.edge.from, index, s));
  const label = msg.label ? SELF_LABEL_DX + msg.label.w : 0;
  return Math.max(Math.max(start, back) + LOOP_W, start + label);
}

/** The x of each lifeline's stem, in drawing order, starting with the first
 *  header's left edge at 0. `kept` holds the stems of the lifelines drawn
 *  on screen, by id, when the diagram grows from that drawing. */
export function spaceColumns(
  m: SequenceModel,
  kept?: Map<Id, number>
): number[] {
  const n = m.lifelines.length;
  if (n === 0) return [];
  const width = (i: number) =>
    m.p.nodeSize.get((m.lifelines[i] as { id: Id }).id)?.w ?? 0;
  const frames = m.lifelines.map(l => new Set(framesAround(m, l.id)));
  /* Each frame border between two neighbours needs its padding. */
  const borders = (i: number): number => {
    const a = frames[i] as Set<Id>;
    const b = frames[i + 1] as Set<Id>;
    let k = 0;
    for (const g of a) if (!b.has(g)) k++;
    for (const g of b) if (!a.has(g)) k++;
    return k * FRAME_PADDING;
  };

  const gaps: number[] = [];
  const leasts: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const least = width(i) / 2 + width(i + 1) / 2 + HEADER_GAP + borders(i);
    leasts.push(least);
    const a = kept?.get((m.lifelines[i] as { id: Id }).id);
    const b = kept?.get((m.lifelines[i + 1] as { id: Id }).id);
    gaps.push(
      !kept
        ? least
        : a !== undefined && b !== undefined
          ? Math.max(least, b - a)
          : Math.max(least, ARRIVING_GAP)
    );
  }

  const needs: Need[] = [];
  for (const msg of m.messages) {
    if (!msg.drawn) continue;
    const { from, to } = msg.edge;
    const ca = m.column.get(from) as number;
    const cb = m.column.get(to) as number;
    if (msg.self) {
      /* The loop and its label must clear the neighbour on that side and
         whatever bar it has at this row. */
      const right = msg.edge.loopSide !== 'left';
      const other = right ? ca + 1 : ca - 1;
      const next = m.lifelines[other];
      if (!next) continue;
      const theirs = Math.abs(endOffset(m, next.id, msg.index, right ? -1 : 1));
      const need =
        selfReach(m, msg.index) +
        LABEL_MARGIN +
        theirs +
        borders(Math.min(ca, other));
      needs.push({ a: Math.min(ca, other), b: Math.max(ca, other), need });
      continue;
    }
    const [l, r, lc, rc] = ca < cb ? [from, to, ca, cb] : [to, from, cb, ca];
    const line = Math.max(
      MIN_LINE,
      msg.label ? msg.label.w + 2 * LABEL_MARGIN : 0
    );
    const need =
      endOffset(m, l, msg.index, 1) - endOffset(m, r, msg.index, -1) + line;
    needs.push({ a: lc, b: rc, need });
    /* A label is drawn on the widest stretch of its line that no bar
       crosses. When the line passes lifelines with a bar active there,
       one of the stretches between them must hold the label; when none
       does, the one beside the sender is widened. */
    if (!msg.label) continue;
    const cuts: number[] = [];
    for (let k = lc + 1; k < rc; k++)
      if (barsAt(m, (m.lifelines[k] as { id: Id }).id, msg.index).length > 0)
        cuts.push(k);
    if (cuts.length === 0) continue;
    const stops = [lc, ...cuts, rc];
    const or: Need[] = [];
    for (let j = 0; j + 1 < stops.length; j++) {
      const x = stops[j] as number;
      const y = stops[j + 1] as number;
      const xid = (m.lifelines[x] as { id: Id }).id;
      const yid = (m.lifelines[y] as { id: Id }).id;
      or.push({
        a: x,
        b: y,
        need:
          endOffset(m, xid, msg.index, 1) -
          endOffset(m, yid, msg.index, -1) +
          line,
      });
    }
    if (ca > cb) or.reverse();
    needs.push({ a: lc, b: rc, need: 0, or });
  }

  /* Neighbours first, then wider spans, shortest first: what a wide span
     still lacks after its parts are settled is shared evenly between the
     gaps it crosses. */
  const sorted = needs
    .map((x, i) => ({ x, i }))
    .sort(
      (p, q) => p.x.b - p.x.a - (q.x.b - q.x.a) || p.x.a - q.x.a || p.i - q.i
    )
    .map(p => p.x);
  /* The gaps some message spans. */
  const spanned = new Set<number>();
  if (kept)
    for (const { a, b } of needs) for (let i = a; i < b; i++) spanned.add(i);
  const sumOf = ({ a, b }: Need): number => {
    let sum = 0;
    for (let i = a; i < b; i++) sum += gaps[i] as number;
    return sum;
  };
  for (const want of sorted) {
    if (want.or?.some(o => sumOf(o) >= o.need)) continue;
    const { a, b, need } = want.or ? (want.or[0] as Need) : want;
    const have = sumOf({ a, b, need });
    if (have >= need) continue;
    if (kept) {
      gaps[b - 1] = (gaps[b - 1] as number) + need - have;
      let owed = need - have;
      for (let i = b; i + 1 < n && owed > 0; i++) {
        if (spanned.has(i)) continue;
        const spare = Math.min(
          owed,
          (gaps[i] as number) - (leasts[i] as number)
        );
        if (spare <= 0) continue;
        gaps[i] = (gaps[i] as number) - spare;
        owed -= spare;
      }
      continue;
    }
    const more = (need - have) / (b - a);
    for (let i = a; i < b; i++) gaps[i] = (gaps[i] as number) + more;
  }

  /* The room a person gave a lifeline widens or narrows the gap before
     it, never below an activation bar's width, so tails never meet or
     pass. Two neighbours kept from the drawing on screen already stand as
     far apart as their room made them. */
  for (let i = 0; i < n; i++) {
    const room = lifelineRoom(m, i);
    const gap = m.doc.direction === 'RL' ? i : i - 1;
    if (room === 0 || gap < 0 || gap + 1 >= n) continue;
    const a = kept?.get((m.lifelines[gap] as { id: Id }).id);
    const b = kept?.get((m.lifelines[gap + 1] as { id: Id }).id);
    if (a !== undefined && b !== undefined) continue;
    gaps[gap] = Math.max(LEAST_STEM_GAP, (gaps[gap] as number) + room);
  }

  const xs = [width(0) / 2];
  for (let i = 0; i + 1 < n; i++)
    xs.push((xs[i] as number) + (gaps[i] as number));
  return xs;
}
