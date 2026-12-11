import type { EdgePath, Geometry, Sizes } from '../geometry/types';
import type { Kind } from '../kinds/kind';
import type { DiagramDoc, DiagramKind, Id, LayoutName } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import {
  functionsProblem,
  listProblems,
  type Registry,
  registryFor,
} from './registry';

/**
 * What a layout engine is given besides the document. The document itself
 * says the rest: its `direction`, its groups, and any positions its nodes
 * already hold.
 */
export interface LayoutOptions {
  /** Where node shapes are looked up: default sizes and named ports. */
  readonly shapes: ShapeRegistry;
  /** How big every visible node, group title and edge label is. Place nodes
   *  at these sizes. */
  readonly sizes: Sizes;
  /** Where everything was drawn in an earlier version of this diagram, when
   *  the caller has one: a diagram being edited, or one arriving line by
   *  line. An engine that grows from it keeps the nodes it holds where they
   *  are and places the new ones round them, so nothing that was drawn
   *  jumps. An engine may ignore it and lay everything out afresh. */
  readonly previous?: Geometry;
  /** How the page the diagram is shown on reads: `rtl` where an editor's
   *  language reads right to left, as Arabic does. Absent: left to right,
   *  as on a server, which knows no page. A layout may run what it places
   *  in reading order (stages, steps, a time line) from the right where
   *  it is `rtl`; the document's own `direction` is still the
   *  document's. */
  readonly reading?: 'ltr' | 'rtl';
  /** Fires when the caller no longer wants the result. An engine may stop
   *  early; its result is dropped either way. */
  readonly signal?: {
    readonly aborted: boolean;
    addEventListener(type: 'abort', listener: () => void): void;
    removeEventListener(type: 'abort', listener: () => void): void;
  };
}

/** Something a layout engine says about its result, for whoever reads the
 *  layout's notes. */
export interface LayoutEngineNote {
  /** A sentence for people and models. */
  readonly message: string;
  /** The element it is about, when it is about one. */
  readonly id?: Id;
  /** One of the layout codes (`LayoutCode` in `@drawsmith/core/layout`),
   *  which the built-in layouts give their notes. A host leaves it out:
   *  absent, or not one of them, the note is a `custom-layout-note`. */
  readonly code?: string;
}

/**
 * What a layout engine returns.
 *
 * `doc` is the document with a position (`x` and `y`) on every node that
 * is laid out; it may also set group bounds (`x`, `y`, `w`, `h`) and edge
 * waypoints. `layoutDoc` from `@drawsmith/core/layout` turns it into
 * geometry the way it does any positioned document: frames without bounds
 * are fitted around their members. A result that leaves a laid-out node
 * without a position is not used.
 *
 * `edges` are routes of the engine's own, for the lines it draws itself:
 * curves, shared stems, the paths another library worked out. Each is used
 * as it is given, and nothing is routed round it, but for its ends: an end
 * on or inside its node's box is moved back along its last stretch to
 * where that stretch meets the shape's outline (an end the stretch never
 * brings to the outline, as on a stem below it, stays), unless the line fixes it with a side and a place or a
 * named port. A line it
 * leaves out is routed by the edge router through its waypoints, so an
 * engine that gives none has every line routed, and one that gives some
 * keeps those and leaves the rest to the router. A label box a route
 * leaves out is set on the route: the middle label half way along it, an
 * end label beside its end.
 *
 * It is an object so that fields can be added without breaking engines.
 */
export interface LayoutResult {
  readonly doc: DiagramDoc;
  /** The engine's own routes, by edge id. Absent: every line is routed by
   *  the edge router. */
  readonly edges?: readonly EdgePath[];
  /** What the engine wants its caller to know, added to the layout's
   *  notes. Absent: nothing. */
  readonly notes?: readonly LayoutEngineNote[];
}

/**
 * How a document drawn by a layout is edited, for the facets a layout
 * decides. The editor offers only what the layout keeps: with `byPosition`
 * false nothing places a node at a point, and with `bends` false no line
 * has bend, end or label handles. A layout given on its own says it in
 * its `editing`, and a kind says it in the kind's `editing`, under the
 * same names: the layout inside a kind has none of its own.
 */
