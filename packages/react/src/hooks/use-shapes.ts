/* The shapes a palette can offer: the canvas's registry, so a host's own
   shapes appear beside the built-ins. */

import {
  type DiagramNode,
  defaultShapeRegistry,
  type ShapeDefinition,
  type ShapeName,
  type ShapeSize,
} from '@drawsmith/core';
import { useMemo } from 'react';
import { useRootContext } from './context';
import { useEditorSession, useLabels } from './use-editor';

/** One shape as a palette shows it. */
export interface ShapeOption {
  /** What a node's `shape` is set to. */
  readonly name: ShapeName;
  /** Its name in the editor's words. */
  readonly label: string;
  /** The size a new node of this shape starts from. */
  readonly size: ShapeSize;
  /** The outline as SVG path data for a box `w` by `h` with its top-left
   *  corner at 0,0, to draw a small picture of the shape. */
  outline(w: number, h: number): string;
  /** The whole definition, for a host that draws more of it. */
  readonly definition: ShapeDefinition;
}

/** Shapes that mean something only inside a kind of diagram, or with
 *  something else given: a lifeline, a sequence fragment, an icon. */
const LEFT_OUT: readonly string[] = ['lifeline', 'fragment', 'icon'];

/**
 * The shapes a palette can offer, built-ins first and then those the host
 * registered, from the registry the canvas draws with (the `EditorRoot`'s
 * `shapes`, else the default registry). `names` chooses and orders them;
 * absent, every shape but those that need a particular diagram (a
 * lifeline, a fragment, an icon). Read when the component renders:
 * shapes registered later appear on its next render.
 */
export function useShapes(names?: readonly string[]): readonly ShapeOption[] {
  const root = useRootContext('useShapes');
  const editor = useEditorSession();
  const labels = useLabels();
  const registry = editor?.shapes ?? root.shapes ?? defaultShapeRegistry;
  const all = registry.names();
  const key = names ? names.join('\n') : `${all.length}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the registry only grows, and `key` says when the list asked for changed.
  return useMemo(
    () =>
      (names ?? all.filter(n => !LEFT_OUT.includes(n)))
        .filter(n => registry.has(n))
        .map(name => {
          const definition = registry.get(name);
          return {
            name: name as ShapeName,
            label: labels.shape(name),
            size: definition.size,
            outline: (w: number, h: number) =>
              definition.outline(w, h, { id: '', shape: name } as DiagramNode),
            definition,
          };
        }),
    [registry, labels, key]
  );
}
