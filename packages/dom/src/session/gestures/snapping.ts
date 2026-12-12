// What the gestures share about snapping: which boxes stay still, which
// of the guides a snap returns are worth drawing, and the list of them a
// gesture shows.

import type { DiagramDoc, Id, Rect } from '@drawsmith/core';
import {
  backdropIds,
  lockedBy,
  seatsMembers,
  stackOf,
} from '@drawsmith/core/document';
import { ancestors, editorGrid, lookup } from '@drawsmith/core/edit';
import { rotatedBounds, visibility } from '@drawsmith/core/svg';
import type { SnapBox, SnapGuide, SnapKind, SnapOptions } from '../../snap';
import type { SnappingOptions } from '../parts';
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

/** The least and the most a host's `distance` may be, in screen pixels:
 *  less would snap to nothing, and more would pull a box across the
 *  canvas. */
const REACH = { min: 1, max: 32, usual: 6 } as const;

const OFF: SnapOptions = { off: true };

/** What a host chose about snapping (`EditorBaseOptions.snapping`), as
 *  the options a gesture gives each call of the snap module: every field
 *  filled in, so a change made while a drag runs wins over what its
 *  session was made with, and `off` alone for `false`, which is what a
 *  held Cmd or Ctrl means too. */
export function hostSnapping(
  given: SnappingOptions | false | undefined
): SnapOptions {
  if (given === false) return OFF;
  const d = given?.distance;
  return {
    off: false,
    distance:
      typeof d === 'number' && !Number.isNaN(d)
        ? Math.min(REACH.max, Math.max(REACH.min, d))
        : REACH.usual,
    align: given?.align !== false,
    spacing: given?.spacing !== false,
    sameSize: given?.sameSize !== false,
  };
}

/**
 * The boxes that stay still while `moving` (nodes and groups) change:
 * every drawn node and frame except those that move, what they hold, and
 * the frames round them that are fitted round their members, which are
 * fitted again as they go and would otherwise pull the moving set after
 * themselves. A frame round them with bounds of its own holds still, so a
 * member lines up with its edges and its middle. Backdrops are left out:
 * a moving backdrop snaps to other boxes, but nothing snaps to one. A
 * turned node stands by its bounds, the box it is drawn in.
 * `host` is what the host says about layout, as `visibility` takes it.
 */
