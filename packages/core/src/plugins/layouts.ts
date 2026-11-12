import type { Sizes } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { createRegistry, functionsProblem, type Registry } from './registry';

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
 * A named layout a document asks for with `layout: 'custom:<name>'`. `run`
 * is asynchronous, so an engine can load lazily or work in a worker, and must
 * not change the document it is given (it is given a copy all the same).
 */
export interface LayoutEngine {
  /** `custom:<name>`, as the document names it. */
  readonly name: string;
  run(doc: DiagramDoc, options: LayoutOptions): Promise<LayoutResult>;
}

/** The layout engines a host registered. */
export type LayoutRegistry = Registry<LayoutEngine>;

/** Why a layout engine cannot be registered, or undefined when it can. */
export function layoutProblem(engine: LayoutEngine): string | undefined {
  return functionsProblem(engine, ['run']);
}

/** A new registry with no layout engines. */
export function createLayoutRegistry(): LayoutRegistry {
  return createRegistry('Layout', layoutProblem);
}

/** A registry for apps that need only one. Nothing reads it unless given it. */
export const defaultLayoutRegistry: LayoutRegistry =
  /* @__PURE__ */ createLayoutRegistry();

/** Registers a layout engine, in `registry` or the default one. */
export function registerLayout(
  name: string,
  run: LayoutEngine['run'],
  registry: LayoutRegistry = defaultLayoutRegistry
): void {
  registry.register({ name, run });
}
