/* Where a drag of a part of a sequence diagram may go, worked out in one
   place for the pointer, the keys and a host's own editor: a lifeline's
   tail, which stops at the last thing on its lifeline, and its header,
   which stops above the first. It reads the document and what is drawn,
   and writes nothing. */

import type { Rect } from '../geometry/types';
import { isActivationBar } from './bar';
import type { DiagramDoc, Id, Point } from './types';

/** A lifeline's tail dragged to `length` canvas units below its header. */
export interface TailAsk {
  readonly kind: 'tail';
  /** The lifeline. */
  readonly id: Id;
  /** The length asked for. */
  readonly length: number;
}

/** A lifeline's header dragged to `drop` canvas units below the top row
 *  (the document's `drop`; below zero is above the row). */
export interface HeaderAsk {
  readonly kind: 'header';
  /** The lifeline. */
  readonly id: Id;
  /** The drop asked for. */
  readonly drop: number;
}

/** How far above the first thing on its lifeline a header stops. */
const HEADER_CLEAR = 8;

/** What `sequenceSnap` gives for a header: the drop to use, in whole
 *  units, and the stop the drag is held at, if any. */
export interface HeaderSnapResult {
  readonly drop: number;
  readonly stop: SequenceStop | null;
}

/** What `sequenceSnap` reads besides the document: where things are drawn. */
export interface SequenceDrawn {
  /** The drawn boxes of the lifeline's header and of the activation bars on
   *  it, by id. */
  readonly boxes: Readonly<Record<Id, Rect>>;
  /** The drawn points of the messages that start or end on the lifeline,
   *  by id. */
  readonly lines: Readonly<Record<Id, readonly Point[]>>;
}

/** Where a drag stopped: the height of the stop, in canvas units, and the
 *  part that names it (the lowest message on the lifeline, else its
 *  lowest activation bar), whose words the editor shows. */
export interface SequenceStop {
  readonly y: number;
  readonly at: Id;
}

/** What `sequenceSnap` gives: the length to use, in whole units, and the
 *  stop the drag is held at, if any. */
export interface SequenceSnapResult {
  readonly length: number;
  readonly stop: SequenceStop | null;
}

/**
 * Where a lifeline's tail dragged to `ask.length` ends: never shorter
 * than the last thing on its lifeline (its lowest message end, or the
 * bottom of its lowest activation bar), where it stops and `stop` says
 * so, and never below 0. A lifeline not drawn takes the length asked,
 * kept to whole units of at least 0.
 */
export function sequenceSnap(
  doc: DiagramDoc,
  ask: TailAsk,
  drawn: SequenceDrawn
): SequenceSnapResult;
/**
 * Where a lifeline's header dragged to `ask.drop` below the top row
 * stands: never so low that its bottom comes within a few units of the
 * first thing on its lifeline (its highest message end, or the top of
 * its highest activation bar), where it stops and `stop` says so.
 */
export function sequenceSnap(
  doc: DiagramDoc,
  ask: HeaderAsk,
  drawn: SequenceDrawn
): HeaderSnapResult;
export function sequenceSnap(
  doc: DiagramDoc,
  ask: TailAsk | HeaderAsk,
  drawn: SequenceDrawn
): SequenceSnapResult | HeaderSnapResult {
  if (ask.kind === 'header') return headerSnap(doc, ask, drawn);
  const asked = Math.max(0, Math.round(ask.length));
  const head = drawn.boxes[ask.id];
  if (!head) return { length: asked, stop: null };
  // The lowest point of anything on the lifeline, and what names it: the
  // lowest message, else the lowest bar.
  let low = Number.NEGATIVE_INFINITY;
  let named = Number.NEGATIVE_INFINITY;
  let at: Id | null = null;
  for (const e of doc.edges) {
    if (e.variant !== 'message' || (e.from !== ask.id && e.to !== ask.id))
      continue;
    for (const p of drawn.lines[e.id] ?? []) {
      low = Math.max(low, p.y);
      if (p.y > named) {
        named = p.y;
        at = e.id;
      }
    }
  }
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  let bar: Id | null = null;
  for (const n of doc.nodes) {
    const b = drawn.boxes[n.id];
    if (!b || n.lifeline !== ask.id || !isActivationBar(n, nodes)) continue;
    if (b.y + b.h >= low) bar = n.id;
    low = Math.max(low, b.y + b.h);
  }
  at ??= bar;
  if (at === null) return { length: asked, stop: null };
  const top = head.y + head.h;
  const least = Math.max(0, Math.ceil(low - top));
  return asked > least
    ? { length: asked, stop: null }
    : { length: least, stop: { y: top + least, at } };
}

function headerSnap(
  doc: DiagramDoc,
  ask: HeaderAsk,
  drawn: SequenceDrawn
): HeaderSnapResult {
  const asked = Math.round(ask.drop);
  const head = drawn.boxes[ask.id];
  if (!head) return { drop: asked, stop: null };
  // The highest point of anything on the lifeline, and what names it.
  let high = Number.POSITIVE_INFINITY;
  let at: Id | null = null;
  for (const e of doc.edges) {
    if (e.variant !== 'message' || (e.from !== ask.id && e.to !== ask.id))
      continue;
    for (const p of drawn.lines[e.id] ?? [])
      if (p.y < high) {
        high = p.y;
        at = e.id;
      }
  }
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  for (const n of doc.nodes) {
    const b = drawn.boxes[n.id];
    if (!b || n.lifeline !== ask.id || !isActivationBar(n, nodes)) continue;
    if (b.y < high) {
      high = b.y;
      at = n.id;
    }
  }
  if (at === null) return { drop: asked, stop: null };
  const node = nodes.get(ask.id);
  const row = head.y - (node?.drop ?? 0);
  const most = Math.floor(high - HEADER_CLEAR - head.h - row);
  return asked < most
    ? { drop: asked, stop: null }
    : { drop: most, stop: { y: row + most + head.h, at } };
}