export function stillBoxes(
  picture: Picture,
  doc: DiagramDoc,
  moving: readonly Id[],
  host?: Parameters<typeof visibility>[1]
): SnapBox[] {
  const set = new Set(moving);
  const out: SnapBox[] = [];
  const backdrops = backdropIds(doc);
  const drawn = drawnIn(visibility(doc, host));
  const skip = (id: Id): boolean =>
    !drawn(id) ||
    set.has(id) ||
    backdrops.has(id) ||
    ancestors(doc, id).some(a => set.has(a));
  const around = new Set<Id>();
  for (const id of moving)
    for (const a of ancestors(doc, id)) if (!sized(doc, a)) around.add(a);
  // A turned node snaps by the box it is drawn in.
  for (const n of picture.geometry.nodes)
    if (!skip(n.id)) {
      const b = rotatedBounds(n);
      out.push({ id: n.id, x: b.x, y: b.y, w: b.w, h: b.h });
    }
  for (const b of picture.geometry.groups)
    if (!skip(b.id) && !around.has(b.id))
      out.push({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
  return out;
}

/**
 * The boxes the units `moving` snap by: each one's bounds as drawn, a
 * turned node's the box it is drawn in. A group that is not drawn is
 * seen only through what it holds, so it snaps by its drawn members and
 * never by the box round them with a frame's room, which no one sees. A
 * region keeps the box its rule drew. `host` is as `visibility` takes it.
 */
export function movingBoxes(
  picture: Picture,
  doc: DiagramDoc,
  moving: readonly Id[],
  host?: Parameters<typeof visibility>[1]
): Rect[] {
  const drawn = drawnIn(visibility(doc, host));
  return moving.flatMap(id => {
    const found = lookup(doc, id);
    const held =
      found?.kind === 'group' &&
      !drawn(id) &&
      !seatsMembers(found.el.layout?.name)
        ? [...doc.nodes, ...(doc.groups ?? [])]
            .filter(m => drawn(m.id) && ancestors(doc, m.id).includes(id))
            .map(m => picture.bounds(m.id))
        : [];
    return (held.length > 0 ? held : [picture.bounds(id)]).filter(
      (b): b is Rect => b !== undefined
    );
  });
}

/** Whether an element is drawn, by `visibility`: a hidden node, a group
 *  that is not drawn and what a collapsed frame holds each have a box and
 *  are not in the picture. */
function drawnIn(vis: ReturnType<typeof visibility>): (id: Id) => boolean {
  return id => vis.nodes.has(id) || vis.frames.has(id) || vis.collapsed.has(id);
}

/** Whether group `id` is drawn at bounds of its own, which a member
 *  moving or growing inside it leaves where they are: all four stored,
 *  and no rule (a stack or a region) placing it. */
function sized(doc: DiagramDoc, id: Id): boolean {
  const found = lookup(doc, id);
  if (found?.kind !== 'group') return false;
  const g = found.el;
  return (
    g.x !== undefined &&
    g.y !== undefined &&
    g.w !== undefined &&
    g.h !== undefined &&
    g.layout === undefined
  );
}

/** The nodes and groups among `ids` a move carries: not edges, not
 *  locked, not a group holding something locked, not a node without a
 *  position, and not a group with no position of its own that holds no
 *  node with one (where the layout places everything), unless it is a
 *  stack that no stack holds (a board), which moves by its corner, as
 *  `moveBy` decides. */
export function movingUnits(doc: DiagramDoc, ids: readonly Id[]): Id[] {
  const locked = new Set<Id>();
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (lockedBy(doc, el.id) !== undefined) {
      locked.add(el.id);
      for (const a of ancestors(doc, el.id)) locked.add(a);
    }
  return ids.filter(id => {
    const found = lookup(doc, id);
    if (!found || found.kind === 'edge' || locked.has(id)) return false;
    if (found.el.x !== undefined) return true;
    if (
      found.kind === 'group' &&
      found.el.layout?.name === 'stack' &&
      !stackOf(doc, id)
    )
      return true;
    return (
      found.kind === 'group' &&
      doc.nodes.some(
        n => n.x !== undefined && ancestors(doc, n.id).includes(id)
      )
    );
  });
}

/**
 * The guides worth drawing for one snap: on an axis that lining up or a
 * gap decided, every guide of that axis that holds, so a box of a
 * neighbour's width set under it shows its left edge, its centre and its
 * right edge in line at once, and a line and equal gaps show together.
 * A resized edge that a line, a gap or a neighbour's size decided shows
 * all three kinds the same way.
 * On an axis nothing decided, or the grid did, none: a line that holds
 * there by accident did not stop the box. A gesture that keeps an axis
 * still (a move held to one axis, a segment sliding square to itself)
 * passes null for it.
 */
export function shownGuides(
  guides: readonly SnapGuide[],
  kinds: { x: SnapKind | null; y: SnapKind | null }
): SnapGuide[] {
  const shows = (kind: SnapKind | null): boolean =>
    kind !== null && kind !== 'grid';
  return guides.filter(g => shows(kinds[g.axis]));
}

const NO_GUIDES: readonly SnapGuide[] = [];

/** The guides a gesture shows, kept so that a frame which finds the same
 *  ones again changes nothing. */
export interface GuideList {
  /** The guides shown now. The same array until they change. */
  readonly shown: readonly SnapGuide[];
  /** Shows `next`. True when it differs from what was shown. */
  show(next: readonly SnapGuide[]): boolean;
}

/** An empty list of guides for one gesture. The list last shown is kept
 *  as text, so each frame writes out only the one it found. */
export function guideList(): GuideList {
  let shown = NO_GUIDES;
  let text = '';
  return {
    get shown() {
      return shown;
    },
    show(next) {
      const now = next.length > 0 ? JSON.stringify(next) : '';
      if (now === text) return false;
      text = now;
      shown = next.length > 0 ? next : NO_GUIDES;
      return true;
    },
  };
}
