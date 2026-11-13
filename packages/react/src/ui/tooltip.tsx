/* A tooltip for a control that shows only an icon: its name and its
   shortcut, after a short wait under the pointer, at once on keyboard
   focus, and gone with Escape. The control's accessible name and
   `aria-keyshortcuts` already say both, so the tooltip is hidden from
   assistive technology. */

import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { boxOf, useFloating } from './floating';

/** How long the pointer rests on a control before its tooltip shows. */
const SHOW_AFTER_MS = 500;

/** What a control spreads onto itself, and the tooltip to draw. */
export interface Tooltip {
  readonly trigger: {
    onPointerEnter(): void;
    onPointerLeave(): void;
    onFocus(event: FocusEvent<HTMLElement>): void;
    onBlur(): void;
    onKeyDown(event: KeyboardEvent<HTMLElement>): void;
    onPointerDown(): void;
  };
  readonly node: ReactNode;
}

function focusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return false;
  }
}

/** A tooltip saying `text` and, when given, `keys`, below its control. */
export function useTooltip(
  anchor: { readonly current: HTMLElement | null },
  text: string,
  keys?: string
): Tooltip {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tip = useRef<HTMLSpanElement>(null);
  const at = useFloating(
    tip,
    open ? () => (anchor.current ? boxOf(anchor.current) : null) : null,
    'block-end',
    open,
    6
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  const hide = () => {
    clearTimeout(timer.current);
    setOpen(false);
  };
  return {
    trigger: {
      onPointerEnter: () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setOpen(true), SHOW_AFTER_MS);
      },
      onPointerLeave: hide,
      onPointerDown: hide,
      onFocus: e => {
        if (focusVisible(e.currentTarget)) setOpen(true);
      },
      onBlur: hide,
      onKeyDown: e => {
        if (e.key === 'Escape' && open) hide();
      },
    },
    node: open ? (
      <span
        ref={tip}
        className='drawsmith-ui-tooltip'
        aria-hidden='true'
        style={{
          position: 'fixed',
          left: at?.x ?? 0,
          top: at?.y ?? 0,
          visibility: at ? undefined : 'hidden',
        }}
      >
        <span className='drawsmith-ui-tooltip-text'>{text}</span>
        {keys ? (
          <kbd className='drawsmith-ui-tooltip-keys' dir='ltr'>
            {keys}
          </kbd>
        ) : null}
      </span>
    ) : null,
  };
}
