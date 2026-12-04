import { normalAngle } from '../geometry/angle';
import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Sizes,
} from '../geometry/types';
import { placesOwnNodes } from '../model/angle';
import { backdropIds } from '../model/backdrop';
import { laidOutAs, layoutOf } from '../model/layout-of';
import { regionsOf, seatsMembers } from '../model/region';
import { foldedInto } from '../model/tree-doc';
import type { DiagramDoc, Id } from '../model/types';
import {
  type DefaultLayout,
  type LayoutEngine,
  type LayoutResult,
  layoutRegistry,
} from '../parts/layouts';
import type { ShapeRegistry } from '../shapes/registry';
import { shapeRegistry } from '../shapes/registry';
import type { Arranged } from './arranged';
import { layOutAround } from './backdrops';
import type { LayoutSignal, LayoutWorkerFactory } from './elk-runner';
import type { ElkInstance } from './elk-types';
import { finish } from './finish';
import { isSequence, prepare } from './graph';
import { LoadLimitError, RELOAD_ADVICE, withinLoadLimit } from './load-limit';
import {
  aborted,
  failed,
  LAYOUT_CODES,
  type LayoutCode,
  type LayoutNote,
  layoutNote,
} from './notes';
import { ownRoutes } from './own-routes';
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
  /** The layout of a document that names none; see
   *  `DrawingOptions.defaultLayout`. Absent: the engine's choice by
   *  kind. */
  defaultLayout?: DefaultLayout | undefined;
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
   *  routed by the router, except with `none`: such a drawing then leaves
   *  out every line no region's rule draws itself (the canvas's lines and
   *  those that cross a region's edge), for an editor that routes them
   *  from what it already shows; a fresh layered layout draws ELK's. */
  routes?: EdgeRoutes;
  /** What to do with a graph document where only some visible nodes have
   *  positions (or a place in `previous`). `keep`: those nodes stay where
   *  they are and the others are placed beside their neighbours (method
   *  `arranged`). `fresh`: every position is ignored and the document is
   *  laid out afresh. Absent: `keep`. A document whose visible nodes all
   *  have positions is always drawn as given; sequence documents, radial
   *  documents and custom layouts do not read this (a custom layout is
   *  given the document with whatever positions it holds), and tree
   *  documents only when some of their nodes have positions. */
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
   *  row pushes them on. A custom layout is given it as
   *  `LayoutOptions.previous` and grows from it or not as it chooses. */
  previous?: Geometry;
  /** Tree layouts only: a parent with more leaf children than this sets
   *  them in a column under it, each joined to a trunk, instead of in its
   *  children's row, which keeps wide org charts and work breakdowns
   *  narrow. Absent: leaves stay in the row. */
  stackLeaves?: number;
}

/** Who routes the edges of a freshly laid-out document, or `none` for a
 *  drawing from positions that leaves its lines to the caller. */
export type EdgeRoutes = 'auto' | 'elk' | 'router' | 'none';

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
  return `The ${name} layout could not be loaded (${messageOf(error)}). ${RELOAD_ADVICE}`;
}

