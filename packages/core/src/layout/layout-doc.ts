import type { Geometry, Sizes } from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import type { LayoutRegistry } from '../plugins/layouts';
import type { ShapeRegistry } from '../shapes/registry';
import { defaultShapeRegistry } from '../shapes/registry';
import { outlinesFor } from './clip-ends';
import { buildElkGraph, readElkGraph } from './elk-graph';
import {
  type LayoutSignal,
  type LayoutWorkerFactory,
  runElk,
} from './elk-runner';
import type { ElkInstance } from './elk-types';
import { finish } from './finish';
import { isSequence, prepare } from './graph';
import { type LayoutNote, layoutNote } from './notes';
import { placeLabelsOn } from './place-labels';
import { allPlaced, placeAsGiven } from './positioned';
import { layoutRadial } from './radial/layout-radial';
import { routeEdge } from './route-edge';
import { layoutSequence } from './sequence/layout-sequence';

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
}

/** How the geometry was made: from the document's own positions, by ELK's
 *  layered layout, by the sequence layout (lifelines across, messages down,
 *  no engine), by the radial layout (a mind map round its root, no engine),
 *  or by a host's custom layout. */
export type LayoutMethod =
  | 'positions'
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

/**
 * Lays out a document: where every visible node, frame, edge and label is
 * drawn, given the size of each.
 *
 * - When every visible node has a position, nothing is laid out: nodes sit
 *   where the document says, frames take their bounds or fit their members,
 *   and edges get a plain route. No layout engine is loaded.
 * - Otherwise everything is laid out with ELK's layered layout, behind a
 *   cycle-breaking pass of our own. Positions already in the document are
 *   not kept.
 * - `custom:<name>` layouts run the engine registered under that name in
 *   `options.layouts`, if there is one.
 * - Sequence diagrams (lifelines, or message edges, or `kind: 'sequence'`)
 *   are laid out as a grid of lifelines and message rows, with no engine;
 *   when every lifeline has a position and every message a `y`, those are
 *   kept. Anything else in them is placed below.
 * - Radial documents (`layout: 'radial'`, or a mind map without another
 *   layout) are laid out round their root with no engine: first-level
 *   branches on both sides, each subtree in a band of its own, curved
 *   edges from parent to child. Positions already in the document are not
 *   kept. See `radial/layout-radial.ts`.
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
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(layoutSequence(doc, p, sizes, shapes, notes));
    return { ok: true, method: 'sequence', geometry, notes };
  }

  if (allPlaced(doc)) {
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(placeAsGiven(doc, p, shapes, notes));
    return { ok: true, method: 'positions', geometry, notes };
  }

  const asked = doc.layout ?? (doc.kind === 'mindmap' ? 'radial' : 'layered');
  if (asked.startsWith('custom:')) {
    const custom = await runCustom(doc, sizes, o, shapes, asked, notes);
    if (custom) return custom;
  } else if (asked === 'radial') {
    const p = prepare(doc, sizes, shapes, notes);
    const geometry = finish(layoutRadial(doc, p, shapes, notes));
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
    (edge, boxes, nodes) =>
      routeEdge(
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
  placeLabelsOn(read, p);
  return { ok: true, method: 'layered', geometry: finish(read), notes };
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
  const placed = new Set<Id>();
  for (const n of laid.nodes)
    if (Number.isFinite(n.x) && Number.isFinite(n.y)) placed.add(n.id);
  const left = doc.nodes.filter(n => !n.hidden && !placed.has(n.id));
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
  const geometry = finish(placeAsGiven(laid, p, shapes, notes));
  return { ok: true, method: name as LayoutMethod, geometry, notes };
}
