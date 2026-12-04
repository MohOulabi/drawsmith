/* The layered layout: ELK's layered algorithm behind our own
   cycle-breaking pass, frames fitted round ELK's boxes, and edges routed by
   ELK or by the edge router, whichever reads better. It is its own entry
   (`@drawsmith/core/internal/layout/layered`), which layout loads on demand as it
   loads ELK itself, so a page that draws documents with positions, or
   only sequence diagrams, mind maps and trees, never loads it. */

import { withBounds } from '../geometry/angle';
import type { Geometry, NodeBox, Rect, Size, Sizes } from '../geometry/types';
import { ENDS, endOf } from '../model/ends';
import type { DiagramDoc, Id } from '../model/types';
import { busesOf } from '../routing/bus';
import { type OutlineOf, outlinesFor } from '../routing/clip-ends';
import { type BarEnds, barEnds, endSpec } from '../routing/end-point';
import { placeLabels } from '../routing/labels';
import { plainEdge } from '../routing/plain-route';
import { routingOf } from '../routing/routing-of';
import { DEFAULT_STROKE, headsOf, headWidth } from '../shapes/heads';
import type { ShapeRegistry } from '../shapes/registry';
import { buildElkGraph, readElkGraph } from './elk-graph';
import { runElk } from './elk-runner';
import { finish } from './finish';
import { freshFrames } from './fresh-frames';
import { type Prepared, prepare } from './graph';
import type { LayoutDocOptions, LayoutDocResult } from './layout-doc';
import { withinLoadLimit } from './load-limit';
import { aborted, failed, type LayoutNote } from './notes';

/** The most edges (hidden ones included) `routes: 'auto'` tries the router
 *  on. The router's time follows how crowded a diagram is more than its
 *  size: a few milliseconds for most diagrams, about 0.1 s for a grouped
 *  service map just under this limit, then 0.5 s at 700 edges and 1.9 s at
 *  760. Above it ELK's routes are kept and the router is never loaded. */
export const AUTO_ROUTE_LIMIT = 300;

/** What a unit of length run alongside a frame border costs the router on
 *  top of its length, when a fresh layout asks it to keep off borders: a
 *  tenth, enough to choose between routes that are otherwise alike. */
const BORDER_COST = 0.1;

