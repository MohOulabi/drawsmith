/* What `EditorRoot` gives the hooks below it, and the one way they read the store:
   a selector through `useSyncExternalStore`, so a component re-renders only
   when the slice it reads changes. */

import type { ShapeRegistry } from '@drawsmith/core';
import type {
  CommandRegistry,
  DiagramStore,
  StoreState,
} from '@drawsmith/core/edit';
import type { FontSet } from '@drawsmith/core/font-set';
import type { IconSet, SceneTransform, Theme } from '@drawsmith/core/svg';
import {
  type Context,
  createContext,
  useContext,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { MarkStore } from '../diagram/marks';
import type { KeyBinding, Keymap, Platform } from '../editor/keys';
import type { Labels } from '../editor/labels';
import type { ConnectionRule } from '../editor/session/connection-rule';
import type { EditorParts } from '../editor/session/parts';
import type { EditorSlot } from './editor-slot';

/** An icon set a picker can offer, as passed to `EditorRoot`. */
export interface IconLibrary {
  /** A key for the set, unique among those given to one `EditorRoot`. */
  readonly id: string;
  /** What a picker shows for the set. Absent: the id. */
  readonly label?: string;
  /** The set, as `measure` and `<Diagram icons>` take it. */
  readonly set: IconSet;
  /** The icon names a picker offers, in order. Absent: the set's own
   *  `names()` when it has one (host sets from `@drawsmith/icons/iconify`
   *  do), else none. */
  readonly names?: readonly string[];
}

/** A command's keyboard shortcut, in the forms a control needs. */
export interface Shortcut {
  /** As bound, such as `Mod+D`. */
  readonly keys: string;
  /** What to show a person: `⌘D` on Apple platforms, `Ctrl+D` elsewhere. */
  readonly label: string;
  /** The value for `aria-keyshortcuts`: `Meta+D` or `Control+D`. */
  readonly aria: string;
}

/** Where a command's shortcut comes from: the binding in force for the
 *  command with these arguments (absent and `{}` are the same), or
 *  undefined when it has none. */
export type ShortcutLookup = (
  command: string,
  args?: unknown
) => Shortcut | undefined;

/** The keys in force under an `EditorRoot`. */
export interface KeymapValue {
  /** The bindings: the defaults, or what the host made of them. */
  readonly bindings: readonly KeyBinding[];
  /** The platform they are read for. */
  readonly platform: Platform;
  /** The function from a key event to what to do, for the session. */
  readonly keymap: Keymap;
}

/** What `EditorRoot` provides. */
export interface RootContextValue {
  readonly store: DiagramStore;
  readonly commands: CommandRegistry;
  readonly icons: readonly IconLibrary[];
  readonly keys: KeymapValue;
  readonly shortcut: ShortcutLookup;
  /** The sessions of the canvases inside. */
  readonly editors: EditorSlot;
  /** What the editor says. */
  readonly labels: Labels;
  /** The parts the root was given, which the canvases inside draw and
   *  edit with unless given their own. */
  readonly parts: EditorParts;
  /** The registry of the shapes the canvases draw with, when the host
   *  gave some. */
  readonly shapes: ShapeRegistry | undefined;
  /** The theme the canvases measure and draw with, when the host gave
   *  one. */
  readonly theme: Theme | undefined;
  /** The scene transform the canvases draw with, when the host gave one. */
  readonly transformScene: SceneTransform | undefined;
  /** The font set the canvases measure and draw with, when the host gave
   *  one. */
  readonly fontSet: FontSet | undefined;
  /** The connection rule the canvases ask, when the host gave one. */
  readonly connectionRule: ConnectionRule | undefined;
  /** The marks the canvases draw. */
  readonly marks: MarkStore;
}

/** The context `EditorRoot` fills. Exported for `EditorRoot` only; hosts read it through
 *  the hooks. */
export const RootContext: Context<RootContextValue | null> =
  createContext<RootContextValue | null>(null);

/** What `EditorRoot` provides, or a clear error naming the hook that asked. */
export function useRootContext(hook: string): RootContextValue {
  const value = useContext(RootContext);
  if (!value)
    throw new Error(
      `${hook} must be used inside <EditorRoot>: wrap the component that calls it in an EditorRoot.`
    );
  return value;
}

interface Cached<T> {
  state: StoreState;
  deps: readonly unknown[];
  value: T;
}

function sameDeps(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((d, i) => Object.is(d, b[i]));
}

/**
 * Reads `select(state)` from the store and re-renders only when it changes
 * by `equal`. `deps` are what `select` reads besides the state (an id, the
 * registry); a change in them selects again. The value is worked out at
 * most once per state and deps, and an equal value keeps the previous
 * object, so selectors may build new objects safely.
 */
export function useStoreSelector<T>(
  store: DiagramStore,
  select: (state: StoreState) => T,
  deps: readonly unknown[],
  equal: (a: T, b: T) => boolean = Object.is
): T {
  const cache = useRef<Cached<T> | null>(null);
  const getSnapshot = (): T => {
    const state = store.getState();
    const c = cache.current;
    if (c && c.state === state && sameDeps(c.deps, deps)) return c.value;
    const next = select(state);
    const value =
      c && sameDeps(c.deps, deps) && equal(c.value, next) ? c.value : next;
    cache.current = { state, deps, value };
    return value;
  };
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** True when two flat objects have the same keys with identical values. */
export function shallowEqual<T extends object>(a: T, b: T): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof T)[];
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every(k => Object.is(a[k], b[k]));
}
