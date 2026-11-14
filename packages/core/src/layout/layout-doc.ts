import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Sizes,
} from '../geometry/types';
import { backdropIds } from '../model/backdrop';
import { layoutOf } from '../model/layout-of';
import type { DiagramDoc, Id } from '../model/types';
import { type LayoutEngine, layoutRegistry } from '../parts/layouts';
import type { ShapeRegistry } from '../shapes/registry';
import { shapeRegistry } from '../shapes/registry';
import type { Arranged } from './arranged';
import { layOutAround } from './backdrops';
import type { LayoutSignal, LayoutWorkerFactory } from './elk-runner';
import type { ElkInstance } from './elk-types';
import { finish } from './finish';
import { isSequence, prepare } from './graph';
import { aborted, failed, type LayoutNote, layoutNote } from './notes';
import { allPlaced, placeAsGiven } from './positioned';

/** Options for `layoutDoc`. All optional. */
export interface LayoutDocOptions {
  /** Where node shapes are looked up. Absent: the built-ins. */
  shapes?: ShapeRegistry;
  /** The host's own layouts, which a document asks for with
   *  `layout: 'custom:<name>'`; see `DrawingOptions.layouts`. Absent:
   *  none, so a document asking for one is laid out layered, with a note.
   *  A list that cannot be used fails the layout with a note naming each
   *  problem. */
  layouts?: readonly LayoutEngine[] | undefined;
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
   *  ELK's boxes; or `auto`, both, keeping whichever reads better, and
   *  ELK's alone above 300 edges.
   *  Absent: `auto`. Documents whose nodes all have positions are always
   *  routed by the router. */
  routes?: EdgeRoutes;
  /** What to do with a graph document where only some visible nodes have
   *  positions (or a place in `previous`). `keep`: those nodes stay where
   *  they are and the others are placed beside their neighbours (method
   *  `arranged`). `fresh`: every position is ignored and the document is
   *  laid out afresh. Absent: `keep`. A document whose visible nodes all
   *  have positions is always drawn as given; sequence documents, radial
   *  documents and custom layouts do not read this, and tree documents
   *  only when some of their nodes have positions. */
  positions?: 'keep' | 'fresh';
  /** The geometry of an earlier version of this diagram, for a diagram
   *  that grows (one edited, or arriving line by line in a model's reply).
   *  Nodes it holds keep their place, moving only to make room when they
   *  have grown, and nodes new since are placed beside their neighbours,
   *  so nothing that was drawn jumps. Read for graph documents laid out
   *  layered (not with `positions: 'fresh'`), for sequence documents,
   *  whose lifelines keep their columns, for radial documents, whose
   *  branches keep their sides and places, and for tree documents, whose
   *  drawn nodes keep their places unless a new node before them in their
   *  row pushes them on. */
  previous?: Geometry;
  /** Tree layouts only: a parent with more leaf children than this sets
   *  them in a column under it, each joined to a trunk, instead of in its
   *  children's row, which keeps wide org charts and work breakdowns
   *  narrow. Absent: leaves stay in the row. */
  stackLeaves?: number;
}

/** Who routes the edges of a freshly laid-out document. */
export type EdgeRoutes = 'auto' | 'elk' | 'router';

/** How the geometry was made: from the document's own positions, from
 *  the positions some nodes had with the rest placed by the layout keeper
 *  (`arranged`), by ELK's layered layout, by the sequence layout (lifelines across, messages down,
 *  no engine), by the radial layout (a mind map round its root, no engine),
 *  by the tree layout (a tidy tree in rows, no engine), or by a host's
 *  custom layout. */
export type LayoutMethod =
  | 'positions'
  | 'arranged'
  | 'layered'
  | 'sequence'
  | 'radial'
  | 'tree'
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
export type LayoutDocResult = LaidOut | NotLaidOut;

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
 * - `custom:<name>` layouts run the host's layout of that name from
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
 *   kept; a tree drawn in `previous` grows from there.
 * - Backdrops are left where they are, in every layout: the rest is laid
 *   out as if they were not there, and frames that hold one fit round it.
 * - Tree documents (`layout: 'tree'`, or an org chart without another layout
 *   whose every node has at most one parent) are laid out as a tidy tree in
 *   rows by depth with no engine: subtrees packed against each other's
 *   contours, each parent centred over its children, and the lines to the
 *   children of one parent sharing a trunk. Edges that are not the tree's
 *   are routed round it by the edge router. A tree drawn in `previous`
 *   grows from there; a document where only some nodes have positions is
 *   arranged round them as a graph document is.
 *
 * The same document and sizes always give the same geometry, byte for byte,
 * in every engine. Never throws and never changes its input.
 */
export async function layoutDoc(
  doc: DiagramDoc,
  sizes: Sizes,
  options: LayoutDocOptions = {}
): Promise<LayoutDocResult> {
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
): Promise<LayoutDocResult> {
  const shapes = o.shapes ?? shapeRegistry();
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

  // Backdrops stay where they are: the rest is laid out without them.
  const backdrops = backdropIds(doc);
  if (backdrops.size > 0)
    return layOutAround(
      doc,
      sizes,
      shapes,
      backdrops,
      notes,
      inner => run(inner, sizes, o, notes),
      (d, nodes, groups) => routed(d, nodes, groups, sizes, shapes)
    );

  const asked = layoutOf(doc);
  if (
    o.positions !== 'fresh' &&
    ((asked === 'layered' && o.previous) ||
      ((asked === 'layered' || asked === 'tree') &&
        doc.nodes.some(n => n.x !== undefined)))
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
  } else if (asked === 'radial' || asked === 'tree') {
    // The radial and tree layouts are entries of their own
    // (`@drawsmith/core/layout/radial`, `@drawsmith/core/layout/tree`),
    // loaded on first use.
    let part: typeof import('./radial') | typeof import('./tree');
    try {
      part = await (asked === 'tree' ? import('./tree') : import('./radial'));
    } catch (error) {
      return failed(notes, notLoaded(asked, error));
    }
    if (o.signal?.aborted) return aborted(notes);
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(
      'layoutTree' in part
        ? await part.layoutTree(doc, p, sizes, shapes, notes, o)
        : part.layoutRadial(doc, p, shapes, notes, o.previous)
    );
    if (o.signal?.aborted) return aborted(notes);
    return { ok: true, method: asked, geometry, notes };
  }
  if (o.signal?.aborted) return aborted(notes);

  // The layered layout, ELK behind passes of our own, is its own entry
  // (`@drawsmith/core/layout/layered`), loaded on first use as ELK is.
  let layered: typeof import('./layered');
  try {
    layered = await import('./layered');
  } catch (error) {
    return failed(notes, notLoaded('layered', error));
  }
  return layered.layoutLayered(doc, sizes, shapes, o, notes);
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

/** Runs a custom layout. Undefined when it cannot be used, after noting
 *  why, so the document is laid out layered instead. */
async function runCustom(
  doc: DiagramDoc,
  sizes: Sizes,
  o: LayoutDocOptions,
  shapes: ShapeRegistry,
  name: string,
  notes: LayoutNote[]
): Promise<LayoutDocResult | undefined> {
  const engine = layoutRegistry(o.layouts).get(name);
  if (!engine) {
    notes.push(
      layoutNote(
        'custom-layout-missing',
        `No layout named ${JSON.stringify(name)} was given here; the diagram was laid out layered.`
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
