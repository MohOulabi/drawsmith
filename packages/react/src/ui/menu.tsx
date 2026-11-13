/* A menu, as the context menu and the zoom menu draw it: focus moves into
   it when it opens; Up and Down move between items, Home and End go to
   the ends, typing a letter goes to the next item that starts with it;
   Escape, Tab, a press outside, a scroll and a choice close it, and focus
   goes back to whatever had it before. Disabled items can be reached, so
   they can be found, and do nothing. */

import {
  type Context,
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { useFloating } from './floating';
import { classOf, dataOf, type PartClassName } from './parts';
import type { Box, Side } from './position';

/** Why a menu closed. */
export type MenuCloseReason =
  | 'choice'
  | 'escape'
  | 'tab'
  | 'outside'
  | 'scroll'
  | 'resize';

const MenuContext: Context<((reason: MenuCloseReason) => void) | null> =
  createContext<((reason: MenuCloseReason) => void) | null>(null);

const ITEM = '[data-drawsmith-ui-menuitem]';
/** How long typed letters add up to one search. */
const TYPEAHEAD_MS = 500;

/** The state of a menu, for `className`. */
export interface MenuState {
  /** Whether it has been placed and shows. */
  readonly open: boolean;
}

/** Props of the menu frame. */
export interface MenuFrameProps {
  /** What it sits beside, in client pixels: a point is a box of no size. */
  anchor: Box;
  /** Below the anchor, or after it in the reading direction. */
  side: Side;
  /** Room between the anchor and the menu, in pixels. */
  gap?: number;
  /** The accessible name. */
  label: string;
  /** Changes when the menu should be placed again. */
  placeKey: unknown;
  onClose(reason: MenuCloseReason): void;
  /** The item to focus first. Default `first`. */
  focus?: 'first' | 'last';
  /** Gives focus back when the menu closes. Absent: to whatever had it
   *  when the menu opened. */
  restoreFocus?: () => void;
  /** A press on this element does not count as outside (the button that
   *  opened the menu, which closes it itself). */
  ignore?: RefObject<HTMLElement | null>;
  id?: string;
  className?: PartClassName<MenuState>;
  style?: CSSProperties;
  children?: ReactNode;
}

/** Letters typed so far, and when the last one was. */
export interface Typed {
  text: string;
  at: number;
}

/**
 * Where typing a letter goes in a list of `count` named items, from item
 * `at`: the next one whose name starts with what was typed, or -1. The
 * same letter again steps through the items that start with it; letters
 * typed together spell out more of a name. Keys that are not a letter
 * give -1 and leave `typed` alone.
 */
export function typeahead(
  typed: Typed,
  e: {
    key: string;
    timeStamp: number;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
  },
  at: number,
  count: number,
  name: (index: number) => string
): number {
  if (e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey)
    return -1;
  const now = e.timeStamp;
  typed.text = now - typed.at < TYPEAHEAD_MS ? typed.text + e.key : e.key;
  typed.at = now;
  const same = [...typed.text].every(c => c === typed.text[0]);
  const wanted = (same ? e.key : typed.text).toLocaleLowerCase();
  const from = same ? at + 1 : Math.max(at, 0);
  for (let k = 0; k < count; k++) {
    const i = (from + k) % count;
    if (name(i).trim().toLocaleLowerCase().startsWith(wanted)) return i;
  }
  return -1;
}

function itemsIn(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>(ITEM)];
}

function firstUsable(items: HTMLElement[]): HTMLElement | undefined {
  return (
    items.find(i => i.getAttribute('aria-disabled') !== 'true') ?? items[0]
  );
}

/** The menu itself: a `role="menu"` drawn at a fixed place beside its
 *  anchor, kept inside the window. */
