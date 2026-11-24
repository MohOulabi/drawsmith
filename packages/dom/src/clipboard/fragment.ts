// What the clipboard carries and where a paste lands, as plain functions of
// documents and rectangles. No DOM: `clipboard.ts` wires these to events.

import {
  type CoerceNote,
  coerceDoc,
  type DiagramDoc,
  type Id,
  type Point,
  type Rect,
  type Size,
} from '@drawsmith/core';
import { collectElements, type Elements } from '@drawsmith/core/edit';

/** The media type of the clipboard's own form: a `Fragment` as JSON. */
export const CLIPBOARD_TYPE = 'application/vnd.drawsmith.fragment+json';

/** The most text a paste reads, in characters (2 MiB). Anything longer is
 *  left alone, so a huge paste cannot stall the page while it is parsed. */
export const MAX_PASTE_CHARS: number = 2 * 1024 * 1024;

/** How far each repeated paste of one copy moves from the last, in canvas
 *  units: the step `paste` and `duplicate` use. */
export const PASTE_STEP = 28;

/** Room between the diagram and Mermaid pasted beside it, in canvas units. */
export const BESIDE_GAP = 80;

/** What a copy writes: the elements and everything they need to stand
 *  alone, as `collectElements` gathers them. */
export interface Fragment extends Elements {
  readonly drawsmith: 'fragment';
  readonly version: 1;
}

/** The fragment a copy of `ids` writes, or null when nothing is selected.
 *  @internal */
export function copyFragment(
  doc: DiagramDoc,
  ids: readonly Id[]
): Fragment | null {
  return ids.length > 0
    ? { drawsmith: 'fragment', version: 1, ...collectElements(doc, ids) }
    : null;
}

/** Elements read from clipboard text, with what `coerceDoc` repaired. */
export interface ReadElements {
  readonly elements: Elements;
  readonly notes: readonly CoerceNote[];
}

/**
 * Reads text holding a fragment or a whole document as JSON. Everything goes
 * through `coerceDoc`, which repairs and never throws, so what comes back is
 * valid whoever wrote the text. Null when the text is not JSON, or holds no
 * node and no group.
 */
export function readElements(text: string): ReadElements | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(v?.nodes) && !Array.isArray(v?.groups)) return null;
  const { doc, notes } = coerceDoc(
    v.drawsmith === 'fragment' ? { ...v, drawsmith: undefined, version: 1 } : v
  );
  const { nodes, edges, groups = [], icons } = doc;
  return nodes.length + groups.length > 0
    ? {
        elements: { nodes, edges, groups, ...(icons ? { icons } : {}) },
        notes,
      }
    : null;
}

/** The box round the placed nodes and the groups with a box of their own.
 *  A node's size is `size(id)`, else its own, else an assumed 120 by 48.
 *  Null when nothing has a place. */
export function placedBounds(
  elements: Pick<Elements, 'nodes' | 'groups'>,
  size?: (id: Id) => Size | undefined
): Rect | null {
  let x = Infinity;
  let y = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  for (const el of [...elements.nodes, ...elements.groups]) {
    if (el.x === undefined || el.y === undefined) continue;
    const s = size?.(el.id);
    x = Math.min(x, el.x);
    y = Math.min(y, el.y);
    r = Math.max(r, el.x + (s?.w ?? el.w ?? 120));
    b = Math.max(b, el.y + (s?.h ?? el.h ?? 48));
  }
  return x === Infinity ? null : { x, y, w: r - x, h: b - y };
}

/** How to place a fragment. */
export interface Placement {
  /** The pointer over the canvas, in canvas units: the fragment's centre
   *  goes there. Absent: it goes where it was copied from. */
  at?: Point | null | undefined;
  /** Steps of `PASTE_STEP` down and to the right. */
  steps: number;
  /** The visible part of the canvas, which the fragment is kept inside. */
  view?: Rect | null | undefined;
}

/** The offset that moves a fragment with box `box` to its place, in whole
 *  units. */
export function placeFragment(box: Rect, p: Placement): Point {
  const step = PASTE_STEP * p.steps;
  let dx = step + (p.at ? p.at.x - box.x - box.w / 2 : 0);
  let dy = step + (p.at ? p.at.y - box.y - box.h / 2 : 0);
  const v = p.view;
  if (v) {
    // Moved the least to lie inside the view; the top-left edge wins when
    // the fragment is larger than the view.
    dx = Math.max(v.x, Math.min(box.x + dx, v.x + v.w - box.w)) - box.x;
    dy = Math.max(v.y, Math.min(box.y + dy, v.y + v.h - box.h)) - box.y;
  }
  return { x: Math.round(dx), y: Math.round(dy) };
}

/**
 * The offset that puts pasted Mermaid, laid out in `box`, beside a diagram
 * whose box is `diagram`: after its right edge with a gap, tops level, or
 * before its left edge in a right-to-left document. Into an empty diagram it
 * goes 40 units in from the top-left of the view, or at 40,40.
 */
export function placeBeside(
  box: Rect,
  diagram: Rect | null,
  direction: DiagramDoc['direction'],
  view?: Rect | null
): Point {
  const x = !diagram
    ? (view?.x ?? 0) + 40
    : direction === 'RL'
      ? diagram.x - BESIDE_GAP - box.w
      : diagram.x + diagram.w + BESIDE_GAP;
  const y = diagram ? diagram.y : (view?.y ?? 0) + 40;
  return { x: Math.round(x - box.x), y: Math.round(y - box.y) };
}
