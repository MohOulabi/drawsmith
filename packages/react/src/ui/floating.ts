/* Placing a floating part once it is in the page: it is drawn hidden,
   measured, and then moved beside its anchor, so it never shows in the
   wrong place for a frame. */

import { type RefObject, useLayoutEffect, useState } from 'react';
import { type Box, place, type Side } from './position';

/** Whether an element reads right to left, by the `dir` it inherits. */
export function isRtl(element: Element | null): boolean {
  if (!element) return false;
  // The nearest `dir` attribute, for engines whose `:dir()` is missing
  // or does not look at ancestors.
  if (element.closest('[dir]')?.getAttribute('dir') === 'rtl') return true;
  try {
    return element.matches(':dir(rtl)');
  } catch {
    return false;
  }
}

/** The client box of an element. */
export function boxOf(element: Element): Box {
  const r = element.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/**
 * Where `floating` goes beside `anchor` (read again whenever `key`
 * changes), or null until it has been measured. Absent `anchor`: null.
 */
export function useFloating(
  floating: RefObject<HTMLElement | null>,
  anchor: Box | (() => Box | null) | null,
  side: Side,
  key: unknown,
  gap?: number
): { x: number; y: number } | null {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says when to measure again; the anchor is read then.
  useLayoutEffect(() => {
    const el = floating.current;
    const box = typeof anchor === 'function' ? anchor() : anchor;
    if (!el || !box) {
      setAt(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setAt(
      place(box, { w: r.width, h: r.height }, side, {
        rtl: isRtl(el),
        view: { w: window.innerWidth, h: window.innerHeight },
        ...(gap === undefined ? {} : { gap }),
      })
    );
  }, [key, side]);
  return at;
}
