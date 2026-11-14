/* Resizing several elements together, as dragging a handle of the box
   round a selection does: the box is given a new box, and every node's
   place and size, and every frame's that has bounds of its own, is scaled
   by the box's change about the point that stays, so the arrangement keeps
   its shape. Frames fitted round what they hold are fitted again, as
   always. Locked elements stay where they are. */

import { keptBends, type MovedBox } from '../geometry/bends';
import type { DiagramDoc, DiagramGroup, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { editorGrid } from './document';
import type { TargetArgs } from './elements';
import type { Box } from './geometry';
import { ancestors, childrenOf, isLocked, lookup, targets } from './model';
import { placedByLayout } from './tidy';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** What a resize of several elements takes in. */
export interface ResizeParts {
  /** The targets that take part, outermost first in the order given:
   *  nodes and groups, never edges, none inside another. */
  readonly units: readonly Id[];
  /** The nodes, and the frames with bounds of their own, whose boxes are
   *  scaled: the units and what they hold. */
  readonly scaled: readonly Id[];
  /** The drawn frames fitted round what they hold, among the units and
   *  inside them, which are fitted again round their scaled members. */
  readonly fitted: readonly Id[];
}

/** A drawn frame whose author gave it a box: it is scaled as a node is. */
function bounded(g: DiagramGroup): boolean {
  return (
    g.frame !== false &&
    g.x !== undefined &&
    g.y !== undefined &&
    g.w !== undefined &&
    g.h !== undefined
  );
}

/**
 * What resizing `ids` together scales: a node unless it is locked; a drawn
 * frame with everything it holds, unless it or anything in it is locked;
 * a group that is not drawn stands for its members, each by the same rule.
 * Edges are carried and are never parts. With `ignoreLocks`, locked
 * elements count as any other, as a program's own edit takes them.
 */
export function resizeParts(
  doc: DiagramDoc,
  ids: readonly Id[],
  ignoreLocks = false
): ResizeParts {
  const locked = (id: Id) =>
    !ignoreLocks && lookup(doc, id)?.el.locked === true;
  const given = new Set<Id>();
  for (const id of ids) {
    const kind = lookup(doc, id)?.kind;
    if (kind === 'node' || kind === 'group') given.add(id);
  }
  const units: Id[] = [];
  const scaled: Id[] = [];
  const fitted: Id[] = [];
  const seen = new Set<Id>();
  /** Whether anything in group `id`, or the group, is locked. */
  const holdsLocked = (id: Id): boolean => {
    if (locked(id)) return true;
    return childrenOf(doc, id).some(c =>
      lookup(doc, c)?.kind === 'group' ? holdsLocked(c) : locked(c)
    );
  };
  /** Takes `id` in; true when anything of it takes part. */
  const visit = (id: Id): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    const found = lookup(doc, id);
    if (!found || found.kind === 'edge') return false;
    if (found.kind === 'node') {
      if (locked(id)) return false;
      scaled.push(id);
      return true;
    }
    const g = found.el;
    if (g.frame === false) {
      if (locked(id)) return false;
      let any = false;
      for (const c of childrenOf(doc, id)) any = visit(c) || any;
      return any;
    }
    if (holdsLocked(id)) return false;
    if (bounded(g)) scaled.push(id);
    else fitted.push(id);
    for (const c of childrenOf(doc, id)) visit(c);
    return true;
  };
  for (const id of given) {
    if (ancestors(doc, id).some(a => given.has(a))) continue;
    if (visit(id)) units.push(id);
  }
  return { units, scaled, fitted };
}

/** Arguments of `resizeSelection`. */
export interface ResizeSelectionArgs extends TargetArgs {
  /** The new box round what is resized. */
  to: Box;
  /** The box round what is resized before the change. Absent: the box
   *  round the boxes of the parts (`boxes`, else the document's). */
  from?: Box;
  /** The boxes of nodes and groups before the change, as drawn: needed
   *  for nodes whose place or size layout decides, and for frames fitted
   *  round what they hold. Absent for an element: the document's. */
  boxes?: Readonly<Record<Id, Box>>;
  /** The bend points of lines before the change, for a drag that runs the
   *  command once a frame from where it started. Absent for a line: the
   *  document's. */
  waypoints?: Readonly<Record<Id, readonly Point[]>>;
  /** The least size each node or frame may take, as the view measures
   *  its label or title. Absent: one unit. The box stops shrinking along
   *  an axis when any part would go below its own least size there, so
   *  the arrangement never changes shape. */
  least?: Readonly<Record<Id, { w: number; h: number }>>;
  /** When true and the document shows a grid, the edges of `to` that
   *  moved are put on the nearest grid line first. */
  grid?: boolean;
}

type Full = { x: number; y: number; w: number; h: number };

function fullBox(el: {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}): Full | undefined {
  const { x, y, w, h } = el;
  return x === undefined ||
    y === undefined ||
    w === undefined ||
    h === undefined
    ? undefined
    : { x, y, w, h };
}

/** The scale along one axis after the least sizes: never below what
 *  keeps every part at its least, unless the parts are below it already,
 *  when the scale is kept from shrinking them further. */
function clampScale(k: number, least: number): number {
  return Math.max(k, Math.min(1, least));
}

/** The new start and size along one axis for scale `k`, about the point
 *  the asked change holds still. */
function axis(
  from0: number,
  fromSize: number,
  to0: number,
  toSize: number,
  k: number
): [number, number] {
  const asked = fromSize > 0 ? toSize / fromSize : 1;
  if (k === asked) return [to0, toSize];
  // The point that stays: where start maps to itself under the asked
  // change. A change that only moves holds nothing still, and its scale
  // is never clamped.
  const still = (to0 - from0 * asked) / (1 - asked);
  return [still + (from0 - still) * k, fromSize * k];
}

