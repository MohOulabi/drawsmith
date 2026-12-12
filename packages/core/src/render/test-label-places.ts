/* Test support: a document whose lines carry labels set by hand, on
   every kind of line, at ends, beside lines, and where one would cover a
   node; and how to read where a drawing puts them. */

import type { EdgePath, NodeBox } from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Point } from '../model/types';
import { labelCenter } from '../routing/label-place';
import { routingOf } from '../routing/routing-of';

const EDGES: DiagramEdge[] = [
  // Along an orthogonal route, beside it on either side.
  {
    id: 'ab',
    from: 'a',
    to: 'b',
    label: 'left',
    labelAt: 0.3,
    labelOffset: 14,
  },
  {
    id: 'bc',
    from: 'b',
    to: 'c',
    label: 'right',
    labelAt: 0.6,
    labelOffset: -10,
  },
  // At an end, which is kept clear of the head.
  { id: 'ac', from: 'a', to: 'c', label: 'start', labelAt: 0 },
  // An automatic label beside them, which keeps off the set ones.
  { id: 'cd', from: 'c', to: 'd', label: 'auto' },
  // Set where it would cover a node: drawn beside the line.
  { id: 'ad', from: 'a', to: 'd', label: 'over', labelAt: 1, labelOffset: 40 },
  // Plain lines.
  {
    id: 'bd',
    from: 'b',
    to: 'd',
    label: 'straight',
    routing: 'straight',
    labelAt: 0.4,
    labelOffset: 8,
  },
  {
    id: 'db',
    from: 'd',
    to: 'b',
    label: 'curved',
    routing: 'curved',
    labelAt: 0.7,
    labelOffset: -6,
  },
];

/** The fixture without positions, for a fresh layout. */
export function labelPlacesDoc(): DiagramDoc {
  return {
    version: 1,
    direction: 'LR',
    nodes: ['a', 'b', 'c', 'd'].map(id => ({
      id,
      label: id.toUpperCase(),
    })),
    edges: EDGES.map(e => ({ ...e })),
  };
}

/** The fixture with every node placed. */
export function placedLabelPlacesDoc(): DiagramDoc {
  const at: Record<string, Point> = {
    a: { x: 0, y: 0 },
    b: { x: 320, y: 0 },
    c: { x: 320, y: 240 },
    d: { x: 0, y: 260 },
  };
  const doc = labelPlacesDoc();
  return {
    ...doc,
    nodes: doc.nodes.map(n => ({ ...n, ...at[n.id] })),
  };
}

/** Where the one rule puts each set label of `doc` on `paths`, by edge. */
export function expectedLabels(
  doc: DiagramDoc,
  paths: readonly EdgePath[],
  nodes: readonly NodeBox[]
): Map<string, Point> {
  const out = new Map<string, Point>();
  for (const e of doc.edges) {
    const path = paths.find(p => p.id === e.id);
    if (e.labelAt === undefined || !path?.label) continue;
    out.set(
      e.id,
      labelCenter(
        path.points,
        routingOf(doc, e),
        {
          at: e.labelAt,
          ...(e.labelOffset !== undefined ? { offset: e.labelOffset } : {}),
        },
        { w: path.label.w, h: path.label.h },
        nodes
      )
    );
  }
  return out;
}

/** The centre of each middle label box on `paths`, by edge. */
export function labelsOfPaths(paths: readonly EdgePath[]): Map<string, Point> {
  const out = new Map<string, Point>();
  for (const p of paths)
    if (p.label)
      out.set(p.id, {
        x: p.label.x + p.label.w / 2,
        y: p.label.y + p.label.h / 2,
      });
  return out;
}

/** The centre of each edge's label backing in an SVG string `renderSvg`
 *  wrote: halfway between the backing's first two straight runs across
 *  and down. */
export function labelsOfSvg(svg: string): Map<string, Point> {
  const out = new Map<string, Point>();
  const re =
    /<g[^>]*data-drawsmith-kind="edge"[^>]*data-drawsmith-id="([^"]+)"[^>]*>\s*<path d="M(-?[\d.]+),(-?[\d.]+) H(-?[\d.]+)[^V]*V(-?[\d.]+)[^V]*V(-?[\d.]+)/g;
  for (const m of svg.matchAll(re)) {
    const [, id, mx, , hx, v1, v2] = m;
    if (!/data-drawsmith-part="edge-label"/.test(m[0])) continue;
    out.set(id as string, {
      x: (Number(mx) + Number(hx)) / 2,
      y: (Number(v1) + Number(v2)) / 2,
    });
  }
  return out;
}

/** Holds every set label drawn in `drawn` to where the rule puts it, within
 *  the rounding of a drawing. */
export function sameLabels(
  want: ReadonlyMap<string, Point>,
  drawn: ReadonlyMap<string, Point>,
  expect: (ok: boolean, message: string) => void
): void {
  for (const [id, p] of want) {
    const q = drawn.get(id);
    expect(
      !!q && Math.abs(q.x - p.x) <= 0.05 && Math.abs(q.y - p.y) <= 0.05,
      `${id}: want ${p.x},${p.y}, drawn ${q?.x},${q?.y}`
    );
  }
}
