/* The shapes a palette can offer: the canvas's registry, so a host's own
   shapes appear beside the built-ins, on the theme's corner scale, so each
   picture is the node it adds. */

import {
  type DiagramNode,
  type ShapeDefinition,
  type ShapeDraws,
  type ShapeName,
  type ShapeSize,
  shapeDraws,
  shapeRegistry,
  withCorners,
} from '@drawsmith/core';
import { type ShapePreview, shapePreview } from '@drawsmith/core/svg';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { ariaKeys, formatKeys, toolActionName } from '@drawsmith/dom/edit';
import { useMemo } from 'react';
import { type Shortcut, useRootContext } from './context';
import { useLabels, useSessionOf } from './use-editor';

/** One shape as a palette shows it. */
export interface ShapeOption {
  /** What a node's `shape` is set to. */
  readonly name: ShapeName;
  /** Its name in the editor's words. */
  readonly label: string;
  /** The size a new node of this shape starts from. */
  readonly size: ShapeSize;
  /** The outline as SVG path data for a box `w` by `h` with its top-left
   *  corner at 0,0, with the theme's corners. Drawn at a small size its
   *  corners are the full-size node's and look rounder: for a picture,
   *  use `preview`. */
  outline(w: number, h: number): string;
  /** The node it adds, drawn at its default size under the theme with
   *  its parts, for a picture scaled by `viewBox`: stroked in
   *  `currentColor` at the theme's node stroke width (draw it with
   *  `vector-effect: non-scaling-stroke`, so that width holds at any size)
   *  and filled with `--drawsmith-surface`. */
  readonly preview: ShapePreview;
  /** The category a palette lists it under: a built-in's `basic`,
   *  `flowchart`, `state`, `uml` or `general`, the category a host shape names, else
   *  `custom` for a host's own. */
  readonly category: string;
  /** Whether a corner radius changes how it is drawn, so a corner field
   *  means something for it. */
  readonly hasRadius: boolean;
  /** What it draws of a node's look (`shapeDraws`): a fill, an outline, a
   *  corner radius, an icon with its label. A panel offers a setting only
   *  where every selected shape draws it. */
  readonly draws: ShapeDraws;
  /** The whole definition, for a host that draws more of it. */
  readonly definition: ShapeDefinition;
  /** The key that arms it for placing, from the keymap given to
   *  `EditorRoot` (`R` for a rectangle by default), when one is bound. */
  readonly shortcut?: Shortcut;
}

/** Shapes that mean something only inside a kind of diagram, or with
 *  something else given: a lifeline, a sequence fragment, an icon; and
 *  text, which the text tool places. */
const LEFT_OUT: readonly string[] = ['lifeline', 'fragment', 'icon', 'text'];

/**
 * The shapes a palette can offer, built-ins first and then the host's
 * own, from the shapes the canvas draws with (the `EditorRoot`'s
 * `shapes`, else the built-ins). `names` chooses and orders them; absent,
 * every shape but those that need a particular diagram (a lifeline, a
 * fragment, an icon). Read when the component renders: another list
 * appears on its next render.
 */
export function useShapes(names?: readonly string[]): readonly ShapeOption[] {
  const root = useRootContext('useShapes');
  const editor = useSessionOf('useShapes');
  const labels = useLabels();
  const theme = editor?.theme ?? root.theme ?? DEFAULT_THEME;
  const registry = withCorners(
    editor?.shapes ?? root.shapes ?? shapeRegistry(),
    theme.node.radii
  );
  const all = registry.names();
  const key = names ? names.join('\n') : `${all.length}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the registry only grows, and `key` says when the list asked for changed.
  return useMemo(
    () =>
      (names ?? all.filter(n => !LEFT_OUT.includes(n)))
        .filter(n => registry.has(n))
        .map(name => {
          const definition = registry.get(name);
          const { keymap, platform } = root.keys;
          const keys = keymap.actionShortcut(toolActionName('place', name));
          return {
            ...(keys === undefined
              ? {}
              : {
                  shortcut: {
                    keys,
                    label: formatKeys(keys, { platform }),
                    aria: ariaKeys(keys, { platform }),
                  },
                }),
            name: name as ShapeName,
            label: labels.shape(name),
            size: definition.size,
            outline: (w: number, h: number) =>
              definition.outline(w, h, { id: '', shape: name } as DiagramNode),
            preview: shapePreview(definition, {
              fill: 'var(--drawsmith-surface)',
              stroke: 'currentColor',
              strokeWidth: theme.node.strokeWidth,
              textSize: theme.node.shapeTextSize,
            }),
            category: definition.category ?? 'custom',
            hasRadius: definition.radius === true,
            draws: shapeDraws(definition),
            definition,
          };
        }),
    [registry, theme, labels, key, root.keys]
  );
}
