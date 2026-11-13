/* EditorRoot: the store every editing hook below it reads. It draws nothing. */

import {
  coerceDoc,
  type DiagramDoc,
  type ShapeRegistry,
} from '@drawsmith/core';
import {
  type ChangeEvent,
  type CommandRegistry,
  createDiagramStore,
  type DiagramStore,
  defaultCommandRegistry,
  type IdFactory,
  type OpsEvent,
  type SelectionEvent,
} from '@drawsmith/core/edit';
import type { FontSet } from '@drawsmith/core/font-set';
import type { SceneTransform, Theme } from '@drawsmith/core/svg';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ariaKeys,
  createKeymap,
  DEFAULT_BINDINGS,
  detectPlatform,
  formatKeys,
  type KeyBinding,
  type Platform,
} from '../editor/keys';
import { type LabelsInput, mergeLabels } from '../editor/labels';
import {
  type IconLibrary,
  type KeymapValue,
  RootContext,
  type RootContextValue,
  type ShortcutLookup,
} from '../hooks/context';
import { createEditorSlot } from '../hooks/editor-slot';

/** Props of `EditorRoot`. */
export interface EditorRootProps {
  children?: ReactNode;
  /**
   * The document, held by the host: the editor shows it, and every change
   * is reported through `onOps` or `onChange` for the host to keep and pass
   * back. A document equal to the one shown changes nothing, so passing
   * back the result of each event is free and makes no undo step. Any
   * other document replaces the one shown, as a load: the history is
   * emptied and the selection cleared. It is read when the prop changes,
   * so a host that ignores a change and keeps passing the same object
   * leaves the change in place; to refuse one, pass the old document again
   * as a new object. Any JSON is read through `coerceDoc`.
   */
  doc?: unknown;
  /** The first document, when the editor holds it (no `doc`). Any JSON is
   *  read through `coerceDoc`. Absent: an empty document. Read once. */
  defaultDoc?: unknown;
  /** A store the host made, used instead of one of `EditorRoot`'s own. `doc`
   *  still applies to it; `defaultDoc`, `historyLimit` and `idFactory` do not. */
  store?: DiagramStore;
  /** Called whenever the document changes: by an edit, undo, redo or a
   *  load. */
  onChange?: (doc: DiagramDoc, event: ChangeEvent) => void;
  /** Called with every batch of ops applied. Applying each event's `ops`
   *  in order to a copy of the document keeps the copy equal to the
   *  editor's. */
  onOps?: (event: OpsEvent) => void;
  /** Called whenever the selection or the entered group changes. */
  onSelectionChange?: (event: SelectionEvent) => void;
  /** The commands `useCommand` and `useCommands` find by name. Absent:
   *  the default registry, the built-ins and whatever the host registered
   *  there. */
  commands?: CommandRegistry;
  /** The icon sets `useIcons` offers. */
  iconLibraries?: readonly IconLibrary[];
  /** Most undo steps kept. Absent: 100. Read once. */
  historyLimit?: number;
  /** Where commands get ids for new elements. Read once. */
  idFactory?: IdFactory;
  /** The editor's keys: a list of bindings that replaces the defaults, or a
   *  function from the defaults to the host's list (to add, remove or
   *  rebind with `addBinding`, `removeBinding`, `rebind`, `unbindKeys`).
   *  Pass a stable value: a new one each render rebuilds the keymap.
   *  Absent: `DEFAULT_BINDINGS`. */
  bindings?:
    | readonly KeyBinding[]
    | ((defaults: readonly KeyBinding[]) => readonly KeyBinding[]);
  /** Which keyboard to read and show the keys for. Absent: `other` on a
   *  server and while hydrating, so the markup matches, and then the
   *  browser's own, read once. */
  platform?: Platform;
  /** What the editor says, in the host's words: any part of the
   *  dictionary, the rest in English. Pass a stable value. */
  labels?: LabelsInput;
  /** The shapes the canvases inside draw with and `useShapes` offers.
   *  Absent: the default registry, with whatever the host registered
   *  there. */
  shapes?: ShapeRegistry;
  /** The theme the canvases inside measure and draw with, and the theme
   *  `useStyleDefaults` and exports read. Its sizes, weights and paddings
   *  decide where things go. `EditorRoot` draws nothing, so its colours
   *  reach the page through each `Canvas` (or the kit's `Editor`), scoped
   *  to it. Another theme draws each canvas's document again in it,
   *  keeping the selection, the history and the view. Absent: the default
   *  theme. */
  theme?: Theme;
  /** The host's own drawing, applied to every scene the canvases inside
   *  build, and so to the kit's SVG and PNG exports: see `SceneTransform`
   *  in `@drawsmith/core/svg`. Keep the same function between renders. */
  transformScene?: SceneTransform;
  /** The host's own fonts (`createFontSet` in `@drawsmith/core/font-set`),
   *  which the canvases inside measure and draw with, the kit's exports
   *  draw with, and `useFontFamilies` lists. Another set draws each
   *  canvas's document again, as another theme does. The page needs the
   *  set's `@font-face` rules (`fontFaceCss`). */
  fontSet?: FontSet;
}

