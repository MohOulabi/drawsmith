'use client';

import * as React from 'react';

/** The host action that moves focus from the canvas to what floats over
 *  it (the selection bar, then the element's card), and from one of them
 *  to the next and back to the canvas. The shell binds it to Alt+F10 while
 *  a floating part is on, as Mod+K is bound to the command palette. */
export const FLOATING_ACTION = 'focusFloating';

/** A part that floats over the canvas, as it offers itself to the shell's
 *  key. */
export interface FloatingPart {
  /** Where it reads in the order the key goes through: lower first. */
  readonly order: number;
  /** Its element, while it is shown; null while it is hidden. */
  element(): HTMLElement | null;
  /** Gives it focus; false when it is not shown. */
  focus(): boolean;
}

/** What the shell gives its floating parts: a place to offer themselves,
 *  and the key's move from wherever focus is. */
export interface FloatingHost {
  /** Adds a part; returns what takes it away. */
  offer(part: FloatingPart): () => void;
  /** Moves focus to the next part shown after the one that has it (from
   *  the canvas, the first), and from the last back to the canvas. */
  next(): void;
  /** Gives focus back to the canvas. */
  back(): void;
}

/** The shell's floating host; null outside a shell, where a part is still
 *  drawn and reached by pointer. */
export const FloatingHostContext: React.Context<FloatingHost | null> =
  React.createContext<FloatingHost | null>(null);

/** Offers a part to the shell for as long as it is in the page. */
export function useFloatingPart(part: FloatingPart): FloatingHost | null {
  const host = React.useContext(FloatingHostContext);
  const now = React.useRef(part);
  now.current = part;
  const order = part.order;
  React.useEffect(() => {
    if (!host) return;
    return host.offer({
      order,
      element: () => now.current.element(),
      focus: () => now.current.focus(),
    });
  }, [host, order]);
  return host;
}

/** The floating host over a list of parts, for the shell. */
export function createFloatingHost(canvas: { focus(): void }): FloatingHost {
  let parts: FloatingPart[] = [];
  return {
    offer(part) {
      parts = [...parts, part].sort((a, b) => a.order - b.order);
      return () => {
        parts = parts.filter(p => p !== part);
      };
    },
    next() {
      const active = document.activeElement;
      const at = parts.findIndex(p => {
        const el = p.element();
        return !!el && !!active && el.contains(active);
      });
      for (const part of parts.slice(at + 1)) if (part.focus()) return;
      canvas.focus();
    },
    back() {
      canvas.focus();
    },
  };
}
