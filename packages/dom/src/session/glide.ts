// Nodes and frames gliding from where they were to where a command put
// them, as Tidy up and Auto layout do: what moved, for the canvas to
// animate.

import type { Geometry, Id, Point, Rect } from '@drawsmith/core';

function sameBox(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** Nodes and frames gliding from where they were to where a command put
 *  them, for a binding to animate. */
export interface Glide {
  /** Which glide this is: a new one has a new number. */
  readonly id: number;
  /** Each node and frame that moved or changed size, with its box
   *  before. */
  readonly from: ReadonlyMap<Id, Rect>;
  /** Edges drawn along a new line, which fade in as the nodes arrive. */
  readonly redrawn: ReadonlySet<Id>;
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => p.x === b[i]?.x && p.y === b[i]?.y)
  );
}

/** What glides from `before` to `after`; null when nothing moved. */
export function planGlide(
  before: Geometry,
  after: Geometry,
  id: number
): Glide | null {
  const was = new Map<Id, Rect>();
  for (const b of [...before.nodes, ...before.groups]) was.set(b.id, b);
  const from = new Map<Id, Rect>();
  for (const b of [...after.nodes, ...after.groups]) {
    const w = was.get(b.id);
    if (w && !sameBox(w, b)) from.set(b.id, w);
  }
  if (from.size === 0) return null;
  const old = new Map(before.edges.map(e => [e.id, e.points]));
  const redrawn = new Set<Id>();
  for (const e of after.edges) {
    const p = old.get(e.id);
    if (!p || !samePoints(p, e.points)) redrawn.add(e.id);
  }
  return { id, from, redrawn };
}
