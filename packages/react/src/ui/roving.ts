/* One tab stop for a set of controls: the arrow keys move between them
   (mirrored right to left), Home and End go to the ends, and Tab leaves.
   Items are the elements marked `data-drawsmith-ui-item` inside the root; each
   renders with `tabIndex={-1}` and the one to come back to is given 0
   here, so React never fights over the attribute. */

import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
} from 'react';
import { isRtl } from './floating';

const ITEM = '[data-drawsmith-ui-item]';

/** The items of `root`, in order. */
export function itemsOf(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(ITEM)];
}

/** Roving focus over the items of `root`; returns its key handler. */
export function useRoving(
  root: RefObject<HTMLElement | null>,
  orientation: 'horizontal' | 'vertical'
): (event: KeyboardEvent<HTMLElement>) => void {
  const current = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const settle = () => {
      const items = itemsOf(el);
      const keep =
        current.current && items.includes(current.current)
          ? current.current
          : (items[0] ?? null);
      current.current = keep;
      for (const item of items) item.tabIndex = item === keep ? 0 : -1;
    };
    settle();
    const onFocus = (e: FocusEvent) => {
      const item = (e.target as Element).closest?.(ITEM);
      if (item instanceof HTMLElement && el.contains(item)) {
        current.current = item;
        settle();
      }
    };
    el.addEventListener('focusin', onFocus);
    const watch = new MutationObserver(settle);
    watch.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener('focusin', onFocus);
      watch.disconnect();
    };
  }, [root]);

  return useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      const el = root.current;
      if (!el || e.altKey || e.ctrlKey || e.metaKey) return;
      const from = (e.target as Element).closest(ITEM);
      if (!(from instanceof HTMLElement)) return;
      const items = itemsOf(el);
      const at = items.indexOf(from);
      if (at < 0) return;
      const rtl = isRtl(el);
      const next =
        orientation === 'horizontal'
          ? rtl
            ? 'ArrowLeft'
            : 'ArrowRight'
          : 'ArrowDown';
      const prev =
        orientation === 'horizontal'
          ? rtl
            ? 'ArrowRight'
            : 'ArrowLeft'
          : 'ArrowUp';
      let to: number;
      if (e.key === next) to = (at + 1) % items.length;
      else if (e.key === prev) to = (at - 1 + items.length) % items.length;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = items.length - 1;
      else return;
      e.preventDefault();
      items[to]?.focus();
    },
    [root, orientation]
  );
}
