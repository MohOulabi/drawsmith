// What moving and resizing share about snapping: which boxes stay still,
// and which of the guides a snap returns are worth drawing.

import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import { ancestors, editorGrid, lookup } from '@drawsmith/core/edit';
import { backdropIds } from '@drawsmith/core/svg';
import type { SnapBox, SnapGuide, SnapKind, SnapOptions } from '../../../snap';
import type { Picture } from '../picture';

/** How snapping behaves in the editor: lining up and even spacing, no
 *  grid, within the snap module's default reach. */
export const SNAP_OPTIONS: SnapOptions = {
  align: true,
  spacing: true,
  grid: 0,
};

/** How snapping behaves in `doc`: as `SNAP_OPTIONS`, and to the grid
 *  while the document shows one, where no other box is in reach. */
export function snapOptions(doc: DiagramDoc): SnapOptions {
  const grid = editorGrid(doc);
  return grid.style === 'none'
    ? SNAP_OPTIONS
    : { ...SNAP_OPTIONS, grid: grid.size };
}

/**
 * The boxes that stay still while `moving` (nodes and groups) change:
 * every drawn node and frame except those that move, what they hold, and
 * the frames round them, which are fitted again as they go and would
 * otherwise pull the moving set after themselves. Backdrops are left out:
 * a moving backdrop snaps to other boxes, but nothing snaps to one.
 */
export function stillBoxes(
  picture: Picture,
  doc: DiagramDoc,
  moving: readonly Id[]
): SnapBox[] {
  const set = new Set(moving);
  const out: SnapBox[] = [];
  const backdrops = backdropIds(doc);
  const skip = (id: Id): boolean =>
    set.has(id) ||
    backdrops.has(id) ||
    ancestors(doc, id).some(a => set.has(a));
  const around = new Set<Id>();
  for (const id of moving) for (const a of ancestors(doc, id)) around.add(a);
  for (const b of picture.geometry.nodes)
    if (!skip(b.id)) out.push({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
  for (const b of picture.geometry.groups)
    if (!skip(b.id) && !around.has(b.id))
      out.push({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
  return out;
}

/** The nodes and groups among `ids` a move carries: not edges, not
 *  locked, not a group holding something locked, not a node without a
 *  position, as `moveBy` decides. */
export function movingUnits(doc: DiagramDoc, ids: readonly Id[]): Id[] {
  const locked = new Set<Id>();
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (el.locked) {
      locked.add(el.id);
      for (const a of ancestors(doc, el.id)) locked.add(a);
    }
  return ids.filter(id => {
    const found = lookup(doc, id);
    if (!found || found.kind === 'edge' || locked.has(id)) return false;
    return found.kind === 'group' || found.el.x !== undefined;
  });
}

/**
 * The guides worth drawing for one snap. A row of boxes of one height
 * lined up exactly gives a guide along their tops, middles and bottoms at
 * once, and a snap may hold both a line and an even gap. Per axis this
 * keeps only the guides of the kind that decided the snap (none when
 * nothing snapped on that axis), and of alignment lines the one nearest
 * the pointer, so a person sees why the box stopped where it did.
 */
export function shownGuides(
  guides: readonly SnapGuide[],
  kinds: { x: SnapKind | null; y: SnapKind | null },
  pointer: Point
): SnapGuide[] {
  const out: SnapGuide[] = [];
  for (const axis of ['x', 'y'] as const) {
    const kind = kinds[axis];
    if (kind === 'align') {
      let best: SnapGuide | null = null;
      let far = Number.POSITIVE_INFINITY;
      for (const g of guides) {
        if (g.kind !== 'align' || g.axis !== axis) continue;
        const d = Math.abs(g.at - pointer[axis]);
        if (d < far) {
          far = d;
          best = g;
        }
      }
      if (best) out.push(best);
    } else if (kind === 'spacing')
      for (const g of guides)
        if (g.kind === 'gap' && g.axis === axis) out.push(g);
  }
  return out;
}
