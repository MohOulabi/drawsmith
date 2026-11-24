import { markLooks } from '../../theme/marks';
import { shadowLooks } from '../../theme/shadows';
import type { Theme } from '../../theme/theme';
import {
  addPoint,
  type Extent,
  elementExtent,
  emptyExtent,
  IDENTITY,
} from '../extent';
import { SHADOW_ROOM } from '../render/shadow';
import type { SceneElement, SceneItem, SceneShadow } from './types';

/*
 * Shadows in a scene. The builder puts the theme's shadow on an item as a
 * record, and here, once the scene is otherwise finished, each record is
 * given the room its filter needs, measured from what the item draws.
 *
 * The filter's region is counted in the item's own box, so the room is
 * how many widths and heights past the box the shadow reaches. A box
 * taken for larger than it is would cut the shadow off, so the size comes
 * from the item's own paths and never from a promise about its shape; a
 * box taken for smaller only costs a larger region. An item with nothing
 * that has both a width and a height gets no shadow at all: a filter on
 * such a group draws nothing, the item included, in every renderer.
 */

/** The theme's shadow `name` as an item carries it, without its room, or
 *  undefined when the theme draws none of that name. */
export function sceneShadow(
  theme: Theme,
  name: string | undefined
): SceneShadow | undefined {
  if (name === undefined) return undefined;
  for (const [n, look] of shadowLooks(theme))
    if (n === name)
      return {
        name,
        x: look.x,
        y: look.y,
        blur: look.blur,
        color: `var(--drawsmith-shadow-${name},${look.light})`,
      };
  return undefined;
}

/** How far `shadow`'s ink reaches past what casts it on each side: as far
 *  as it is moved, and one and a half times its blur radius. */
export function shadowReach(shadow: Pick<SceneShadow, 'x' | 'y' | 'blur'>): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const far = 1.5 * shadow.blur;
  return {
    left: Math.max(0, far - shadow.x),
    top: Math.max(0, far - shadow.y),
    right: Math.max(0, far + shadow.x),
    bottom: Math.max(0, far + shadow.y),
  };
}

/** A box a line of text certainly fills: a fifth of its size wide at its
 *  anchor and half its size tall above the baseline. Far smaller than
 *  the line, on purpose: nothing here measures text, and too small is the
 *  safe side. */
function textBox(el: Extract<SceneElement, { type: 'text' }>): Extent {
  const e = emptyExtent();
  if (typeof el.text !== 'string' || !el.text.trim()) return e;
  const w = el.fontSize / 5;
  const start = (el.textAnchor === 'start') !== (el.direction === 'rtl');
  const left =
    el.textAnchor === 'middle' ? el.x - w / 2 : start ? el.x : el.x - w;
  addPoint(e, left, el.y - el.fontSize / 2);
  addPoint(e, left + w, el.y);
  return e;
}

/** The widest outline among `elements`. */
function widestStroke(elements: readonly SceneElement[]): number {
  let widest = 0;
  for (const el of elements) {
    if (el.type === 'g') widest = Math.max(widest, widestStroke(el.children));
    else if ((el.type === 'path' || el.type === 'line') && el.stroke !== 'none')
      widest = Math.max(widest, el.strokeWidth ?? 1);
  }
  return widest;
}

/** The least room, as a power of two of `side`, that covers `reach`. Found
 *  by doubling, which is exact, so every engine gives the same answer. */
function roomFor(side: number, reach: number): number {
  let k = SHADOW_ROOM[0];
  let covered = side / 64;
  while (k < SHADOW_ROOM[1] && covered < reach) {
    covered *= 2;
    k++;
  }
  return k;
}

/**
 * `items` with every shadow given the room its filter needs, and taken
 * off the items that have nothing to cast one from. The same array when
 * no item has a shadow, and the same item wherever nothing changes. The
 * builder runs it on every scene it makes; a view that draws an item with
 * fewer elements than it was built with runs it on that item again, with
 * no theme, and keeps the larger room of the two.
 * @internal
 */
export function settleShadows(items: SceneItem[], theme?: Theme): SceneItem[] {
  if (!items.some(item => item.shadow)) return items;
  /* A mark may thicken an outline on a live page, and the region must
     still hold it. */
  let marked = 0;
  if (theme)
    for (const [, look] of markLooks(theme))
      marked = Math.max(marked, look.strokeWidth ?? 0);
  let changed = false;
  const out = items.map(item => {
    const shadow = item.shadow;
    if (!shadow) return item;
    const e = emptyExtent();
    if (Array.isArray(item.elements))
      for (const el of item.elements) elementExtent(e, el, IDENTITY, textBox);
    const w = e.x1 - e.x0;
    const h = e.y1 - e.y0;
    if (!(w >= 0.01 && h >= 0.01)) {
      changed = true;
      const { shadow: _, ...bare } = item;
      return bare;
    }
    const edge = Math.max(marked, widestStroke(item.elements)) / 2 + 1;
    const blur = 1.5 * Math.max(0, shadow.blur);
    const room: [number, number] = [
      roomFor(w, Math.abs(shadow.x) + blur + edge),
      roomFor(h, Math.abs(shadow.y) + blur + edge),
    ];
    if (shadow.room?.[0] === room[0] && shadow.room[1] === room[1]) return item;
    changed = true;
    return { ...item, shadow: { ...shadow, room } };
  });
  return changed ? out : items;
}
