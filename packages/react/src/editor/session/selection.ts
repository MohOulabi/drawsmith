// What pointer presses do to the selection, as plain functions of the
// document, the selection and what was hit, so the rules are tested
// without a browser. The store decides what a click on an element selects
// (`unitOf`: the outermost group round it short of a drawn frame, or
// inside an entered group the child holding it); these functions only
// decide when to ask it.

import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import { ancestors, lookup, unitOf } from '@drawsmith/core/edit';
import type { ElementRef } from '@drawsmith/core/geometry';

/** How far a mouse or pen moves before a press becomes a drag, in
 *  screen pixels, so a click stays a click. */
export const DRAG_THRESHOLD = 4;

/** Whether a pointer that went down at `start` and is now at `now` (both
 *  in screen pixels) has moved far enough to be a drag. */
export function pastThreshold(
  start: Point,
  now: Point,
  threshold: number = DRAG_THRESHOLD
): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= threshold;
}

/** What a press is on, decided when it goes down. */
export type Press =
  /** An element: a click selects it, a drag moves the selection. */
  | {
      on: 'element';
      /** What a click on it selects. */
      unit: Id;
      /** Whether that was selected before the press. */
      wasSelected: boolean;
      shift: boolean;
    }
  /** Empty canvas: a click clears the selection, a drag draws a
   *  rectangle. */
  | { on: 'empty'; shift: boolean };

/** What to do to the selection at some point of a press. */
export type SelectionChange =
  | { type: 'none' }
  /** As a click on the element: `selectUnit(id, { toggle })`. */
  | { type: 'unit'; id: Id; toggle: boolean }
  | { type: 'clear' }
  | { type: 'set'; ids: Id[] };

const NONE: SelectionChange = { type: 'none' };

/**
 * A press going down. On an element that is not selected, it is selected
 * at once (with Shift, added), so a drag that follows moves it; on one
 * already selected nothing changes yet, so dragging moves the whole
 * selection and a click without moving picks it out on release.
 */
export function pressDown(
  doc: DiagramDoc,
  selection: readonly Id[],
  entered: Id | null,
  hit: Id | undefined,
  shift: boolean
): { press: Press; change: SelectionChange } {
  if (hit === undefined || !lookup(doc, hit))
    return { press: { on: 'empty', shift }, change: NONE };
  const unit = unitOf(doc, hit, entered);
  const wasSelected = selection.includes(unit);
  const press: Press = { on: 'element', unit, wasSelected, shift };
  if (wasSelected) return { press, change: NONE };
  return { press, change: { type: 'unit', id: hit, toggle: shift } };
}

/** A press let go without having moved: a click. */
export function pressClick(press: Press, hit: Id | undefined): SelectionChange {
  if (press.on === 'empty') return press.shift ? NONE : { type: 'clear' };
  if (!press.wasSelected || hit === undefined) return NONE;
  // Shift-click on a selected element takes it out; a plain click on one
  // of several selected elements selects just it.
  return { type: 'unit', id: hit, toggle: press.shift };
}

/**
 * What a selection rectangle selects: for every element `inRect` found
 * wholly inside it, what a click on it would select, when that lies wholly
 * inside too (a group that is not drawn counts when everything of it that
 * is drawn was found), less anything held by another unit taken, which
 * carries it: a frame inside the rectangle is selected and its members
 * are not, while members of a frame that is not wholly inside are
 * selected as themselves. `drawn` says whether an element is drawn at
 * all (absent: every node and frame is). With Shift, added to the
 * selection there was.
 */
export function marqueeSelection(
  doc: DiagramDoc,
  found: readonly ElementRef[],
  entered: Id | null,
  before: readonly Id[],
  shift: boolean,
  drawn: (id: Id) => boolean = () => true
): Id[] {
  const inside = new Set(found.map(r => r.id));
  const counts = (id: Id): boolean => {
    const el = lookup(doc, id);
    if (!el || el.kind === 'edge' || !drawn(id)) return false;
    return el.kind === 'node' || el.el.frame !== false;
  };
  const units: Id[] = [];
  for (const r of found) {
    const unit = unitOf(doc, r.id, entered);
    if (units.includes(unit)) continue;
    if (unit !== r.id && !wholly(doc, unit, d => inside.has(d) || !counts(d)))
      continue;
    units.push(unit);
  }
  const taken = new Set(units);
  const ids = units.filter(id => !ancestors(doc, id).some(a => taken.has(a)));
  if (!shift) return ids;
  const out = before.slice();
  for (const id of ids) if (!out.includes(id)) out.push(id);
  return out;
}

/** Whether `test` holds for every node and group nested in `group`. */
function wholly(
  doc: DiagramDoc,
  group: Id,
  test: (id: Id) => boolean
): boolean {
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (ancestors(doc, el.id).includes(group) && !test(el.id)) return false;
  return true;
}

const NAMES = {
  node: ['node', 'nodes'],
  edge: ['edge', 'edges'],
  group: ['group', 'groups'],
} as const;

/** The selection in words, for a screen reader: "2 nodes selected",
 *  "1 node and 1 edge selected", "Nothing selected". */
export function describeSelection(
  doc: DiagramDoc,
  selection: readonly Id[]
): string {
  const count = { node: 0, edge: 0, group: 0 };
  for (const id of selection) {
    const kind = lookup(doc, id)?.kind;
    if (kind) count[kind]++;
  }
  const parts = (['node', 'edge', 'group'] as const)
    .filter(k => count[k] > 0)
    .map(k => `${count[k]} ${NAMES[k][count[k] === 1 ? 0 : 1]}`);
  if (parts.length === 0) return 'Nothing selected';
  const last = parts.pop();
  return `${parts.length ? `${parts.join(', ')} and ` : ''}${last} selected`;
}
