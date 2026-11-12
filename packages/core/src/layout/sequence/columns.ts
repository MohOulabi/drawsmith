/* Where each lifeline's stem stands across the diagram. Neighbours keep
   their header boxes apart; a message label needs the stretch between the
   ends of its line, so the lifelines it spans move apart until it fits;
   a self-message needs room for its loop and label before the next
   lifeline. Nothing is spaced wider than one of these asks. */

import type { Id } from '../../model/types';
import { FRAME_PADDING } from '../graph';
import {
  HEADER_GAP,
  LABEL_MARGIN,
  LOOP_W,
  MIN_LINE,
  SELF_LABEL_DX,
} from './metrics';
import { endOffset, type SequenceModel } from './model';

/** At least `need` between the stems of lifelines `a` and `b` (a < b). */
interface Need {
  a: number;
  b: number;
  need: number;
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
 *  header's left edge at 0. */
export function spaceColumns(m: SequenceModel): number[] {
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
  for (let i = 0; i + 1 < n; i++)
    gaps.push(width(i) / 2 + width(i + 1) / 2 + HEADER_GAP + borders(i));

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
  for (const { a, b, need } of sorted) {
    let have = 0;
    for (let i = a; i < b; i++) have += gaps[i] as number;
    if (have >= need) continue;
    const more = (need - have) / (b - a);
    for (let i = a; i < b; i++) gaps[i] = (gaps[i] as number) + more;
  }

  const xs = [width(0) / 2];
  for (let i = 0; i + 1 < n; i++)
    xs.push((xs[i] as number) + (gaps[i] as number));
  return xs;
}
