// Nodes and frames gliding from where they were to where a command put
// them, as Tidy up and Auto layout do, and what a growth of arriving text
// added and moved: what moved and what is new, for the canvas to
// animate.

import type { Geometry, Id, Point, Rect } from '@drawsmith/core';
import { sameBox } from '@drawsmith/core/svg';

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
  /** Nodes and frames that were not drawn before, which fade in to their
   *  own opacity. */
  readonly added: ReadonlySet<Id>;
}

/** What a growth of arriving text may animate: only the boxes the layout
 *  moved to make room glide, and only the lines at them are drawn again,
 *  so nothing a person moves or holds is carried back.
 *  @internal */
export interface GlideOnly {
  readonly moved: ReadonlySet<Id>;
  readonly lines: ReadonlySet<Id>;
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => p.x === b[i]?.x && p.y === b[i]?.y)
  );
}

/** What glides from `before` to `after`, with `only` what a growth
 *  moved; null when nothing moved and nothing was added. */
export function planGlide(
  before: Geometry,
  after: Geometry,
  id: number,
  only?: GlideOnly
): Glide | null {
  const was = new Map<Id, Rect>();
  for (const b of [...before.nodes, ...before.groups]) was.set(b.id, b);
  const from = new Map<Id, Rect>();
  const added = new Set<Id>();
  for (const b of [...after.nodes, ...after.groups]) {
    const w = was.get(b.id);
    if (!w) added.add(b.id);
    else if (!sameBox(w, b) && (!only || only.moved.has(b.id)))
      from.set(b.id, w);
  }
  const old = new Map(before.edges.map(e => [e.id, e.points]));
  const redrawn = new Set<Id>();
  for (const e of after.edges) {
    const p = old.get(e.id);
    if (!p || (!samePoints(p, e.points) && (!only || only.lines.has(e.id))))
      redrawn.add(e.id);
  }
  if (from.size === 0 && (!only || (added.size === 0 && redrawn.size === 0)))
    return null;
  return { id, from, redrawn, added };
}
