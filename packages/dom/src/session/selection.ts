// What pointer presses do to the selection, as plain functions of the
// document, the selection and what was hit, so the rules are tested
// without a browser. The store decides what a click on an element selects
// (`unitOf`: the outermost group round it short of a drawn frame, or
// inside an entered group the child holding it); these functions only
// decide when to ask it.

import type {
  DiagramDoc,
  DiagramGroup,
  Id,
  Point,
  RowRef,
} from '@drawsmith/core';
import type { ElementRef } from '@drawsmith/core/diagram-index';
import {
  readRows,
  regionOf,
  seatsMembers,
  stackOf,
} from '@drawsmith/core/document';
import { ancestors, childrenOf, lookup, unitOf } from '@drawsmith/core/edit';
import {
  countElements,
  DEFAULT_LABELS,
  type Labels,
  regionWords,
} from '../labels';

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
  | { type: 'set'; ids: Id[] }
  /** A row of the one selected node, the node staying selected. */
  | { type: 'row'; row: RowRef };

const NONE: SelectionChange = { type: 'none' };

/**
 * The selected whole round `id` that a press on `id` carries: a selected
 * region round it (a group whose rule places its members, as a mind map
 * or a sequence diagram on a free canvas), else the outermost stack
 * holding `id`, when that stack is not drawn (a board round its columns),
 * no stack holds it, and `selection` holds it. Neither has a body of its
 * own to press, so a drag on any member of it moves it by its corner or
 * origin, as the arrow keys do. With it not selected a press on a member
 * is that member's own.
 */
export function selectedBoardRound(
  doc: DiagramDoc,
  selection: readonly Id[],
  id: Id
): Id | undefined {
  if (selection.length > 0)
    for (const g of ancestors(doc, id)) {
      const found = lookup(doc, g);
      if (
        found?.kind === 'group' &&
        found.el.layout !== undefined &&
        found.el.layout.name !== 'stack' &&
        selection.includes(g)
      )
        return g;
    }
  let top = stackOf(doc, id);
  if (!top) return undefined;
  for (let up = stackOf(doc, top.id); up; up = stackOf(doc, up.id)) top = up;
  return top.frame === false && selection.includes(top.id) ? top.id : undefined;
}

/** The ids of `ids` with each of `regions` (groups whose rule places
 *  their members) in place of what lies in it: a selection rectangle
 *  that wholly holds a region selects the region, not its members, and
 *  not a line with an end in it either, which goes with its ends.
 *  @internal */
export function withRegions(
  doc: DiagramDoc,
  ids: readonly Id[],
  regions: readonly Id[]
): Id[] {
  if (regions.length === 0) return ids.slice();
  const taken = new Set(regions);
  const within = (id: Id): boolean =>
    taken.has(id) ||
    ancestors(doc, id).some(a => taken.has(a)) ||
    taken.has(regionOf(doc, id)?.id ?? '');
  const out = ids.filter(id => {
    if (within(id)) return false;
    const found = lookup(doc, id);
    return !(
      found?.kind === 'edge' &&
      (within(found.el.from) || within(found.el.to))
    );
  });
  return [
    ...out,
    ...regions.filter(r => !ancestors(doc, r).some(a => taken.has(a))),
  ];
}

/**
 * A press going down. On an element that is not selected, it is selected
 * at once (with Shift, added), so a drag that follows moves it; on one
 * already selected nothing changes yet, so dragging moves the whole
 * selection and a click without moving picks it out on release. A press on
 * a column or a card of a selected board is on the board
 * (`selectedBoardRound`).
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
  const unit =
    selectedBoardRound(doc, selection, hit) ?? unitOf(doc, hit, entered);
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
 * What a selection rectangle selects: for every element `found` in it
 * (wholly inside it, or touched as the rectangle's rule says), what a
 * click on it would select, when that was found too (a group that is not
 * drawn counts when everything of it that is drawn was found), less anything
 * held by another unit taken, which carries it: a frame inside the
 * rectangle is selected and its members are not, while members of a frame
 * that is not wholly inside are selected as themselves. `drawn` says
 * whether an element is drawn at all (absent: every node and frame is).
 * With `touching` (Alt held), `found` is what the rectangle touches and a
 * group that is not drawn counts when any of it was found. With Shift,
 * added to the selection there was.
 */
