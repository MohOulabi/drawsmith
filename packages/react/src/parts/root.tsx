/* EditorRoot: the store every editing hook below it reads. It draws nothing. */

import { coerceDoc, type DiagramDoc, shapeRegistry } from '@drawsmith/core';
import {
  type ChangeEvent,
  commandRegistry,
  createDiagramStore,
  type DiagramStore,
  type EditPolicy,
  type IdFactory,
  type OpsEvent,
  type SelectionEvent,
  sameDefaultLayout,
} from '@drawsmith/core/edit';
import {
  ariaKeys,
  createKeymap,
  DEFAULT_BINDINGS,
  detectPlatform,
  type EditorBaseOptions,
  formatKeys,
  type KeyBinding,
  type LabelsInput,
  mergeLabels,
  type Platform,
} from '@drawsmith/dom/edit';
import { createMarks, isMarkStore, type MarkStore } from '@drawsmith/react';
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
  type KeymapValue,
  RootContext,
  type RootContextValue,
  type ShortcutLookup,
} from '../hooks/context';
import { createEditorSlot } from '../hooks/editor-slot';
import { givesPolicy, usePolicy, useStorePolicy } from './policy';

/**
 * Props of `EditorRoot`: the options every editing consumer takes (see
 * `EditorBaseOptions`), which the canvases inside draw and edit with unless
 * they are given their own, and the store's. `shapes` is also what
 * `useShapes` offers, `theme` what `useStyleDefaults` and exports read,
 * `fontSet` what `useFontFamilies` lists, `commands` what `useCommand`
 * finds by name after the built-ins, and `marks` the root's marks, which
 * `useMarks` changes without rendering anything but the marked elements.
 * Another list of shapes or layouts, other icons, rules or commands, or
 * another theme, font set or scene transform reach each canvas's session
 * in place, keeping the selection, the history and the view. What a
 * person may do (see `EditPolicy`: `abilities`, `readOnly`, `canConnect`)
 * is written into the store, which holds it for every canvas, hook and
 * control inside, and a change reaches them in place; given none, the
 * store's own stands. A new `canConnect` each render is fine: the one
 * given last is asked.
 */
export interface EditorRootProps extends EditorBaseOptions, EditPolicy {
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
   *  load, or by the canvas writing the places it drew what the document
   *  left without one (all of a document opened with none, or a node an
   *  edit added without one), whose `event.source` is `layout`. To save,
   *  skip `layout`: the document means the same, and the next change
   *  carries the places, so opening a document never writes it. */
  onChange?: (doc: DiagramDoc, event: ChangeEvent) => void;
  /** Called with every batch of ops applied, the canvas's own placing
   *  included. Applying each event's `ops` in order to
   *  a copy of the document keeps the copy equal to the editor's. */
  onOps?: (event: OpsEvent) => void;
  /** Called whenever the selection or the entered group changes. */
  onSelectionChange?: (event: SelectionEvent) => void;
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
}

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

/** Every part an editing consumer takes, as the root was given them:
 *  a key missing here fails to compile. Marks are the root's own. */
const PART_KEYS = Object.keys({
  theme: true,
  fontSet: true,
  icons: true,
  shapes: true,
  layouts: true,
  defaultLayout: true,
  transformScene: true,
  nodeSize: true,
  stackLeaves: true,
  rules: true,
  commands: true,
  extensions: true,
  snapping: true,
  clipboard: true,
} satisfies Record<Exclude<keyof EditorBaseOptions, 'marks'>, true>) as Exclude<
  keyof EditorBaseOptions,
  'marks'
>[];

/** The options the root was given, as one object that stays the same until
 *  one of them changes. */
function useBaseOptions(props: EditorRootProps): EditorBaseOptions {
  const kept = useRef<EditorBaseOptions>({});
  const before = kept.current;
  // A default layout or a choice about snapping written in place says the
  // same on every render.
  const changed = (k: (typeof PART_KEYS)[number]) =>
    k === 'defaultLayout'
      ? !sameDefaultLayout(props[k], before[k])
      : k === 'snapping'
        ? !sameJson(props[k], before[k])
        : props[k] !== before[k];
  if (PART_KEYS.some(changed)) {
    const out: Record<string, unknown> = {};
    for (const k of PART_KEYS) if (props[k] !== undefined) out[k] = props[k];
    kept.current = out as EditorBaseOptions;
  }
  return kept.current;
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
  const { doc, store: given, bindings } = props;
  const { theme, transformScene, fontSet } = props;
  const base = useBaseOptions(props);
  const [editors] = useState(createEditorSlot);
  const [ownMarks] = useState(() => createMarks());
  const givenMarks = props.marks;
  const marks: MarkStore =
    givenMarks && isMarkStore(givenMarks) ? givenMarks : ownMarks;
  useLayoutEffect(() => {
    if (givenMarks && !isMarkStore(givenMarks)) ownMarks.set(givenMarks);
  }, [ownMarks, givenMarks]);
  const policy = usePolicy(props);
  const givenPolicy = givesPolicy(props);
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
      ...policy,
    });
    synced.current = doc;
  }
  const store = given ?? (own.current as DiagramStore);
  useStorePolicy(store, policy, givenPolicy);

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
      commands: commandRegistry(base.commands),
      ...keys,
      editors,
      labels,
      base,
      shapes: base.shapes ? shapeRegistry(base.shapes) : undefined,
      theme,
      transformScene,
      fontSet,
      marks,
    }),
    [store, keys, editors, labels, base, theme, transformScene, fontSet, marks]
  );
  return (
    <RootContext.Provider value={value}>{props.children}</RootContext.Provider>
  );
}
