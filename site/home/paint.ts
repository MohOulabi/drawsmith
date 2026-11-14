// Colours for a diagram drawn from Mermaid. Mermaid's own colours are
// absolute (a hex in a `style` line), so they would not follow the page
// into dark mode; this page colours the drawing with the palette's keys
// instead, through the scene transform every drawer takes. A node that
// names no colour is drawn in the palette's `slate`: the transform points
// that node's items at another key, which the theme then draws in both
// modes, `-soft` and `-ink` forms included.

import type { PaletteKey } from '@drawsmith/core';
import type { Scene, SceneTransform } from '@drawsmith/core/svg';

/** The transforms made so far, one per colour map, so a drawer that is
 *  given the same map gets the same function and does not draw again. */
const MADE = new WeakMap<object, SceneTransform>();

/** A scene transform that draws each node named in `colours` in its
 *  pigment, where the node names none of its own. */
export function paint(
  colours: Readonly<Record<string, PaletteKey>>
): SceneTransform {
  const made = MADE.get(colours);
  if (made) return made;
  const transform: SceneTransform = (scene: Scene): Scene => ({
    ...scene,
    items: scene.items.map(item => {
      if (item.kind !== 'node' || item.part !== 'node' || !item.id) return item;
      const key = colours[item.id];
      if (!key) return item;
      const text = JSON.stringify(item.elements);
      if (!text.includes('--drawsmith-slate')) return item;
      return {
        ...item,
        elements: JSON.parse(
          text.replaceAll('--drawsmith-slate', `--drawsmith-${key}`)
        ),
      };
    }),
  });
  MADE.set(colours, transform);
  return transform;
}
