import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Size,
  Sizes,
} from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import type { LayoutRegistry } from '../plugins/layouts';
import { outlinesFor } from '../routing/clip-ends';
import { placeLabels } from '../routing/labels';
import { plainEdge } from '../routing/plain-route';
import type { ShapeRegistry } from '../shapes/registry';
import { defaultShapeRegistry } from '../shapes/registry';
import type { Arranged } from './arranged';
import { buildElkGraph, readElkGraph } from './elk-graph';
import {
  type LayoutSignal,
  type LayoutWorkerFactory,
  runElk,
} from './elk-runner';
import type { ElkInstance } from './elk-types';
import { finish } from './finish';
import { freshFrames } from './fresh-frames';
import { isSequence, type Prepared, prepare } from './graph';
import { type LayoutNote, layoutNote } from './notes';
import { allPlaced, placeAsGiven } from './positioned';

/** Options for `layoutDoc`. All optional. */
export interface LayoutDocOptions {
  /** Where node shapes are looked up. Absent: `defaultShapeRegistry`. */
  shapes?: ShapeRegistry;
  /** Where `custom:<name>` layouts are looked up. Absent: none, so a
   *  document asking for one is laid out layered, with a note. */
  layouts?: LayoutRegistry;
  /** Cancels the call. A newer layout of the same diagram passes a fresh
   *  signal and aborts the older one's. */
  signal?: LayoutSignal;
  /** An ELK instance to lay out with, used as it is (for example elkjs's
   *  own `new ELK({ workerUrl })`). Absent: layout loads ELK itself. */
  elk?: ElkInstance;
  /** Starts a worker running `@drawsmith/core/layout/elk-worker`, for hosts
   *  whose bundler does not start the default one; `false` runs ELK in the
   *  calling thread. Absent: a worker in a browser page, the calling thread
   *  elsewhere. */
  worker?: LayoutWorkerFactory | false;
  /** Who routes the edges of a document laid out layered: `elk`, the
   *  layout engine's own routes; `router`, the orthogonal edge router over
   *  ELK's boxes; or `auto`, both, keeping whichever reads better (see
   *  `routing/score.ts`), and ELK's alone above `AUTO_ROUTE_LIMIT` edges.
   *  Absent: `auto`. Documents whose nodes all have positions are always
   *  routed by the router. */
  routes?: EdgeRoutes;
  /** What to do with a graph document where only some visible nodes have
   *  positions (or a place in `previous`). `keep`: those nodes stay where
   *  they are and the others are placed beside their neighbours (method
   *  `arranged`). `fresh`: every position is ignored and the document is
   *  laid out afresh. Absent: `keep`. A document whose visible nodes all
   *  have positions is always drawn as given; sequence documents, radial
   *  documents and custom layouts do not read this. */
  positions?: 'keep' | 'fresh';
  /** The geometry of an earlier version of this diagram, for a diagram
   *  that grows (one edited, or arriving line by line in a model's reply).
   *  Nodes it holds keep their place, moving only to make room when they
   *  have grown, and nodes new since are placed beside their neighbours,
   *  so nothing that was drawn jumps. Read for graph documents laid out
   *  layered (not with `positions: 'fresh'`), for sequence documents,
   *  whose lifelines keep their columns (see `sequence/columns.ts`), and
   *  for radial documents, whose branches keep their sides and places
   *  (see `radial/kept.ts`). */
  previous?: Geometry;
}

/** Who routes the edges of a freshly laid-out document. */
export type EdgeRoutes = 'auto' | 'elk' | 'router';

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

/** How the geometry was made: from the document's own positions, from
 *  the positions some nodes had with the rest placed by the layout keeper
 *  (`arranged`), by ELK's layered layout, by the sequence layout (lifelines across, messages down,
 *  no engine), by the radial layout (a mind map round its root, no engine),
 *  or by a host's custom layout. */
export type LayoutMethod =
  | 'positions'
  | 'arranged'
  | 'layered'
  | 'sequence'
  | 'radial'
  | `custom:${string}`;