const NO_ICONS: readonly IconLibrary[] = [];

// The platform never changes while a page is open, so nothing subscribes.
function noSubscription(): () => void {
  return () => {};
}
function browserPlatform(): Platform {
  return detectPlatform();
}
function serverPlatform(): Platform {
  return 'other';
}

/** The keys under an `EditorRoot`, and each command's shortcut from them. */
export function keymapFor(
  given: EditorRootProps['bindings'],
  platform: Platform
): { keys: KeymapValue; shortcut: ShortcutLookup } {
  const bindings =
    typeof given === 'function'
      ? given(DEFAULT_BINDINGS)
      : (given ?? DEFAULT_BINDINGS);
  const handler = createKeymap(bindings, { platform });
  const shortcut: ShortcutLookup = (command, args) => {
    const keys = handler.shortcut(command, args);
    return keys === undefined
      ? undefined
      : {
          keys,
          label: formatKeys(keys, { platform }),
          aria: ariaKeys(keys, { platform }),
        };
  };
  return { keys: { bindings, platform, keymap: handler }, shortcut };
}

/** True when two JSON values are equal. Elements a change did not touch
 *  are usually the same objects on both sides, so most of the walk is
 *  identity checks. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameJson(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(x).filter(k => x[k] !== undefined);
  if (keys.length !== Object.keys(y).filter(k => y[k] !== undefined).length)
    return false;
  return keys.every(k => sameJson(x[k], y[k]));
}

/**
 * Provides a store to the editing hooks inside it. Uncontrolled with
 * `defaultDoc` (it keeps the document), controlled with `doc` and `onOps`
 * or `onChange` (the host keeps it), or around a host's own `store`. Each
 * `EditorRoot` has its own store, so two on a page share nothing. On a server it
 * only makes the store with the first document; it subscribes to nothing
 * until it is mounted.
 */
export function EditorRoot(props: EditorRootProps): ReactNode {
  const {
    doc,
    store: given,
    commands,
    iconLibraries,
    bindings,
    shapes,
    theme,
    transformScene,
    fontSet,
  } = props;
  const [editors] = useState(createEditorSlot);
  const labels = useMemo(() => mergeLabels(props.labels), [props.labels]);
  const own = useRef<DiagramStore | null>(null);
  // The `doc` the store last took, so the same prop is not compared again.
  const synced = useRef<unknown>(undefined);
  if (!given && !own.current) {
    const first = doc ?? props.defaultDoc;
    own.current = createDiagramStore({
      ...(first === undefined ? {} : { doc: coerceDoc(first).doc }),
      ...(props.historyLimit === undefined
        ? {}
        : { historyLimit: props.historyLimit }),
      ...(props.idFactory === undefined ? {} : { idFactory: props.idFactory }),
    });
    synced.current = doc;
  }
  const store = given ?? (own.current as DiagramStore);

  // A controlled document the host changed is loaded before the browser
  // paints, so nothing shows the old one. One equal to the store's is the
  // host passing back what the store reported, and changes nothing.
  useLayoutEffect(() => {
    if (doc === undefined || doc === synced.current) return;
    synced.current = doc;
    const current = store.getState().doc;
    if (!sameJson(doc, current)) store.load(coerceDoc(doc).doc);
  }, [doc, store]);

  // The latest callbacks, so a new function each render does not
  // resubscribe.
  const handlers = useRef(props);
  useLayoutEffect(() => {
    handlers.current = props;
  });
  useEffect(() => {
    const off = [
      store.onOps(event => handlers.current.onOps?.(event)),
      store.onChange(event => handlers.current.onChange?.(event.doc, event)),
      store.onSelectionChange(event =>
        handlers.current.onSelectionChange?.(event)
      ),
    ];
    return () => {
      for (const stop of off) stop();
    };
  }, [store]);

  // A server renders `other`, and so does hydration, so the markup always
  // matches; React then renders again with the browser's platform. An EditorRoot
  // rendered only in the browser reads its platform on the first render.
  const detected = useSyncExternalStore(
    noSubscription,
    browserPlatform,
    serverPlatform
  );
  const platform = props.platform ?? detected;
  const keys = useMemo(
    () => keymapFor(bindings, platform),
    [bindings, platform]
  );

  const value = useMemo<RootContextValue>(
    () => ({
      store,
      commands: commands ?? defaultCommandRegistry,
      icons: iconLibraries ?? NO_ICONS,
      ...keys,
      editors,
      labels,
      shapes,
      theme,
      transformScene,
      fontSet,
    }),
    [
      store,
      commands,
      iconLibraries,
      keys,
      editors,
      labels,
      shapes,
      theme,
      transformScene,
      fontSet,
    ]
  );
  return (
    <RootContext.Provider value={value}>{props.children}</RootContext.Provider>
  );
}