export function marqueeSelection(
  doc: DiagramDoc,
  found: readonly ElementRef[],
  entered: Id | null,
  before: readonly Id[],
  shift: boolean,
  drawn: (id: Id) => boolean = () => true,
  touching = false
): Id[] {
  const inside = new Set(found.map(r => r.id));
  const counts = (id: Id): boolean => {
    const el = lookup(doc, id);
    if (!el || el.kind === 'edge' || !drawn(id)) return false;
    return el.kind === 'node' || el.el.frame !== false;
  };
  const units: Id[] = [];
  // Sets, so a rectangle round thousands of elements is read in linear
  // time.
  const taken = new Set<Id>();
  const short = new Set<Id>();
  for (const r of found) {
    const unit = unitOf(doc, r.id, entered);
    if (taken.has(unit)) continue;
    if (unit !== r.id && !touching) {
      if (short.has(unit)) continue;
      if (!wholly(doc, unit, d => inside.has(d) || !counts(d))) {
        short.add(unit);
        continue;
      }
    }
    units.push(unit);
    taken.add(unit);
  }
  const ids = units.filter(id => !ancestors(doc, id).some(a => taken.has(a)));
  if (!shift) return ids;
  const out = before.slice();
  const had = new Set(before);
  for (const id of ids) if (!had.has(id)) out.push(id);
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

/** The selection in words, for a screen reader: "2 nodes selected",
 *  "1 node and 1 edge selected", "Nothing selected", one group that is
 *  not drawn as one thing ("Group of 4 elements selected"), a region by
 *  what it is ("Mind map selected"), what lies in one region with the
 *  region's words ("Topic one, in Mind map", "2 nodes selected, in Mind
 *  map"), and inside an entered group, the group first ("Inside a group
 *  of 4 elements: 1 node selected"), or as `labels` says it. */
export function describeSelection(
  doc: DiagramDoc,
  selection: readonly Id[],
  labels: Labels = DEFAULT_LABELS,
  entered: Id | null = null,
  row: RowRef | null = null
): string {
  const rowSaid = row === null ? null : describeRow(doc, row, labels);
  if (rowSaid !== null) return rowSaid;
  const only = selection.length === 1 ? lookup(doc, selection[0] as Id) : null;
  const rule = only?.kind === 'group' ? only.el.layout?.name : undefined;
  const said =
    rule !== undefined && rule !== 'stack' && only?.kind === 'group'
      ? labels.regionSelected(regionWords(only.el, labels))
      : only?.kind === 'group' && only.el.frame === false
        ? labels.groupSelected(childrenOf(doc, only.el.id).length)
        : labels.selection(
            countElements(selection, id => {
              const found = lookup(doc, id);
              if (found?.kind !== 'group') return found?.kind;
              return found.el.frame === false ? 'group' : 'frame';
            })
          );
  const region = regionRound(doc, selection);
  if (region) {
    const name =
      selection.length === 1 && only?.kind === 'node'
        ? (only.el.name ?? only.el.label ?? only.el.id).replace(/\s+/g, ' ')
        : said;
    // Entering a region is said by its words, not as entering a group.
    return labels.inRegion(name, regionWords(region, labels));
  }
  return entered !== null && lookup(doc, entered)
    ? labels.groupEntered(childrenOf(doc, entered).length, said)
    : said;
}

/** The selected row in words (`Labels.rowSelected`): its place among
 *  all the rows of its box, how many there are and its cells; null when
 *  its node has no such row. */
export function describeRow(
  doc: DiagramDoc,
  row: RowRef,
  labels: Labels = DEFAULT_LABELS
): string | null {
  const found = lookup(doc, row.id);
  const sections = found?.kind === 'node' ? found.el.compartments : undefined;
  const rs = sections?.[row.compartment];
  if (!sections || rs?.[row.row] === undefined) return null;
  let place = row.row + 1;
  let total = 0;
  sections.forEach((s, c) => {
    total += s.length;
    if (c < row.compartment) place += s.length;
  });
  const cells = readRows(rs, doc.kind).cells[row.row] ?? [];
  const words = cells.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return labels.rowSelected(place, total, words);
}

/** The region whose rule seats its members that everything in
 *  `selection` lies in, at any depth, short of the region itself. */
function regionRound(
  doc: DiagramDoc,
  selection: readonly Id[]
): DiagramGroup | undefined {
  let found: DiagramGroup | undefined;
  for (const id of selection) {
    let r = regionOf(doc, id);
    while (r && !seatsMembers(r.layout?.name)) r = regionOf(doc, r.id);
    if (!r || (found && r !== found)) return undefined;
    found = r;
  }
  return found;
}