/** Lays a document out afresh with ELK's layered layout. */
export async function layoutLayered(
  doc: DiagramDoc,
  sizes: Sizes,
  shapes: ShapeRegistry,
  o: LayoutDocOptions,
  notes: LayoutNote[]
): Promise<LayoutDocResult> {
  const p = prepare(doc, sizes, shapes, notes, o);
  const built = buildElkGraph(doc, p, shapes);
  const result = await runElk(
    built.graph,
    {
      ...(o.elk ? { elk: o.elk } : {}),
      ...(o.worker !== undefined ? { worker: o.worker } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
    },
    notes
  );
  if ('reason' in result)
    return result.reason === 'aborted'
      ? aborted(notes)
      : failed(notes, `ELK failed: ${result.message}`);

  const vertical = doc.direction !== 'LR' && doc.direction !== 'RL';
  // ELK's boxes are routed afresh; the document's waypoints belong to its
  // old positions, which layered layout does not keep.
  const fresh = {
    ...doc,
    edges: doc.edges.map(({ waypoints: _w, ...e }) => e),
  };
  const buses = busesOf(fresh, shapes);
  const nodeById = new Map(p.nodes.map(n => [n.id, n]));
  const outlineOf = outlinesFor(nodeById, shapes);
  // The ends on bars, worked out once for the boxes ELK's are read into.
  const barsFor = new WeakMap<ReadonlyMap<Id, Rect>, BarEnds>();
  const bars = (boxes: ReadonlyMap<Id, Rect>): BarEnds => {
    let b = barsFor.get(boxes);
    if (!b) {
      b = barEnds(visible, boxes, nodeById, outlineOf, doc.direction);
      barsFor.set(boxes, b);
    }
    return b;
  };
  const visible = p.edges.filter(e => !e.hidden);
  const read = readElkGraph(result.graph, built, p, outlineOf, {
    frames: nodes => freshFrames(doc, p, nodes, notes),
    fallback: (edge, boxes, nodes) =>
      plainEdge(
        edge,
        boxes,
        nodeById,
        shapes,
        vertical,
        p.labels.get(edge.id),
        nodes,
        outlineOf,
        bars(boxes)
      ),
    end: (edge, end, box, outline, boxes) =>
      endSpec(
        edge,
        end,
        shapes,
        nodeById,
        box,
        () => outline,
        bars(boxes),
        doc.direction
      ),
    drawn: (edge, end) => {
      const stroke = edge.style?.strokeWidth ?? DEFAULT_STROKE;
      const bus = buses.get(edge.id)?.[end];
      return {
        width: headWidth(headsOf(edge)[end], stroke) ?? 0,
        ...(bus !== undefined && { bus }),
      };
    },
  });
  const mode = o.routes ?? 'auto';
  let byRouter: Geometry | undefined;
  let routes: 'elk' | 'router' = 'router';
  if (
    mode === 'router' ||
    (mode === 'auto' && p.edges.length <= AUTO_ROUTE_LIMIT)
  ) {
    const routing = await withinLoadLimit(
      import('../routing'),
      'the edge router'
    );
    if (o.signal?.aborted) return aborted(notes);
    const route = (borderCost: number) =>
      finish({
        nodes: read.nodes,
        groups: read.groups,
        edges: routing.routeDoc(
          fresh,
          { nodes: read.nodes, groups: read.ends },
          sizes,
          { shapes, clearFrames: true, router: { borderCost } }
        ),
      });
    byRouter = route(0);
    // With frames, the router is also asked to keep off their borders, and
    // the better of its two ways is its candidate. Neither wins everywhere:
    // keeping off a border can send a route round the other side of what
    // it would have passed, across another edge.
    if (read.groups.length > 0) {
      const off = route(BORDER_COST);
      if (
        routing.compareScores(
          routing.scoreRoutes(fresh, off),
          routing.scoreRoutes(fresh, byRouter)
        ) < 0
      )
        byRouter = off;
    }
    // ELK's routes are a candidate only when every end on a group could
    // be moved onto its fitted frame, when no end is fixed and when no
    // ends ride a bus: ELK keeps a fixed end to its side, and its route
    // moved onto the point is never better than the router's to it, and
    // ELK draws a bus's ends side by side.
    if (
      mode === 'auto' &&
      !read.broken &&
      buses.size === 0 &&
      !hasFixedEnd(read.nodes, p, shapes, outlineOf, doc)
    ) {
      // ELK's routes were drawn for its own frames: they are kept off the
      // borders of the fitted ones, as the router's are.
      routing.keepOffFrames(doc, read, read.ends, shapes);
      placeLabelsOn(doc, read, p);
      routes = routing.chooseRoutes(fresh, finish(read), byRouter);
    }
  } else {
    placeLabelsOn(doc, read, p);
    // A dashed line merged only at its `to` end counts its dashes from
    // there, as the router's paths say (`EdgePath.dashFrom`).
    const byId = new Map(p.edges.map(e => [e.id, e]));
    for (const path of read.edges) {
      const b = buses.get(path.id);
      if (
        byId.get(path.id)?.dash === true &&
        b?.to !== undefined &&
        b.from === undefined
      )
        path.dashFrom = 'to';
    }
    routes = 'elk';
  }
  const geometry = routes === 'router' ? (byRouter as Geometry) : finish(read);
  return { ok: true, method: 'layered', geometry, notes, routes };
}

/** Whether an edge drawn has an end fixed at a point of its node. The
 *  outlines are the layout's own, flattened once. */
function hasFixedEnd(
  nodes: readonly NodeBox[],
  p: Prepared,
  shapes: ShapeRegistry,
  outlineOf: OutlineOf,
  doc: DiagramDoc
): boolean {
  const boxes = new Map(nodes.map(n => [n.id, n]));
  const byId = new Map(p.nodes.map(n => [n.id, n]));
  const bars = barEnds(
    p.edges.filter(e => !e.hidden),
    boxes,
    byId,
    outlineOf,
    doc.direction
  );
  return p.edges.some(
    e =>
      !e.hidden &&
      ENDS.some(end => {
        const { id } = endOf(e, end);
        const box = boxes.get(id);
        const outline = () => box && outlineOf(id, box);
        return (
          endSpec(e, end, shapes, byId, box, outline, bars, doc.direction)
            .kind === 'fixed'
        );
      })
  );
}

/** Places the middle labels of ELK's routes, which ELK placed beside its
 *  lines, on their own lines instead. */
function placeLabelsOn(
  doc: DiagramDoc,
  g: Omit<Geometry, 'bounds'>,
  p: Prepared
): void {
  const middle = new Map<Id, Size>();
  for (const [id, l] of p.labels) if (l.label) middle.set(id, l.label);
  // A turned node keeps labels off the box it is drawn in.
  placeLabels(
    { ...g, nodes: g.nodes.map(withBounds) },
    {
      edges: p.edges.filter(e => !e.hidden),
      nodes: p.nodes,
      labels: middle,
      titles: p.titles,
      routingOf: e => routingOf(doc, e),
    }
  );
}