/** A layout that gave geometry. */
export interface LaidOut {
  ok: true;
  method: LayoutMethod;
  geometry: Geometry;
  /** What layout noticed or decided. Empty when there is nothing to say. */
  notes: LayoutNote[];
  /** Layered layouts only: whose routes the edges have, ELK's or the
   *  edge router's. */
  routes?: 'elk' | 'router';
  /** For method `arranged`: the nodes that were given a place and the
   *  nodes that moved, so a host can save their new positions. */
  arranged?: Arranged;
}

/** A layout that gave no geometry. */
export interface NotLaidOut {
  ok: false;
  /** `unsupported`: the document is a kind layout cannot draw. No kind
   *  is declined today; the reason is kept for kinds still to come.
   *  `aborted`: the call was cancelled. `failed`: the layout engine
   *  failed; the notes say why. */
  reason: 'unsupported' | 'aborted' | 'failed';
  notes: LayoutNote[];
}

/** What `layoutDoc` gives. */
export type LayoutOutcome = LaidOut | NotLaidOut;

function aborted(notes: LayoutNote[]): NotLaidOut {
  notes.push(layoutNote('aborted', 'The layout was cancelled.'));
  return { ok: false, reason: 'aborted', notes };
}

function failed(notes: LayoutNote[], message: string): NotLaidOut {
  notes.push(layoutNote('engine-failed', message));
  return { ok: false, reason: 'failed', notes };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Why a layout loaded on demand could not be used: its file did not load,
 *  as can happen in a page whose network dropped. */
function notLoaded(name: string, error: unknown): string {
  return `The ${name} layout could not be loaded: ${messageOf(error)}`;
}

/**
 * Lays out a document: where every visible node, frame, edge and label is
 * drawn, given the size of each.
 *
 * - When every visible node has a position, nothing is laid out: nodes sit
 *   where the document says, frames take their bounds or fit their members,
 *   and orthogonal edges are routed around the nodes by the edge router,
 *   loaded on first use. No layout engine is loaded.
 * - When only some visible nodes have positions (or some were placed in
 *   `previous`), those keep their place and the others are placed beside
 *   their neighbours by the layout keeper, overlaps are removed, frames
 *   are fitted and edges are routed by the edge router. No layout engine
 *   is loaded. `positions: 'fresh'` lays such a document out afresh.
 * - Otherwise everything is laid out with ELK's layered layout, behind a
 *   cycle-breaking pass of our own. Edges take ELK's routes, or the edge
 *   router's over ELK's boxes with `routes: 'router'`.
 * - `custom:<name>` layouts run the engine registered under that name in
 *   `options.layouts`, if there is one.
 * - Sequence diagrams (lifelines, or message edges, or `kind: 'sequence'`)
 *   are laid out as a grid of lifelines and message rows, with no engine;
 *   when every lifeline has a position and every message a `y`, those are
 *   kept, and otherwise the lifelines in `previous` keep their columns.
 *   Anything else in them is placed below.
 * - Radial documents (`layout: 'radial'`, or a mind map without another
 *   layout) are laid out round their root with no engine: first-level
 *   branches on both sides, each subtree in a band of its own, curved
 *   edges from parent to child. Positions already in the document are not
 *   kept; a tree drawn in `previous` grows from there. See
 *   `radial/layout-radial.ts`.
 *
 * The same document and sizes always give the same geometry, byte for byte,
 * in every engine. Never throws and never changes its input.
 */
export async function layoutDoc(
  doc: DiagramDoc,
  sizes: Sizes,
  options: LayoutDocOptions = {}
): Promise<LayoutOutcome> {
  const notes: LayoutNote[] = [];
  try {
    return await run(doc, sizes, options, notes);
  } catch (error) {
    return failed(notes, `Layout failed: ${messageOf(error)}`);
  }
}

async function run(
  doc: DiagramDoc,
  sizes: Sizes,
  o: LayoutDocOptions,
  notes: LayoutNote[]
): Promise<LayoutOutcome> {
  const shapes = o.shapes ?? defaultShapeRegistry;
  if (o.signal?.aborted) return aborted(notes);
  if (isSequence(doc)) {
    // The sequence layout is its own entry
    // (`@drawsmith/core/layout/sequence`), loaded on first use.
    let sequence: typeof import('./sequence');
    try {
      sequence = await import('./sequence');
    } catch (error) {
      return failed(notes, notLoaded('sequence', error));
    }
    if (o.signal?.aborted) return aborted(notes);
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(
      sequence.layoutSequence(doc, p, sizes, shapes, notes, o.previous)
    );
    return { ok: true, method: 'sequence', geometry, notes };
  }

  if (allPlaced(doc)) {
    const p = prepare(doc, sizes, shapes, notes);
    const placed = placeAsGiven(p, notes);
    const edges = await routed(doc, placed.nodes, placed.ends, sizes, shapes);
    if (o.signal?.aborted) return aborted(notes);
    const geometry = finish({
      nodes: placed.nodes,
      groups: placed.groups,
      edges,
    });
    return { ok: true, method: 'positions', geometry, notes };
  }

  const asked = doc.layout ?? (doc.kind === 'mindmap' ? 'radial' : 'layered');
  if (
    o.positions !== 'fresh' &&
    asked === 'layered' &&
    (o.previous || doc.nodes.some(n => n.x !== undefined))
  ) {
    // Some nodes may have a place: the layout keeper, its own entry
    // (`@drawsmith/core/layout/arranged`) loaded on first use, places the
    // rest, or gives nothing when no visible node has one after all.
    const { layoutKept } = await import('./arranged');
    const out = await layoutKept(doc, sizes, shapes, o, notes, routed);
    if (out) return out;
  }
  if (asked.startsWith('custom:')) {
    const custom = await runCustom(doc, sizes, o, shapes, asked, notes);
    if (custom) return custom;
  } else if (asked === 'radial') {
    // The radial layout is its own entry (`@drawsmith/core/layout/radial`),
    // loaded on first use.
    let radial: typeof import('./radial');
    try {
      radial = await import('./radial');
    } catch (error) {
      return failed(notes, notLoaded('radial', error));
    }
    if (o.signal?.aborted) return aborted(notes);
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(
      radial.layoutRadial(doc, p, shapes, notes, o.previous)
    );
    return { ok: true, method: 'radial', geometry, notes };
  }
  if (o.signal?.aborted) return aborted(notes);

  const p = prepare(doc, sizes, shapes, notes);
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
  const nodeById = new Map(p.nodes.map(n => [n.id, n]));
  const outlineOf = outlinesFor(nodeById, shapes);
  const read = readElkGraph(
    result.graph,
    built,
    p,
    outlineOf,
    nodes => freshFrames(doc, p, nodes, notes),
    (edge, boxes, nodes) =>
      plainEdge(
        edge,
        boxes,
        nodeById,
        shapes,
        vertical,
        p.labels.get(edge.id),
        nodes,
        outlineOf
      )
  );
  const mode = o.routes ?? 'auto';
  let byRouter: Geometry | undefined;
  let routes: 'elk' | 'router' = 'router';
  if (
    mode === 'router' ||
    (mode === 'auto' && p.edges.length <= AUTO_ROUTE_LIMIT)
  ) {
    // ELK's boxes, routed afresh; the document's waypoints belong to its
    // old positions, which layered layout does not keep.
    const fresh = {
      ...doc,
      edges: doc.edges.map(({ waypoints: _w, ...e }) => e),
    };
    const routing = await import('../routing');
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
    // be moved onto its fitted frame.
    if (mode === 'auto' && !read.broken) {
      // ELK's routes were drawn for its own frames: they are kept off the
      // borders of the fitted ones, as the router's are.
      routing.keepOffFrames(doc, read, read.ends, shapes);
      placeLabelsOn(read, p);
      routes = routing.chooseRoutes(fresh, finish(read), byRouter);
    }
  } else {
    placeLabelsOn(read, p);
    routes = 'elk';
  }
  const geometry = routes === 'router' ? (byRouter as Geometry) : finish(read);
  return { ok: true, method: 'layered', geometry, notes, routes };
}

/** Routes every drawn edge over placed boxes with the edge router, which is
 *  loaded on first use, so a page that never needs it never loads it. */
async function routed(
  doc: DiagramDoc,
  nodes: NodeBox[],
  groups: GroupBox[],
  sizes: Sizes,
  shapes: ShapeRegistry
): Promise<EdgePath[]> {
  const { routeDoc } = await import('../routing');
  return routeDoc(doc, { nodes, groups }, sizes, { shapes });
}

/** Places the middle labels of ELK's routes, which ELK placed beside its
 *  lines, on their own lines instead. */
function placeLabelsOn(g: Omit<Geometry, 'bounds'>, p: Prepared): void {
  const middle = new Map<Id, Size>();
  for (const [id, l] of p.labels) if (l.label) middle.set(id, l.label);
  placeLabels(g, {
    edges: p.edges.filter(e => !e.hidden),
    nodes: p.nodes,
    labels: middle,
    titles: p.titles,
  });
}

/** Runs a custom layout. Undefined when it cannot be used, after noting
 *  why, so the document is laid out layered instead. */
async function runCustom(
  doc: DiagramDoc,
  sizes: Sizes,
  o: LayoutDocOptions,
  shapes: ShapeRegistry,
  name: string,
  notes: LayoutNote[]
): Promise<LayoutOutcome | undefined> {
  const engine = o.layouts?.get(name);
  if (!engine) {
    notes.push(
      layoutNote(
        'custom-layout-missing',
        `No layout named ${JSON.stringify(name)} is registered here; the diagram was laid out layered.`
      )
    );
    return undefined;
  }
  let laid: DiagramDoc | undefined;
  try {
    // A copy, so an engine that changes what it is given changes nothing.
    const copy = JSON.parse(JSON.stringify(doc)) as DiagramDoc;
    const result = await engine.run(copy, {
      shapes,
      sizes,
      ...(o.signal ? { signal: o.signal } : {}),
    });
    laid = result?.doc;
  } catch (error) {
    if (o.signal?.aborted) return aborted(notes);
    notes.push(
      layoutNote(
        'custom-layout-failed',
        `Layout ${JSON.stringify(name)} failed (${messageOf(error)}); the diagram was laid out layered.`
      )
    );
    return undefined;
  }
  if (o.signal?.aborted) return aborted(notes);
  if (!laid || typeof laid !== 'object' || !Array.isArray(laid.nodes)) {
    notes.push(
      layoutNote(
        'custom-layout-failed',
        `Layout ${JSON.stringify(name)} did not return a document; the diagram was laid out layered.`
      )
    );
    return undefined;
  }
  const given = new Set<Id>();
  for (const n of laid.nodes)
    if (Number.isFinite(n.x) && Number.isFinite(n.y)) given.add(n.id);
  const left = doc.nodes.filter(n => !n.hidden && !given.has(n.id));
  if (left.length > 0 || !Array.isArray(laid.edges)) {
    notes.push(
      layoutNote(
        'custom-layout-incomplete',
        `Layout ${JSON.stringify(name)} left ${left.length} visible node${left.length === 1 ? '' : 's'} without a position; the diagram was laid out layered.`
      )
    );
    return undefined;
  }
  const p = prepare(laid, sizes, shapes, notes);
  const placed = placeAsGiven(p, notes);
  const edges = await routed(laid, placed.nodes, placed.ends, sizes, shapes);
  if (o.signal?.aborted) return aborted(notes);
  const geometry = finish({
    nodes: placed.nodes,
    groups: placed.groups,
    edges,
  });
  return { ok: true, method: name as LayoutMethod, geometry, notes };
}