export function MenuFrame(props: MenuFrameProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const typed = useRef<Typed>({ text: '', at: 0 });
  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;
  const restore = useRef(props.restoreFocus);
  restore.current = props.restoreFocus;
  const at = useFloating(
    ref,
    props.anchor,
    props.side,
    props.placeKey,
    props.gap
  );

  // What had focus before, to give it back on the way out.
  useLayoutEffect(() => {
    opener.current = document.activeElement;
    const menu = ref.current;
    return () => {
      // Only when focus is still in the menu or nowhere: a press outside
      // that moved it somewhere else keeps it there.
      const back = opener.current;
      const active = document.activeElement;
      const lost =
        active === null ||
        active === document.body ||
        (menu?.contains(active) ?? false);
      if (!lost) return;
      if (restore.current) restore.current();
      else if (back instanceof HTMLElement || back instanceof SVGElement)
        back.focus();
    };
  }, []);

  // Into the menu once it shows.
  const placed = at !== null;
  useEffect(() => {
    const menu = ref.current;
    if (!placed || !menu) return;
    const items = itemsIn(menu);
    const target = props.focus === 'last' ? items.at(-1) : firstUsable(items);
    (target ?? menu).focus();
  }, [placed, props.focus]);

  // A press outside, a scroll or a resize closes it.
  useEffect(() => {
    const away = (e: Event) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (props.ignore?.current?.contains(target)) return;
      onClose.current('outside');
    };
    const scrolled = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose.current('scroll');
    };
    const resized = () => onClose.current('resize');
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', resized);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', resized);
    };
  }, [props.ignore]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const menu = ref.current;
    if (!menu) return;
    const items = itemsIn(menu);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (e.key === 'Home' || e.key === 'PageUp') go(0);
    else if (e.key === 'End' || e.key === 'PageDown') go(-1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose.current('escape');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onClose.current('tab');
    } else {
      const hit = typeahead(typed.current, e, at, items.length, i => {
        const item = items[i] as HTMLElement;
        return item.dataset.drawsmithUiText ?? item.textContent ?? '';
      });
      if (hit >= 0) {
        e.preventDefault();
        items[hit]?.focus();
      }
    }
  };

  const state: MenuState = { open: placed };
  return (
    <MenuContext.Provider value={props.onClose}>
      <div
        ref={ref}
        id={props.id}
        role='menu'
        aria-label={props.label}
        aria-orientation='vertical'
        tabIndex={-1}
        className={classOf('drawsmith-ui-menu', props.className, state)}
        {...dataOf(state)}
        style={{
          position: 'fixed',
          left: at?.x ?? 0,
          top: at?.y ?? 0,
          visibility: placed ? undefined : 'hidden',
          ...props.style,
        }}
        onKeyDown={onKeyDown}
        onContextMenu={e => e.preventDefault()}
      >
        {props.children}
      </div>
    </MenuContext.Provider>
  );
}

/** The state of a menu item, for `className` and `data-*`. */
export interface MenuItemState {
  readonly disabled: boolean;
  /** For an item that is one of a set of choices: whether it is the one
   *  in force. */
  readonly checked: boolean;
}

/** Props of a plain menu item. */
export interface MenuEntryProps {
  label: string;
  /** The shortcut as a person reads it, shown at the end of the item. */
  shortcutLabel?: string | undefined;
  /** The `aria-keyshortcuts` value. */
  ariaKeyShortcuts?: string | undefined;
  icon?: ReactNode;
  disabled?: boolean;
  /** Present for one of a set of choices: whether it is the one in
   *  force. */
  checked?: boolean;
  /** Runs before the menu closes. */
  onSelect?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Replaces what the item shows. */
  children?: ReactNode;
  className?: PartClassName<MenuItemState>;
}

/** One item of a menu: chosen with a click, Enter or Space, which closes
 *  the menu. */
export function MenuEntry(props: MenuEntryProps): ReactElement {
  const close = useContext(MenuContext);
  const disabled = props.disabled === true;
  const state: MenuItemState = { disabled, checked: props.checked === true };
  return (
    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-checked is set only when the role is menuitemradio
    <button
      type='button'
      role={props.checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={props.checked}
      tabIndex={-1}
      data-drawsmith-ui-menuitem=''
      data-drawsmith-ui-text={props.label}
      {...dataOf(state)}
      className={classOf('drawsmith-ui-menuitem', props.className, state)}
      aria-disabled={disabled || undefined}
      aria-keyshortcuts={props.ariaKeyShortcuts}
      onClick={e => {
        if (disabled) return;
        props.onSelect?.(e);
        close?.('choice');
      }}
    >
      {props.children ?? (
        <>
          <span className='drawsmith-ui-menuitem-icon' aria-hidden='true'>
            {props.icon}
          </span>
          <span className='drawsmith-ui-menuitem-label'>{props.label}</span>
          {props.shortcutLabel ? (
            <span
              className='drawsmith-ui-menuitem-keys'
              aria-hidden='true'
              dir='ltr'
            >
              {props.shortcutLabel}
            </span>
          ) : null}
        </>
      )}
    </button>
  );
}

/** Props of a menu separator. */
export interface MenuSeparatorProps {
  className?: string;
}

/** A line between groups of items. */
export function MenuSeparator(props: MenuSeparatorProps): ReactElement {
  return (
    <hr
      className={classOf('drawsmith-ui-menu-separator', props.className, {})}
    />
  );
}
