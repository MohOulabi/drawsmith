// What a finger needs that a mouse does not: a larger slop before a press
// becomes a drag, a long press in place of the right button, and handles
// that can be hit by something much less precise than a cursor.

import type { Point } from '@drawsmith/core';
import type { Target } from './gestures';
import type { Overlay } from './overlay';

/** The kind of pointer last used on a canvas. A pen hovers and aims as a
 *  mouse does; a finger does neither. */
export type PointerKind = 'mouse' | 'pen' | 'touch';

/** How far a finger moves before a press becomes a drag, in screen
 *  pixels: a finger rolls a little as it lands and lifts. */
export const TOUCH_SLOP = 10;

/** How long a finger rests without moving past `TOUCH_SLOP` before it is
 *  a long press, in milliseconds. */
export const LONG_PRESS_MS = 500;

/** The least side of a handle's hit area for a finger, in screen
 *  pixels. */
export const TOUCH_HIT = 44;

/** Two taps closer than this in time, in milliseconds, and in space, in
 *  screen pixels, are a double tap. */
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_SLOP = 24;

/** How far the hit area of a resize handle reaches into its box for a
 *  finger, in screen pixels: as far as for a mouse, so the middle of a
 *  small node still drags it, while the rest of the area lies outside. */
const HANDLE_INSIDE = 8;

/**
 * The handle a finger at `at` (canvas units) lands on, among every handle
 * the overlay shows: each has a hit area `TOUCH_HIT` pixels square, centred
 * on it except for a resize handle's, which reaches outward from its box.
 * Where areas overlap the nearest handle wins. `resolve` gives the target
 * a press at a handle's middle has, or null to pass it over.
 */
export function touchHandleAt(
  overlay: Overlay,
  at: Point,
  zoom: number,
  resolve: (p: Point) => Target | null
): Target | null {
  const half = TOUCH_HIT / 2 / zoom;
  const out = half - HANDLE_INSIDE / zoom;
  let best: Target | null = null;
  let far = Number.POSITIVE_INFINITY;
  const consider = (x: number, y: number, ox = 0, oy = 0): void => {
    if (
      Math.abs(at.x - x - ox * out) > half ||
      Math.abs(at.y - y - oy * out) > half
    )
      return;
    const d = (at.x - x) ** 2 + (at.y - y) ** 2;
    if (d >= far) return;
    const t = resolve({ x, y });
    if (!t) return;
    best = t;
    far = d;
  };
  for (const h of overlay.handles)
    consider(
      h.x,
      h.y,
      h.handle.includes('e') ? 1 : h.handle.includes('w') ? -1 : 0,
      h.handle.includes('s') ? 1 : h.handle.includes('n') ? -1 : 0
    );
  for (const m of overlay.connect?.ports ?? []) consider(m.x, m.y);
  for (const m of overlay.connect?.ends ?? []) consider(m.x, m.y);
  for (const m of overlay.bends) consider(m.x, m.y);
  return best;
}
