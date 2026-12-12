import type { Geometry } from '../../geometry/types';
import type { DiagramDoc, Id } from '../../model/types';
import type { Theme } from '../../theme/theme';
import type { Scene, SceneItem } from './types';

/** What a scene transform is told about the drawing it changes. */
export interface SceneTransformContext {
  /** The document the scene was built from. */
  doc: DiagramDoc;
  /** Where layout put everything. */
  geometry: Geometry;
  /** The theme the scene was built with. */
  theme: Theme;
  /** True when the scene holds only the items of some elements, built
   *  again while an editor moves them (`buildSceneItems`); its view box is
   *  then not the drawing's and is ignored. */
  partial: boolean;
}

/**
 * A host's own drawing: a pure function from a built scene to the scene to
 * draw. It may change, add, remove and reorder elements and items, as long
 * as every item keeps truthful tags: `kind` and `id` name an element of
 * that kind in the document (the background has none), `part` is one of
 * `ScenePart` for that kind, and no two items share all three, since hit
 * testing, selection, culling, the far-away drawing and transitions read
 * them. Add marks to an element inside its own items.
 *
 * It runs after every build: the whole scene, and while an editor drags,
 * the few items built again each frame (`context.partial`), so decide what
 * to draw from each item and the document, not from the items beside it.
 * It runs where the scene is built, so the same function gives the same
 * picture in a browser, on a server, in an SVG string and in a PNG.
 *
 * It cannot change sizes layout has used: a node drawn larger than its box
 * overlaps its neighbours and its edges stop short of it. Sizes belong in
 * the theme, or in `nodeSize` for nodes a host sizes itself.
 */
export type SceneTransform = (
  scene: Scene,
  context: SceneTransformContext
) => Scene;

const PARTS: Record<string, SceneItem['kind']> = {
  background: 'background',
  frame: 'group',
  'frame-title': 'group',
  rail: 'group',
  collapsed: 'group',
  band: 'node',
  stem: 'node',
  node: 'node',
  edge: 'edge',
  'edge-label': 'edge',
};

/** Transforms that have been told about once, by what was said. */
const TOLD = new WeakMap<SceneTransform, Set<string>>();

/** Says once per transform what it got wrong, where a console exists. */
function note(transform: SceneTransform, message: string): void {
  let said = TOLD.get(transform);
  if (!said) {
    said = new Set();
    TOLD.set(transform, said);
  }
  if (said.has(message)) return;
  said.add(message);
  (
    globalThis as { console?: { warn?: (text: string) => void } }
  ).console?.warn?.(`Drawsmith scene transform: ${message}`);
}

/** The first item whose tags are not truthful, in words; undefined when
 *  every item's are. */
function tagProblem(items: readonly SceneItem[], doc: DiagramDoc): string {
  const ids: Record<string, Set<Id>> = {
    node: new Set(doc.nodes.map(n => n.id)),
    edge: new Set(doc.edges.map(e => e.id)),
    group: new Set((doc.groups ?? []).map(g => g.id)),
  };
  const seen = new Set<string>();
  for (const item of items) {
    const name = `${item?.kind}:${item?.id}:${item?.part}`;
    if (!item || !Array.isArray(item.elements))
      return 'an item has no elements';
    if (PARTS[item.part] !== item.kind)
      return `the item ${name} has a part its kind does not have`;
    if (
      item.kind === 'background'
        ? item.id !== undefined
        : !ids[item.kind]?.has(item.id as Id)
    )
      return `the item ${name} names no such element`;
    if (seen.has(name)) return `the item ${name} is there twice`;
    seen.add(name);
  }
  return '';
}

/**
 * The scene `transform` makes of `scene`. Never throws: a transform that
 * throws or gives something that is not a scene leaves the scene as
 * built, and one whose items' tags are not truthful is drawn as it gave
 * them; either is said once, as a console warning, for each transform.
 */
export function applySceneTransform(
  scene: Scene,
  transform: SceneTransform,
  context: SceneTransformContext
): Scene {
  let out: Scene;
  try {
    out = transform(scene, context);
  } catch (error) {
    note(transform, `it threw (${String(error)}); drawn without it`);
    return scene;
  }
  if (!out || !Array.isArray(out.items)) {
    note(transform, 'it gave something that is not a scene; drawn without it');
    return scene;
  }
  const problem = tagProblem(out.items, context.doc);
  if (problem) note(transform, problem);
  return out;
}