/**
 * Lays out a document: where every visible node, frame, edge and label is
 * drawn, given the size of each.
 *
 * - When every visible node has a position, nothing is laid out: nodes sit
 *   where the document says, frames take their bounds or fit their members,
 *   and orthogonal edges are routed around the nodes by the edge router,
 *   loaded on first use. No layout engine is loaded. A member of a stack
 *   (a group whose `layout` is the `stack` rule) counts as placed: the
 *   stack seats its members one after another, and its own bounds say only
 *   where it stands. In every other layout each outermost stack is seated
 *   on its own first and is then one box of its size to that layout, so a
 *   stack keeps its look inside a tree or a layered diagram.
 * - When only some visible nodes have positions (or some were placed in
 *   `previous`), those keep their place and the others are placed beside
 *   their neighbours by the layout keeper, overlaps are removed, frames
 *   are fitted and edges are routed by the edge router. No layout engine
 *   is loaded. `positions: 'fresh'` lays such a document out afresh.
 * - Otherwise everything is laid out with ELK's layered layout, behind a
 *   cycle-breaking pass of our own. Edges take ELK's routes, or the edge
 *   router's over ELK's boxes with `routes: 'router'`.
 * - `custom:<name>` layouts run the host's layout of that name from
 *   `options.layouts`, if there is one: its positions are drawn as a
 *   positioned document's are, the routes it gives for its own lines are
 *   used as they are, and every other line is routed by the edge router.
 * - A document that names no layout gets `options.defaultLayout`, when
 *   the host gives one for its kind, before the engine's own choice.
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
 * - A group whose `layout` seats its members (`radial`, `sequence`, or a
 *   host's) is a region: its members are laid out by that rule in a frame
 *   of their own, innermost region first, and the rule round it places
 *   the region as one box of its full size. The group's stored `x` and `y`
 *   are where that frame starts (a mind map's root is centred there);
 *   without them the region goes where the rule round it puts its box.
 *   Each region's box is in `Geometry.regions`. `previous` is read for
 *   the nodes no such region holds.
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
    const read = laidOutAs(doc, options);
    let out: LayoutDocResult;
    const plan = regionsOf(read);
    // A stack is seated on its own, as one box to the rule round it,
    // wherever that rule places what it holds.
    const stacks =
      plan.regions.some(r => r.rule === 'stack') && !allPlaced(read);
    if (stacks || plan.regions.some(r => seatsMembers(r.rule))) {
      // Regions whose rule seats their members are laid out one by one, by
      // an entry of its own (`@drawsmith/core/internal/layout/regions`)
      // loaded on first use.
      let part: typeof import('./regions');
      try {
        part = await withinLoadLimit(import('./regions'), 'it');
      } catch (error) {
        return failed(notes, notLoaded('region', error));
      }
      out = await part.layoutRegions(
        read,
        sizes,
        options,
        notes,
        run,
        (d, n, g, s) => routed(d, n, g, s, options.shapes ?? shapeRegistry()),
        stacks
      );
    } else out = await run(read, sizes, options, notes);
    return out;
  } catch (error) {
    return failed(
      notes,
      error instanceof LoadLimitError
        ? `Layout failed: ${messageOf(error)}. ${RELOAD_ADVICE}`
        : `Layout failed: ${messageOf(error)}`
    );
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
    // (`@drawsmith/core/internal/layout/sequence`), loaded on first use.
    let sequence: typeof import('./sequence');
    try {
      sequence = await withinLoadLimit(import('./sequence'), 'it');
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
    const p = prepare(doc, sizes, shapes, notes, o);
    const placed = placeAsGiven(p, notes, doc);
    const edges =
      o.routes === 'none'
        ? []
        : await routed(doc, placed.nodes, placed.ends, sizes, shapes);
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
      (d, nodes, groups) => routed(d, nodes, groups, sizes, shapes),
      o
    );

  const asked = layoutOf(doc);
  if (
    o.positions !== 'fresh' &&
    ((asked === 'layered' && o.previous) ||
      ((asked === 'layered' || asked === 'tree') &&
        doc.nodes.some(n => n.x !== undefined)))
  ) {
    // Some nodes may have a place: the layout keeper, its own entry
    // (`@drawsmith/core/internal/layout/arranged`) loaded on first use, places the
    // rest, or gives nothing when no visible node has one after all.
    const { layoutKept } = await withinLoadLimit(
      import('./arranged'),
      'the layout keeper'
    );
    const out = await layoutKept(doc, sizes, shapes, o, notes, routed);
    if (out) return out;
  }
  if (asked.startsWith('custom:')) {
    const engine = layoutRegistry(o.layouts).get(asked);
    if (engine) {
      hostAngleNote(doc, o, notes);
      const custom = await runEngine(doc, sizes, o, shapes, engine, notes);
      if (custom) return custom;
    } else
      notes.push(
        layoutNote(
          'custom-layout-missing',
          `No layout named ${JSON.stringify(asked)} was given here; the diagram was laid out layered.`
        )
      );
  } else if (asked === 'radial') {
    // The radial layout is an entry of its own
    // (`@drawsmith/core/internal/layout/radial`), loaded on first use. It
    // is a layout engine as a host's is, and is run as one.
    let part: typeof import('./radial');
    try {
      part = await withinLoadLimit(import('./radial'), 'it');
    } catch (error) {
      return failed(notes, notLoaded(asked, error));
    }
    if (o.signal?.aborted) return aborted(notes);
    const radial = await runEngine(
      doc,
      sizes,
      o,
      shapes,
      part.radialLayout,
      notes
    );
    // A built-in has nothing to fall back on.
    return radial ?? failed(notes, 'The radial layout gave no positions.');
  } else if (asked === 'tree') {
    // The tree layout is an entry of its own
    // (`@drawsmith/core/internal/layout/tree`), loaded on first use.
    let part: typeof import('./tree');
    try {
      part = await withinLoadLimit(import('./tree'), 'it');
    } catch (error) {
      return failed(notes, notLoaded(asked, error));
    }
    if (o.signal?.aborted) return aborted(notes);
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(
      await part.layoutTree(doc, p, sizes, shapes, notes, o)
    );
    if (o.signal?.aborted) return aborted(notes);
    return { ok: true, method: asked, geometry, notes };
  }
  if (o.signal?.aborted) return aborted(notes);

  // The layered layout, ELK behind passes of our own, is its own entry
  // (`@drawsmith/core/internal/layout/layered`), loaded on first use as ELK is.
  let layered: typeof import('./layered');
  try {
    layered = await withinLoadLimit(import('./layered'), 'it');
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
  const { routeDoc } = await withinLoadLimit(
    import('../routing'),
    'the edge router'
  );
  return routeDoc(doc, { nodes, groups }, sizes, { shapes });
}

/** Whether a layout engine is one of the engine's own, which fails the
 *  layout when it fails; a host's is replaced by the layered layout. */
