// A tidy's movement on screen: each node and frame is drawn at once in its
// new place and carried there from where it was, by a transform that runs
// out to nothing in about a third of a second, easing out with no
// overshoot; lines drawn along a new route fade in meanwhile. Only
// transform and opacity change, through the browser's own animations, so
// nothing runs once it is over; nothing moves for a reader who prefers
// reduced motion. Items a growth of arriving text added fade in to their
// own opacity over `FADE`.

import type { Geometry, Rect } from '@drawsmith/core';
import type { Glide } from '@drawsmith/dom/edit';

/** How a glide eases: what a part that follows an element glides with
 *  too. How long it runs is the editor's `feel.motion.settle`. */
export const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

/** How long an item that arrived takes to fade in, in ms: the viewer's. */
export const FADE = 240;

function reduced(view: Window | null): boolean {
  return view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
}

/** The transform that puts `to` where `from` was. */
function back(from: Rect, to: Rect, scale: boolean): string {
  const a = scale && to.w > 0 ? from.w / to.w : 1;
  const d = scale && to.h > 0 ? from.h / to.h : 1;
  return `matrix(${a}, 0, 0, ${d}, ${from.x - to.x * a}, ${from.y - to.y * d})`;
}

/** Starts a glide on the items drawn inside `layer`, each a `<g>` with
 *  `data-drawsmith-kind`, `data-drawsmith-id` and a `drawsmith-<part>` class. Call it after the new
 *  scene is in the page and before the browser paints. */
export function startGlide(
  layer: Element,
  glide: Glide,
  geometry: Geometry,
  duration: number
): void {
  if (duration <= 0 || reduced(layer.ownerDocument.defaultView)) return;
  const boxes = new Map<string, Rect>();
  for (const b of [...geometry.nodes, ...geometry.groups]) boxes.set(b.id, b);
  for (const el of layer.children) {
    if (typeof (el as Partial<Element>).animate !== 'function') return;
    const kind = el.getAttribute('data-drawsmith-kind');
    const id = el.getAttribute('data-drawsmith-id');
    if (kind === null || id === null) continue;
    if (glide.added.has(id)) {
      // To the item's own opacity, which need not be 1.
      el.animate([{ opacity: 0, offset: 0 }], {
        duration: FADE,
        easing: 'ease-out',
      });
      continue;
    }
    if (kind === 'edge') {
      if (glide.redrawn.has(id))
        // To the item's own opacity, which need not be 1.
        el.animate([{ opacity: 0, offset: 0 }], {
          duration,
          easing: 'ease-in',
        });
      continue;
    }
    const from = glide.from.get(id);
    const to = boxes.get(id);
    if (!from || !to) continue;
    // A frame grows or shrinks to its new size; its title and the nodes
    // only travel.
    const frame = el.getAttribute('data-drawsmith-part') === 'frame';
    el.animate([{ transform: back(from, to, frame) }, { transform: 'none' }], {
      duration,
      easing: EASE,
    });
  }
}
