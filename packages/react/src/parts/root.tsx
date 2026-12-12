/* EditorRoot: the store every editing hook below it reads. It draws nothing. */

import {
  coerceDoc,
  type DiagramDoc,
  type Kind,
  type ShapeDefinition,
  type ShapeRegistry,
  shapeRegistry,
  shapesWithKinds,
} from '@drawsmith/core';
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
  defaultBindings,
  detectPlatform,
  type EditorBaseOptions,
  type EditorSession,
  formatKeys,
  type KeyBinding,
  kindBindings,
  type LabelsInput,
  mergeLabels,
  type Platform,
  withKinds,
} from '@drawsmith/dom/edit';
import type { StreamExtend } from '@drawsmith/dom/stream';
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
import type { ExportMade } from '../hooks/use-export';
import { givesPolicy, usePolicy, useStorePolicy } from './policy';
import { createRootStreaming, type StreamingEndInfo } from './stream';

/** How many documents the root keeps of those it reported since it last
 *  took a `doc`, to tell a host passing one back late from a load. */
const REPORTED = 32;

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
 * person may do (see `EditPolicy`: `abilities`, `readOnly`, `canConnect`),
 * where things may move (`onMove` on every drag, arrow key and move), how
 * they may be sized (`onResize` on every handle drag, sizing key and
 * resize), and
 * what may come in and go out (`onImport` on every paste and import,
 * `onExport` on every copy, cut and export), is written into the store,
 * which holds it for every canvas, hook and control inside, and a change
 * reaches them in place; given none, the store's own stands. A new
 * `canConnect`, `onImport`, `onExport`, `onMove` or `onResize` each render is fine: the one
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
  /** Called after a file leaves the editor, downloaded or copied from an
   *  export dialog (`useExport`'s `exported`), with the exporter's id,
   *  the choices and inputs it was given, the scope and what it made.
   *  Never called for a preview, a refusal or a failure. The clipboard's
   *  copy and cut are not exports and do not call it. */
  onExported?: (event: ExportMade) => void;
  /** Most undo steps kept. Absent: 100. Read once. */
  historyLimit?: number;
  /** Where commands get ids for new elements. Read once. */
  idFactory?: IdFactory;
  /** The editor's keys: a list of bindings that replaces the defaults, or a
   *  function from the defaults to the host's list (to add, remove or
   *  rebind with `addBinding`, `removeBinding`, `rebind`, `unbindKeys`).
   *  Pass a stable value: a new one each render rebuilds the keymap.
   *  Absent: `DEFAULT_BINDINGS`. The keys the `kinds` given bring
   *  (`kindBindings`) are joined in: after the defaults, where a function
   *  is handed them too, and before a list, whose bindings for the same
   *  chord win. */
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
  /**
   * The answer that is arriving, as a model writes it: all the Mermaid
   * text there is so far, or the document so far, each time there is
   * more. It is read only while `streaming` is true, and written into the
   * document as one undo step beneath the person's own while they go on
   * editing. Absent, empty or blank means nothing new: it never ends or
   * empties a writing. `null` says the answer was stopped or failed: the
   * writing ends where it is, and an unfinished last line stays out.
   */
  source?: string | DiagramDoc | null;
  /** An answer is arriving. Turning false ends the writing as complete,
   *  reading its last line too. A new answer needs one render with it
   *  false. Absent: false. */
  streaming?: boolean;
  /** A reader of the host's own for `source` in place of Mermaid, such as
   *  a kind's `read`: given all the text there is each time, with
   *  `streaming` true until it is complete. It must give the same element
   *  the same id on every call. Read when a writing opens. */
  read?: Kind['read'];
  /** What happens when a writing ends as complete: `fresh` lays out once
   *  more what it wrote that nobody placed, as a set round everything
   *  else, and those boxes glide there once; `keep` leaves them where they
   *  grew. A stopped writing is never laid out again. Inside a mind map
   *  the end is always fresh, since its rule places every topic. Read
   *  when a writing opens. Absent: `fresh`. */
  settle?: 'fresh' | 'keep';
  /** The host sent the diagram on the canvas and asked for more: what the
   *  answer repeats of what was on the canvas when `streaming` turned true
   *  refers to it and is never changed, and only the rest is added, joined
   *  to what is there. Send the diagram as it is when the request goes,
   *  and pass `{ names }` with the names `toMermaid` gave with that text,
   *  so ids it renamed are known. A new message goes after the one before
   *  it, and a new topic under its parent. Timelines, journeys and kanban
   *  boards are not matched, and land beside with the warning
   *  `extend-not-matched`. Read when a writing opens. Absent or false: a
   *  second answer is a diagram of its own, beside what is there. */
  extend?: boolean | StreamExtend;
  /** Called once when a writing ends, with the document and how it
   *  ended. Not called when the root leaves the page. */
  onStreamingEnd?: (doc: DiagramDoc, info: StreamingEndInfo) => void;
  /** Called when the action `stopStreaming` ran, before the writing ends,
   *  so the host can end its request. */
  onStopStreaming?: () => void;
}