function isBuiltIn(name: string): boolean {
  return !name.startsWith('custom:');
}

/**
 * Runs a layout engine, a host's or a built-in on the same terms: it is
 * given a copy of the document, the sizes and the drawing before, and its
 * result is drawn as a positioned document is, with its own routes used as
 * they are and every other line routed by the edge router. Undefined when
 * its result cannot be used, after noting why, so the caller lays the
 * document out layered instead.
 */
/** The `angle-not-drawn` note for a document laid out by a host's layout
 *  that sets every place itself, which only layout knows of: one for the
 *  document, naming its turned visible nodes. Sizing gives the note for
 *  sequence diagrams, radial layouts and bars. */
function hostAngleNote(
  doc: DiagramDoc,
  o: LayoutDocOptions,
  notes: LayoutNote[]
): void {
  if (placesOwnNodes(doc) || !placesOwnNodes(doc, o)) return;
  const ids = doc.nodes
    .filter(n => !n.hidden && normalAngle(n.angle ?? 0) !== 0)
    .map(n => n.id);
  if (ids.length === 0) return;
  const more = ids.length - 3;
  notes.push(
    layoutNote(
      'angle-not-drawn',
      `This diagram's layout places its own nodes, so they are drawn unturned (${ids.slice(0, 3).join(', ')}${more > 0 ? ` and ${more} more` : ''}).`,
      ids[0]
    )
  );
}

async function runEngine(
  doc: DiagramDoc,
  sizes: Sizes,
  o: LayoutDocOptions,
  shapes: ShapeRegistry,
  engine: LayoutEngine,
  notes: LayoutNote[]
): Promise<LayoutDocResult | undefined> {
  const name = engine.name;
  let result: LayoutResult | undefined;
  try {
    // A copy, so an engine that changes what it is given changes nothing.
    const copy = JSON.parse(JSON.stringify(doc)) as DiagramDoc;
    result = await engine.run(copy, {
      shapes,
      sizes,
      ...(o.previous ? { previous: o.previous } : {}),
      ...(o.signal ? { signal: o.signal } : {}),
    });
  } catch (error) {
    if (o.signal?.aborted) return aborted(notes);
    if (isBuiltIn(name)) throw error;
    notes.push(
      layoutNote(
        'custom-layout-failed',
        `Layout ${JSON.stringify(name)} failed (${messageOf(error)}); the diagram was laid out layered.`
      )
    );
    return undefined;
  }
  if (o.signal?.aborted) return aborted(notes);
  const laid = result?.doc;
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
  // What a folded branch hides is not laid out, so it needs no position.
  const folded = foldedInto(doc);
  const left = doc.nodes.filter(
    n => !n.hidden && !folded.has(n.id) && !given.has(n.id)
  );
  if (left.length > 0 || !Array.isArray(laid.edges)) {
    notes.push(
      layoutNote(
        'custom-layout-incomplete',
        `Layout ${JSON.stringify(name)} left ${left.length} visible node${left.length === 1 ? '' : 's'} without a position; the diagram was laid out layered.`
      )
    );
    return undefined;
  }
  const p = prepare(laid, sizes, shapes, notes, o);
  for (const note of Array.isArray(result?.notes) ? result.notes : []) {
    if (!note || typeof note.message !== 'string') continue;
    const code = (LAYOUT_CODES as readonly string[]).includes(note.code ?? '')
      ? (note.code as LayoutCode)
      : 'custom-layout-note';
    notes.push(
      layoutNote(
        code,
        note.message,
        typeof note.id === 'string' ? note.id : undefined
      )
    );
  }
  const placed = placeAsGiven(p, notes);
  const own = ownRoutes(result?.edges, p, name, notes);
  let edges: EdgePath[];
  if (own.size === 0)
    edges = await routed(laid, placed.nodes, placed.ends, sizes, shapes);
  else {
    // The lines the engine did not draw, and that have somewhere to end,
    // are routed over the boxes without the lines it drew.
    const boxed = new Set<Id>();
    for (const b of placed.nodes) boxed.add(b.id);
    for (const b of placed.ends) boxed.add(b.id);
    const rest = new Set<Id>();
    for (const e of p.edges)
      if (!e.hidden && !own.has(e.id) && boxed.has(e.from) && boxed.has(e.to))
        rest.add(e.id);
    const router = new Map<Id, EdgePath>();
    if (rest.size > 0) {
      const paths = await routed(
        { ...laid, edges: laid.edges.filter(e => rest.has(e.id)) },
        placed.nodes,
        placed.ends,
        sizes,
        shapes
      );
      for (const path of paths) router.set(path.id, path);
    }
    // In the document's order, whoever drew each.
    edges = [];
    for (const e of doc.edges) {
      const path = own.get(e.id) ?? router.get(e.id);
      if (path) edges.push(path);
    }
  }
  if (o.signal?.aborted) return aborted(notes);
  const geometry = finish({
    nodes: placed.nodes,
    groups: placed.groups,
    edges,
  });
  return { ok: true, method: name as LayoutMethod, geometry, notes };
}
