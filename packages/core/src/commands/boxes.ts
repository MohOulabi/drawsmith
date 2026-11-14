/* The box of an element as drawn, the one lookup every command asks. The
   view passes the boxes it drew (`boxes`); a command takes an element's
   box from there first, since that is what a person sees and what the
   lines are drawn to, and from the document's own place and size only
   when the view gave none. A document box counts only when it is whole:
   a node whose size is layout's has no box without the view. */

import type { Rect } from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import { lookup } from './model';

/** A box in canvas units: the same record as `Rect`. */
export type Box = Rect;

/** The drawn boxes a command may be given, by element id. */
export type DrawnBoxes = Readonly<Record<Id, Rect>>;

/** Arguments of a command that reads boxes as drawn. */
export interface DrawnBoxesArgs {
  /** The boxes of nodes and groups as the view drew them (and, for the
   *  arrange commands, of lines by their paths), by id. A command reads an
   *  element's box from here first and from the document second; without
   *  one, an element counts only when the document gives its whole box. */
  boxes?: DrawnBoxes;
}

/** The box a node or group gives itself in the document, when it gives
 *  all of its place and size. */
export function wholeBox(el: {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}): Rect | undefined {
  const { x, y, w, h } = el;
  return x !== undefined &&
    y !== undefined &&
    w !== undefined &&
    h !== undefined
    ? { x, y, w, h }
    : undefined;
}

/** The box of element `id` as drawn: as the view gave it, else as the
 *  document gives it whole, else undefined. */
export function boxOf(
  doc: DiagramDoc,
  boxes: DrawnBoxes | undefined,
  id: Id
): Rect | undefined {
  const given = boxes?.[id];
  if (given) return given;
  const found = lookup(doc, id);
  if (!found || found.kind === 'edge') return undefined;
  return wholeBox(found.el);
}
