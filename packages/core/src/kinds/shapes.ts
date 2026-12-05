/* The shapes a list of kinds brings, joined to a host's own: what every
   consumer that draws makes its shape registry from, so a kind given in
   `kinds` needs no separate `shapes`. */

import type { ShapeDefinition } from '../shapes/types';
import type { Kind } from './kind';

/** The joined lists, made once for each pair of arrays. */
const JOINED = new WeakMap<
  object,
  WeakMap<object, readonly ShapeDefinition[] | undefined>
>();
/** Stands for "no host shapes" as a key. */
const NO_SHAPES: readonly ShapeDefinition[] = Object.freeze([]);
/** Each shape that was passed over, said once. */
const TOLD = new Set<string>();

/**
 * A host's `shapes` followed by the shapes of each kind in `kinds`
 * (`Kind.shapes`), in list order: the list every consumer that draws
 * makes its shape registry from. A name already given is passed over, so
 * the host's shape wins over a kind's and the first kind's over a later
 * one's, each said once as a console warning unless it is the very same
 * definition. With no kind that brings a
 * shape it is `shapes` itself, and the same two arrays always give the
 * same array, so a registry made from it is made once. A host that calls
 * the drawing steps itself gives `shapeRegistry` this.
 */
export function shapesWithKinds(
  shapes: readonly ShapeDefinition[] | undefined,
  kinds: readonly Kind[] | undefined
): readonly ShapeDefinition[] | undefined {
  if (
    !Array.isArray(kinds) ||
    !kinds.some(k => Array.isArray(k?.shapes) && k.shapes.length > 0)
  )
    return shapes;
  const first = Array.isArray(shapes) ? shapes : NO_SHAPES;
  let byKinds = JOINED.get(first);
  if (!byKinds) {
    byKinds = new WeakMap();
    JOINED.set(first, byKinds);
  }
  if (byKinds.has(kinds)) return byKinds.get(kinds);
  const out: ShapeDefinition[] = [...first];
  const from = new Map<unknown, { by: string; shape: ShapeDefinition }>(
    first.map(d => [d?.name, { by: 'the host', shape: d }])
  );
  for (const kind of kinds) {
    if (!Array.isArray(kind?.shapes)) continue;
    for (const shape of kind.shapes) {
      const name = shape?.name;
      const before = from.get(name);
      if (before !== undefined) {
        // The same definition given twice is one shape, with nothing to say.
        if (before.shape === shape) continue;
        const told = `${kind.name} ${String(name)}`;
        if (!TOLD.has(told)) {
          TOLD.add(told);
          console.warn(
            `drawsmith: ${kind.name}: its shape ${String(name)} is not used, because ${before.by} gives a shape of that name first.`
          );
        }
        continue;
      }
      from.set(name, { by: kind.name, shape });
      out.push(shape);
    }
  }
  const list = Object.freeze(out);
  byKinds.set(kinds, list);
  return list;
}