// The platform never changes while a page is open, so nothing subscribes.
/** The registry of a host's shapes with those its kinds bring, or
 *  undefined when there are none. */
function shapesOf(
  shapes: readonly ShapeDefinition[] | undefined,
  kinds: readonly Kind[] | undefined
): ShapeRegistry | undefined {
  const list = shapesWithKinds(shapes, kinds);
  return list ? shapeRegistry(list) : undefined;
}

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
  platform: Platform,
  kinds?: EditorRootProps['kinds']
): { keys: KeymapValue; shortcut: ShortcutLookup } {
  // The keys the kinds bring come after the defaults, which they win over
  // in their own kind, and before a host's own list, which wins over them.
  const own = kindBindings(kinds);
  const defaults = defaultBindings(kinds);
  const bindings =
    typeof given === 'function'
      ? given(defaults)
      : given
        ? own.length
          ? [...own, ...given]
          : given
        : defaults;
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
  kinds: true,
  defaultLayout: true,
  transformScene: true,
  nodeSize: true,
  stackLeavesOver: true,
  rules: true,
  commands: true,
  extensions: true,
  snapping: true,
  feel: true,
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
  // A default layout, a choice about snapping or a feel written in place
  // says the same on every render.
  const changed = (k: (typeof PART_KEYS)[number]) =>
    k === 'defaultLayout'
      ? !sameDefaultLayout(props[k], before[k])
      : k === 'snapping' || k === 'feel'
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
  // The kinds' own words lie under the host's, so every part reads one
  // dictionary.
  const labels = useMemo(
    () => withKinds(mergeLabels(props.labels), base.kinds),
    [props.labels, base.kinds]
  );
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

  // The documents reported since the last `doc` taken, newest last.
  const reported = useRef<DiagramDoc[]>([]);
  // A controlled document the host changed is loaded before the browser
  // paints, so nothing shows the old one. One equal to the store's, or to
  // one the store reported since the last `doc` taken, is the host
  // passing back what it was told, perhaps a render or more late, and
  // changes nothing. Any other is a load, a revert to an older one
  // included.
  useLayoutEffect(() => {
    if (doc === undefined || doc === synced.current) return;
    synced.current = doc;
    const told = reported.current;
    reported.current = [];
    const current = store.getState().doc;
    if (sameJson(doc, current)) return;
    if (told.some(d => d === doc || sameJson(doc, d))) return;
    store.load(coerceDoc(doc).doc);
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
      store.onChange(event => {
        if (handlers.current.doc !== undefined) {
          const list = reported.current;
          list.push(event.doc);
          if (list.length > REPORTED) list.shift();
        }
        handlers.current.onChange?.(event.doc, event);
      }),
      store.onSelectionChange(event =>
        handlers.current.onSelectionChange?.(event)
      ),
    ];
    return () => {
      for (const stop of off) stop();
    };
  }, [store]);

  // Text that arrives: the props of each committed render. The writing
  // goes to the first canvas's session, waiting for one; the root leaving
  // the page ends it with nothing called, so React's strict mode, which
  // mounts twice, opens a clean writing the second time.
  const storeNow = useRef(store);
  storeNow.current = store;
  const [streams] = useState(() =>
    createRootStreaming(
      () => storeNow.current,
      editors,
      () => handlers.current
    )
  );
  useLayoutEffect(() => () => streams.detach(), [streams]);
  // A key bound to `{ type: 'stopStreaming' }` in any canvas stops the
  // writing as the action does, calling `onStopStreaming` first.
  useEffect(() => {
    const heard = new Map<EditorSession, () => void>();
    const sync = () => {
      const now = editors.joined();
      for (const [session, off] of heard)
        if (!now.includes(session)) {
          off();
          heard.delete(session);
        }
      for (const session of now)
        if (!heard.has(session))
          heard.set(
            session,
            session.onAction('stopStreaming', () => streams.stop())
          );
    };
    sync();
    const off = editors.subscribe(sync);
    return () => {
      off();
      for (const stop of heard.values()) stop();
    };
  }, [editors, streams]);
  // A file that left, told to the host's latest `onExported`.
  const [exported] = useState(
    () => (made: ExportMade) => handlers.current.onExported?.(made)
  );
  const { source, streaming = false, read, settle, extend } = props;
  useLayoutEffect(() => {
    streams.update({ source, streaming, read, settle, extend });
  }, [streams, source, streaming, read, settle, extend]);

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
    () => keymapFor(bindings, platform, base.kinds),
    [bindings, platform, base.kinds]
  );

  const value = useMemo<RootContextValue>(
    () => ({
      store,
      commands: commandRegistry(base.commands, base.kinds),
      ...keys,
      editors,
      labels,
      base,
      shapes: shapesOf(base.shapes, base.kinds),
      theme,
      transformScene,
      fontSet,
      marks,
      streaming: streams,
      exported,
    }),
    [
      store,
      keys,
      editors,
      labels,
      base,
      theme,
      transformScene,
      fontSet,
      marks,
      streams,
      exported,
    ]
  );
  return (
    <RootContext.Provider value={value}>{props.children}</RootContext.Provider>
  );
}