export interface LayoutEditing {
  /** Whether the places a person gives nodes are written and kept. False
   *  for a layout that sets every place itself each time it runs, as a
   *  mind map's does. Absent: true. */
  readonly byPosition?: boolean;
  /** Whether a line's bends, the places of its ends and its label's place
   *  can be set and are kept. False for a layout that draws every line
   *  itself. Absent: true. */
  readonly bends?: boolean;
  /** Whether the sizes a person gives nodes are written and kept. False
   *  for a layout that gives every node its size, as a column as tall as
   *  what stands on it, so nothing offers to resize a node there. Absent:
   *  true, and false wherever `byPosition` is. */
  readonly bySize?: boolean;
}

/**
 * A layout of the host's own, which a document asks for with
 * `layout: 'custom:<name>'`, or gets when the host's `defaultLayout` names
 * it; a host gives a list of them as `layouts`. `run` is asynchronous, so
 * an engine can load lazily or work in a worker, and must not change the
 * document it is given (it is given a copy all the same).
 */
export interface LayoutEngine {
  /** `custom:<name>`, as the document names it. */
  readonly name: string;
  /** How a document this layout draws is edited. Absent: nodes are placed
   *  by position and bends are kept, as in a plain diagram. */
  readonly editing?: LayoutEditing;
  run(doc: DiagramDoc, options: LayoutOptions): Promise<LayoutResult>;
}

/**
 * The layout a host gives documents that name none: one layout for every
 * kind of diagram, or one for each built-in kind it lists, the kinds left
 * out keeping the engine's own choice. A built-in name or one of the
 * host's own `layouts`. A document's own `layout` always wins, and a
 * sequence diagram is always laid out as one. A document of a host's
 * kind is read as `free` here, and one whose kind has a layout is laid
 * out by that whatever this says.
 */
export type DefaultLayout =
  | LayoutName
  | { readonly [K in DiagramKind]?: LayoutName };

/**
 * What a host says about layout: its own layouts, the layout a document
 * that names none gets, and its own kinds, each of which may place and
 * edit its documents its own way. Every options object that draws or
 * edits carries them, and `layoutOf` and `editingOf` read them from it.
 */
export interface HostLayouts {
  /** The host's own kinds, `custom:<name>` (see `Kind`). Absent: none. */
  readonly kinds?: readonly Kind[] | undefined;
  /** The host's own layouts, `custom:<name>`. Absent: none. */
  readonly layouts?: readonly LayoutEngine[] | undefined;
  /** The layout of a document that names none; see `DefaultLayout`.
   *  Absent: the engine's choice by kind. */
  readonly defaultLayout?: DefaultLayout | undefined;
}

/** A host's own shapes, as an editor's store holds them beside its
 *  layouts and kinds, so a command can read a shape's definition (as
 *  `flip` reads `flips: false`). */
export interface HostShapes {
  /** The host's own shapes, `custom:<name>`, as given. Absent: none. */
  readonly shapes?: readonly ShapeDefinition[] | undefined;
}

/** The layout engines a host gave, by name. */
export type LayoutRegistry = Registry<LayoutEngine>;

/** Why a layout engine cannot be used, or undefined when it can. */
export function layoutProblem(engine: LayoutEngine): string | undefined {
  const problem = functionsProblem(engine, ['run']);
  if (problem) return problem;
  const editing: unknown = engine.editing;
  return editing === undefined || (editing && typeof editing === 'object')
    ? undefined
    : 'editing must be an object';
}

/** Every problem that keeps a list of layouts from being used.
 *  @internal */
export function layoutListProblems(list: unknown): string[] {
  return listProblems('layouts', list, layoutProblem);
}

/** The registry for a host's list of layouts; see `registryFor`.
 *  @internal */
export const layoutRegistry: (
  list?: readonly LayoutEngine[]
) => LayoutRegistry = /* @__PURE__ */ registryFor('layouts', layoutProblem);