/**
 * Scales the selected nodes and groups (or `ids`) from the box round them
 * to `to`: each node's place and size, and each frame's with bounds of its
 * own, is mapped by the change, rounded to whole units at its edges, so
 * gaps and sizes keep their proportions. Frames fitted round what they
 * hold are fitted again; a group that is not drawn stands for its members;
 * locked nodes, and frames holding one, stay as they are. A node placed or
 * sized by layout takes a stored box from `boxes`. Bend points of lines
 * with both ends resized are scaled with them; a line with one end
 * resized keeps the bend points a move of that end would keep. Text
 * size is not scaled. Running it again with the same box changes nothing.
 */
export const resizeSelection: Command<ResizeSelectionArgs> = (ctx, args) => {
  const doc = ctx.doc;
  if (placedByLayout(doc)) return NOTHING;
  const parts = resizeParts(doc, targets(ctx, args.ids), ctx.ignorePolicy);
  if (parts.scaled.length === 0) return NOTHING;
  const boxOf = (id: Id): Full | undefined => {
    const given = args.boxes?.[id];
    const el = lookup(doc, id)?.el as
      | { x?: number; y?: number; w?: number; h?: number }
      | undefined;
    if (!el) return undefined;
    return given ? fullBox(given) : fullBox(el);
  };
  const start = new Map<Id, Full>();
  for (const id of parts.scaled) {
    const b = boxOf(id);
    if (b && b.w > 0 && b.h > 0) start.set(id, b);
  }
  if (start.size === 0) return NOTHING;
  let from = args.from;
  if (!from) {
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    const take = (b: Full) => {
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    };
    for (const b of start.values()) take(b);
    for (const id of parts.fitted) {
      const b = args.boxes?.[id];
      if (b) take(b);
    }
    from = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  let to = args.to;
  const grid = args.grid ? editorGrid(doc) : null;
  if (grid && grid.style !== 'none') {
    const g = grid.size;
    const on = (v: number, was: number) =>
      v === was ? v : Math.round(v / g) * g;
    const l = on(to.x, from.x);
    const t = on(to.y, from.y);
    const r = on(to.x + to.w, from.x + from.w);
    const b = on(to.y + to.h, from.y + from.h);
    to = { x: l, y: t, w: Math.max(0, r - l), h: Math.max(0, b - t) };
  }
  if (from.w <= 0 || from.h <= 0) return NOTHING;
  // The least scale on each axis that keeps every part at its least.
  let leastX = 0;
  let leastY = 0;
  for (const [id, b] of start) {
    const l = args.least?.[id];
    leastX = Math.max(leastX, Math.max(1, l?.w ?? 1) / b.w);
    leastY = Math.max(leastY, Math.max(1, l?.h ?? 1) / b.h);
  }
  const kx = clampScale(to.w / from.w, leastX);
  const ky = clampScale(to.h / from.h, leastY);
  const [tx, tw] = axis(from.x, from.w, to.x, to.w, kx);
  const [ty, th] = axis(from.y, from.h, to.y, to.h, ky);
  const mapX = (v: number) => Math.round(tx + (v - from.x) * (tw / from.w));
  const mapY = (v: number) => Math.round(ty + (v - from.y) * (th / from.h));
  const mapPoint = (p: Point): Point => ({ x: mapX(p.x), y: mapY(p.y) });

  const ops: Op[] = [];
  const moved = new Set<Id>();
  const changed = new Map<Id, MovedBox>();
  for (const [id, b] of start) {
    const x = mapX(b.x);
    const y = mapY(b.y);
    // Rounding never takes a part below its least size.
    const l = args.least?.[id];
    const w = Math.max(1, Math.ceil((l?.w ?? 1) - 1e-6), mapX(b.x + b.w) - x);
    const h = Math.max(1, Math.ceil((l?.h ?? 1) - 1e-6), mapY(b.y + b.h) - y);
    const el = lookup(doc, id)?.el as {
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    };
    if (el.x === x && el.y === y && el.w === w && el.h === h) continue;
    ops.push({ op: 'update', id, set: { x, y, w, h } });
    moved.add(id);
    changed.set(id, { was: b, now: { x, y, w, h } });
  }
  if (ops.length === 0) return NOTHING;
  // Frames fitted round what changed change with it.
  for (const id of parts.fitted) moved.add(id);
  for (const e of doc.edges) {
    const ends = Number(moved.has(e.from)) + Number(moved.has(e.to));
    if (ends === 0 || isLocked(ctx, e.id)) continue;
    const was = args.waypoints?.[e.id] ?? e.waypoints;
    let waypoints: readonly Point[];
    if (ends === 1) {
      // One end stays: the bends are kept as a move of that end keeps
      // them, judged from where the drag began. An end whose box is not
      // known here (a frame fitted round what changed) gives them up.
      if (!was || was.length === 0) continue;
      const judged = changed.has(e.from) || changed.has(e.to);
      waypoints = judged
        ? (keptBends({ ...e, waypoints: [...was] }, changed, boxOf) ?? [])
        : [];
    } else {
      if (!was || was.length === 0) continue;
      waypoints = was.map(mapPoint);
    }
    const now = e.waypoints;
    if (
      now &&
      now.length === waypoints.length &&
      now.every((p, i) => {
        const q = waypoints[i] as Point;
        return p.x === q.x && p.y === q.y;
      })
    )
      continue;
    if (waypoints.length === 0) {
      if (now) ops.push({ op: 'update', id: e.id, unset: ['waypoints'] });
      continue;
    }
    ops.push({
      op: 'update',
      id: e.id,
      set: { waypoints: waypoints.map(q => ({ x: q.x, y: q.y })) },
    });
  }
  return { ops };
};
