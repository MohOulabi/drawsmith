import type { Sizes } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import {
  functionsProblem,
  listProblems,
  type Registry,
  registryFor,
} from './registry';

/**
 * What a layout engine is given besides the document.
 */
export interface LayoutOptions {
  /** Where node shapes are looked up: default sizes and named ports. */
  readonly shapes: ShapeRegistry;
  /** How big every visible node, group title and edge label is. Place nodes
   *  at these sizes. */
  readonly sizes: Sizes;
  /** Fires when the caller no longer wants the result. An engine may stop
   *  early; its result is dropped either way. */
  readonly signal?: {
    readonly aborted: boolean;
    addEventListener(type: 'abort', listener: () => void): void;
    removeEventListener(type: 'abort', listener: () => void): void;
  };
}

/**
 * What a layout engine returns: the document with a position (`x` and `y`)
 * on every visible node. It may also set group bounds (`x`, `y`, `w`, `h`)
 * and edge waypoints. `layoutDoc` from `@drawsmith/core/layout` turns it
 * into geometry the way it does any positioned document: frames without
 * bounds are fitted around their members, and edges get a plain route
 * through their waypoints. A result that leaves a visible node without a
 * position is not used. It is an object so that fields can be added
 * without breaking engines.
 */
export interface LayoutResult {
  readonly doc: DiagramDoc;
}

/**
 * A layout of the host's own, which a document asks for with
 * `layout: 'custom:<name>'`; a host gives a list of them as `layouts`. `run`
 * is asynchronous, so an engine can load lazily or work in a worker, and must
 * not change the document it is given (it is given a copy all the same).
 */
export interface LayoutEngine {
  /** `custom:<name>`, as the document names it. */
  readonly name: string;
  run(doc: DiagramDoc, options: LayoutOptions): Promise<LayoutResult>;
}

/** The layout engines a host gave, by name. */
export type LayoutRegistry = Registry<LayoutEngine>;

/** Why a layout engine cannot be used, or undefined when it can. */
export function layoutProblem(engine: LayoutEngine): string | undefined {
  return functionsProblem(engine, ['run']);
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
