/* Test support: a document whose lines end at fixed places on every kind
   of outline, and how to read where a drawing ends them. Places include
   ones the 45-degree rule moves: near a rounded corner, on a circle's
   round end, on a wide diamond's left side, which no part of it faces. */

import type { EdgePath, Rect } from '../geometry/types';
import type { DiagramDoc, DiagramNode, Point } from '../model/types';
import { fixedEnd } from '../routing/end-point';
import { type ShapeRegistry, shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { withCorners } from '../shapes/with-corners';
import { roundPx } from '../text/rules';

/** A host's own shape: a tag, pointed on the right. */
export const TAG: ShapeDefinition = {
  name: 'custom:tag',
  size: { w: 120, h: 60 },
  outline: (w, h) =>
    `M0,0 L${w - 30},0 L${w},${h / 2} L${w - 30},${h} L0,${h} Z`,
};

/** The registry the fixture is drawn with: the host's shape, on the
 *  default theme's corners, as `renderDiagram` draws. */
export const FIXED_SHAPES: ShapeRegistry = withCorners(
  shapeRegistry([TAG]),
  undefined
);

const NODES: DiagramNode[] = [
  { id: 'rect', label: 'Rect', style: { radius: 0 } },
  { id: 'round', label: 'Round' },
  { id: 'diamond', label: 'Gate', shape: 'diamond', w: 140, h: 70 },
  { id: 'circle', label: 'Hub', shape: 'circle', w: 90, h: 90 },
  { id: 'cylinder', label: 'Store', shape: 'cylinder' },
  { id: 'tag', label: 'Tag', shape: 'custom:tag' },
];

/** The edges, each with a fixed end or two, and no heads, so a drawn
 *  path starts and ends exactly at its ends. */
const EDGES: DiagramDoc['edges'] = [
  ['a', 'rect', 'bottom', 0.2, 'round', 'top', 0],
  ['b', 'rect', 'right', 0.5, 'diamond', 'left', 0.2],
  ['c', 'round', 'bottom', 0.95, 'circle', 'top', 0.05],
  ['d', 'diamond', 'bottom', 0.1, 'cylinder', 'top', 0.3],
  ['e', 'circle', 'right', 0.9, 'tag', 'left', 0.75],
  ['f', 'cylinder', 'right', 0.6, 'tag', 'bottom', 0.9],
  ['g', 'tag', 'top', 0.4, 'rect', 'bottom', 0.85],
].map(([id, from, fromPort, fromAt, to, toPort, toAt]) => ({
  id: id as string,
  from: from as string,
  to: to as string,
  fromPort: fromPort as 'top',
  fromAt: fromAt as number,
  toPort: toPort as 'top',
  toAt: toAt as number,
  toHead: 'none' as const,
}));

/** The fixture without positions, for a fresh layout. */
export function fixedEndsDoc(
  routing?: 'orthogonal' | 'straight' | 'curved'
): DiagramDoc {
  return {
    version: 1,
    direction: 'TB',
    nodes: NODES.map(n => ({ ...n })),
    edges: EDGES.map(e => (routing ? { ...e, routing } : { ...e })),
  };
}

/** The fixture with every node placed. */
export function placedFixedEndsDoc(
  routing?: 'orthogonal' | 'straight' | 'curved'
): DiagramDoc {
  const at: Record<string, [number, number]> = {
    rect: [0, 0],
    round: [-40, 220],
    diamond: [300, 160],
    circle: [-120, 460],
    cylinder: [320, 440],
    tag: [80, 680],
  };
  const d = fixedEndsDoc(routing);
  for (const n of d.nodes) {
    const p = at[n.id] as [number, number];
    n.x = p[0];
    n.y = p[1];
  }
  return d;
}

/** Where each edge of `doc` must start and end, by the one rule, at the
 *  boxes it was drawn with, rounded as every drawing rounds. */
export function expectedEnds(
  doc: DiagramDoc,
  boxes: readonly (Rect & { id: string })[],
  shapes: ShapeRegistry = FIXED_SHAPES
): Map<string, [Point, Point]> {
  const box = new Map(boxes.map(b => [b.id, b]));
  const node = new Map(doc.nodes.map(n => [n.id, n]));
  const out = new Map<string, [Point, Point]>();
  const round = (p: Point): Point => ({
    x: roundPx(p.x) + 0,
    y: roundPx(p.y) + 0,
  });
  for (const e of doc.edges) {
    const a = fixedEnd(
      shapes,
      node.get(e.from),
      box.get(e.from) as Rect,
      e.fromPort,
      e.fromAt
    );
    const b = fixedEnd(
      shapes,
      node.get(e.to),
      box.get(e.to) as Rect,
      e.toPort,
      e.toAt
    );
    if (a && b) out.set(e.id, [round(a), round(b)]);
  }
  return out;
}

/** The first and last points of each path. */
export function endsOfPaths(
  paths: readonly EdgePath[]
): Map<string, [Point, Point]> {
  return new Map(
    paths.map(p => [
      p.id,
      [p.points[0] as Point, p.points[p.points.length - 1] as Point],
    ])
  );
}

/** The first and last points of each edge's line as an SVG string draws
 *  it, read from the path's data. */
export function endsOfSvg(svg: string): Map<string, [Point, Point]> {
  const out = new Map<string, [Point, Point]>();
  const re =
    /data-drawsmith-kind="edge" data-drawsmith-id="([^"]+)"><path d="([^"]+)"/g;
  for (const m of svg.matchAll(re)) {
    const pairs = [...(m[2] as string).matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(
      q => ({ x: Number(q[1]), y: Number(q[2]) })
    );
    if (pairs.length >= 2)
      out.set(m[1] as string, [
        pairs[0] as Point,
        pairs[pairs.length - 1] as Point,
      ]);
  }
  return out;
}
