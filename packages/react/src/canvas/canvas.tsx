// The editing canvas: an editing session drawn with React. The session
// owns the document's picture, the pointer, the keys and the view; this
// component only hosts its element, draws the scene and the overlay it
// hands out, and applies the view as a transform without rendering.

import type { ShowingOptions } from '@drawsmith/core';
import { backdropIds } from '@drawsmith/core/document';
import type { DiagramStore, EditPolicy } from '@drawsmith/core/edit';
import type { Scene } from '@drawsmith/core/svg';
import type { Viewport } from '@drawsmith/dom';
import {
  type ClipboardResult,
  type ContextMenuRequest,
  createEditor,
  DEFAULT_LABELS,
  type EditorAction,
  type EditorBaseOptions,
  type EditorOptions,
  type EditorSession,
  type KeyInput,
  type LabelsInput,
  mergeLabels,
  type OverlayName,
  type OverlayOptions,
  withKinds,
} from '@drawsmith/dom/edit';
import {
  CULL_ABOVE,
  createMarks,
  FAR_STYLE,
  FarItems,
  type FarLevel,
  type FarSizes,
  type FarWant,
  farLevel,
  farNear,
  farSizes,
  isMarkStore,
  MarkContext,
  MarkedGroup,
  type MarkStore,
  type RenderEdgeLabel,
  type RenderEndLabel,
  type RenderFrameTitle,
  type RenderNode,
  SCENE_STYLE,
  SceneItems,
  useColorModeAttribute,
  useFarDrawing,
  usePaintScope,
} from '@drawsmith/react';
import {
  ContentLayer,
  type ContentOutput,
  placeContent,
  resolveContent,
} from '@drawsmith/react/internal/content';
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { RootContext } from '../hooks/context';
import { givesPolicy, usePolicy, useStorePolicy } from '../parts/policy';
import { startGlide } from './glide';
import { GridLayer, placeGrid, useGrid } from './grid';
import { CanvasItems, type DrawnArea, inArea, planArea } from './items';
import { OverlayLayer } from './overlay';
import {
  createOverlaySettings,
  OVERLAY_COMPONENTS,
  type OverlayComponents,
  OverlaySettingsContext,
  offOverlays,
} from './overlays';
import { TextFieldLayer } from './text-field';
import { useThemeScope } from './theme-scope';

/** What a host can do to a canvas's view, through `ref`. */
export interface CanvasHandle {
  /** Shows the whole diagram, never larger than its natural size. */
  fit(): void;
  zoomIn(): void;
  zoomOut(): void;
  /** Zooms about the centre; 1 is the natural size. */
  zoomTo(zoom: number): void;
  /** The editing session, for hosts that drive it directly; null before
   *  the canvas is in the page. */
  getSession(): EditorSession | null;
  /** Gives the canvas keyboard focus. */
  focus(): void;
}

/**
 * Props of `Canvas`: the options every editing consumer takes (see
 * `EditorBaseOptions`; absent, each is the `EditorRoot`'s), its colours (see
 * `ShowingOptions`; absent, `page`), and its own. A changed theme, font
 * set, scene transform, list of shapes, layouts, rules, commands or
 * extensions, or other icons reaches the session in hand (`setTheme`,
 * `setFontSet`, `setSceneTransform`, `setDefinitions`), keeping the
 * selection, the history and the view; it never starts a new one, and
 * neither does another `snapping` (`setSnapping`) or `feel` (`setFeel`),
 * each compared by what it says, so it may be written in place.
 * `nodeSize` is read whenever a node is measured and `stackLeavesOver` at each
 * layout. A theme's colours are given to the
 * canvas, scoped to it, in the mode `colors` says (or for `page`, the
 * mode the page sets on an ancestor). What a person may do (see
 * `EditPolicy`) is written into the canvas's store when it is given, and
 * a change reaches the session in place; inside an `EditorRoot`, give it
 * to the root, which holds the store every canvas inside shares.
 */
export interface CanvasProps
  extends EditorBaseOptions,
    ShowingOptions,
    EditPolicy {
  /** The document to edit, with its selection and history. Absent: the
   *  store of the `EditorRoot` the canvas is inside. */
  store?: DiagramStore;
  /** Classes for the root element, which fills the box the host gives it.
   *  Give it a height here or in `style`; without one it is 480 pixels
   *  tall, and as a flex item it keeps that height unless also given
   *  `min-height: 0`, as any flex item keeps its content's height. */
  className?: string;
  style?: CSSProperties;
  /** The accessible name. Default: the `canvas` label, `Diagram
   *  editor`. */
  title?: string;
  /** Told what each copy, cut and paste did (`3 nodes pasted`, a Mermaid
   *  type that cannot be drawn), for the host to say so. */
  onClipboard?: (result: ClipboardResult) => void;
  ref?: Ref<CanvasHandle>;
  /** Told the view (pan and zoom) whenever it changes, at most once a
   *  frame. */
  onViewportChange?: (view: Viewport) => void;
  /** For a canvas set in a page that scrolls: the wheel and a swipe over
   *  it scroll the page until it is pressed, and Escape or a press outside
   *  gives the page its scroll back (see `EditorOptions.pressToPan`). Read
   *  when the canvas starts. Default false. */
  pressToPan?: boolean;
  /** The least size, in pixels on screen, of a node's label in the first
   *  view: a diagram that fitted whole would draw its labels smaller opens
   *  at that size from its top and its reading start, and the person pans
   *  to the rest (see `EditorOptions.readableFit`). Read when the canvas
   *  starts. Default none: the first view shows the whole diagram. */
  readableFit?: number;
  /** An end of a line dragged onto the end of another line lands on the
   *  same point, so like lines merge (see `EditorOptions.mergeOnDrop`).
   *  Read when the canvas starts. Default false. */
  mergeOnDrop?: boolean;
  /** Told of each context menu asked for: a right click, the ContextMenu
   *  key or Shift+F10. While it is given (or `useContextMenu` is in use)
   *  the browser's own menu stays shut over the canvas. */
  onContextMenu?: (request: ContextMenuRequest) => void;
  /** What the editor says, over the `EditorRoot`'s labels (or the English
   *  defaults outside an `EditorRoot`): any part of the dictionary. */
  labels?: LabelsInput;
  /** Draws nodes with the host's own React content, as `Diagram` does,
   *  told whether each is selected or hovered. A press on content selects
   *  and drags its node; elements marked `data-drawsmith-own-input` take their
   *  own pointer and keys instead. A node whose label the content replaces
   *  has no text field: a double click, Enter, F2 or typing leaves it
   *  alone (return `{ content, under: 'all' }` to keep the label drawn and
   *  editable). Exports draw such nodes as if it were not given. */
  renderNode?: RenderNode;
  /** Draws edges' middle labels with the host's own React content, as
   *  `renderNode` draws nodes. */
  renderEdgeLabel?: RenderEdgeLabel;
  /** Draws edges' end labels with the host's own React content, told
   *  which end, as `renderEdgeLabel` draws middle labels. */
  renderEndLabel?: RenderEndLabel;
  /** Draws frames' titles with the host's own React content, as
   *  `renderNode` draws nodes. A title the content replaces has no text
   *  field, as a node's label has none. */
  renderFrameTitle?: RenderFrameTitle;
  /** Changes to what the canvas draws over the diagram, each an overlay
   *  component: `<Canvas.ConnectPoints>` with a function draws each point
   *  the host's way, `<Canvas.Regions show={false} />` removes the
   *  regions' marks, `<Canvas.Guides className='mine' />` adds a class.
   *  Whatever is not named is drawn as it always is, and with no
   *  children so is everything. They may sit anywhere inside, in any
   *  order: the order things are painted in is the canvas's. Any other
   *  element is drawn over the canvas, after everything of its own. */
  children?: ReactNode;
}

const ZOOM_STEP = 1.25;
/** Leaves the scene's background out of a canvas showing the grid. */
const GRID_STYLE =
  '.drawsmith-diagram[data-drawsmith-grid] [data-drawsmith-part=background]{display:none}';

const HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

function transformOf(v: Viewport): string {
  return `translate(${v.x} ${v.y}) scale(${v.zoom})`;
}

/** The colour of a scene's background, which the canvas takes while the
 *  grid is shown. */
function backgroundOf(scene: Scene | null): string | undefined {
  const el = scene?.items.find(i => i.part === 'background')?.elements[0];
  return el && 'fill' in el && typeof el.fill === 'string'
    ? el.fill
    : undefined;
}

/** Where the canvas gets its store: its own prop, else the `EditorRoot` it is
 *  inside. */
function useCanvasStore(props: CanvasProps): DiagramStore {
  const root = useContext(RootContext);
  const store = props.store ?? root?.store;
  if (!store)
    throw new Error(
      'Canvas needs a store: put it inside <EditorRoot>, or pass it one as `store`.'
    );
  return store;
}

const NOTHING = (): (() => void) => () => {};

/**
 * The root's own height when its host gives it none, as a style sheet in
 * the canvas's own markup, so a server's markup has it and no script
 * changes it. Every child is placed over the root, so without this a
 * canvas given no height would be 0 pixels high.
 *
 * Where the browser knows `contain-intrinsic-height`, size containment
 * takes the root's height from it alone, never from what the root holds.
 * Where it does not (Safari before 17), size containment would leave the
 * root 0 pixels high, so the root is not contained and an empty block of
 * 480 pixels stands in its flow instead. Either way the height is used
 * only while the root's own height is `auto`: a height the host gives, a
 * box that stretches it, or `top` and `bottom` both set, win over it; a
 * min-height above it wins and one below it is already met. The rules
 * are inside `:where`, so any rule of the host's wins over them. In a box
 * with no size (a hidden tab, a closed dialog) the canvas has none
 * either.
 */
const UNSIZED_CSS =
  '@supports (contain-intrinsic-height:1px){:where(.drawsmith-canvas){contain:size;contain-intrinsic-height:480px}}' +
  '@supports not (contain-intrinsic-height:1px){:where(.drawsmith-canvas)::before{content:"";display:block;height:480px}}';

/** No elements: what a host's content is drawn for from far away. */
const NONE: ReadonlySet<string> = new Set();

/**
 * Edits a document in a store: select, move, delete, undo and redo, with
 * pan and zoom. The store is the source of truth; the canvas shows it and
 * turns the pointer and keys into store calls (see `createEditor`).
 *
 *   <EditorRoot defaultDoc={doc}>
 *     <Canvas style={{ height: 600 }} />
 *   </EditorRoot>
 *
 * or, with a store of the host's own, `<Canvas store={store} />`.
 *
 * It fills the box the host gives it (480 pixels tall when the host gives
 * it no height) and needs `@drawsmith/core/theme.css`
 * and `@drawsmith/core/fonts.css`. The canvas is one tab stop; while it has
 * focus its keys are its own, so two canvases on a page never both react.
 * The selection is announced in a polite status region.
 *
 * Rendered on a server, as a client component of a Next.js page is, it
 * draws nothing: the session that lays out and draws the document starts
 * in the browser. The server's markup is the empty canvas at the size it
 * will have, with `data-drawsmith-status="loading"`, which hydrates with
 * no warning and draws once the session has its first picture. A page
 * that must show the diagram before any script runs draws it with
 * `ServerDiagram`.
 */
function CanvasRoot(props: CanvasProps): ReactElement {
  const { colors, className, style, title, ref } = props;
  const store = useCanvasStore(props);
  const root = useContext(RootContext);
  const inRoot = root !== null;
  // The host's definitions: the canvas's own, else the root's.
  const own = root?.base;
  const icons = props.icons ?? own?.icons;
  const shapes = props.shapes ?? own?.shapes;
  const layouts = props.layouts ?? own?.layouts;
  const defaultLayout = props.defaultLayout ?? own?.defaultLayout;
  const kinds = props.kinds ?? own?.kinds;
  const rules = props.rules ?? own?.rules;
  const commands = props.commands ?? own?.commands;
  const partsNow = useRef({
    icons,
    shapes,
    layouts,
    defaultLayout,
    kinds,
    rules,
    commands,
  });
  partsNow.current = {
    icons,
    shapes,
    layouts,
    defaultLayout,
    kinds,
    rules,
    commands,
  };
  const extensions = props.extensions ?? own?.extensions;
  const extensionsNow = useRef(extensions);
  extensionsNow.current = extensions;
  // Compared by what it says, so an object written in place, new on every
  // render, is given to the session once.
  const snapping = props.snapping ?? own?.snapping;
  const snappingNow = useRef(snapping);
  snappingNow.current = snapping;
  const snappingSays = JSON.stringify(snapping);
  const feel = props.feel ?? own?.feel;
  const feelNow = useRef(feel);
  feelNow.current = feel;
  const feelSays = JSON.stringify(feel);
  const keys = useRef(root?.keys.keymap);
  keys.current = root?.keys.keymap;
  const onClipboard = useRef(props.onClipboard);
  onClipboard.current = props.onClipboard;
  const onView = useRef(props.onViewportChange);
  onView.current = props.onViewportChange;
  const onMenu = useRef(props.onContextMenu);
  onMenu.current = props.onContextMenu;
  const listensForMenu = props.onContextMenu !== undefined;
  const theme = props.theme ?? root?.theme;
  const themeNow = useRef(theme);
  themeNow.current = theme;
  const transform = props.transformScene ?? root?.transformScene;
  const transformNow = useRef(transform);
  transformNow.current = transform;
  const fontSet = props.fontSet ?? root?.fontSet;
  const fontSetNow = useRef(fontSet);
  fontSetNow.current = fontSet;
  const scope = useThemeScope(theme, fontSet, colors);
  const policy = usePolicy(props);
  useStorePolicy(store, policy, givesPolicy(props));
  const [ownMarks] = useState<MarkStore>(() => createMarks());
  const givenMarks = props.marks;
  const marks: MarkStore =
    givenMarks && isMarkStore(givenMarks)
      ? givenMarks
      : (root?.marks ?? ownMarks);
  const editors = root?.editors;
  const labels = useMemo(
    () =>
      withKinds(
        mergeLabels(props.labels, root?.labels ?? DEFAULT_LABELS),
        kinds
      ),
    [props.labels, root?.labels, kinds]
  );
  const labelsNow = useRef(labels);
  labelsNow.current = labels;
  const colorMode = useColorModeAttribute(colors);
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const itemsRef = useRef<SVGGElement>(null);
  const gridRef = useRef<SVGGElement>(null);
  const grid = useGrid(store);
  const gridNow = useRef(grid);
  gridNow.current = grid;
  const gridId = useId();
  const paintScope = usePaintScope();
  /** The last glide started, so each runs once. */
  const glided = useRef(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const overRef = useRef<SVGGElement>(null);
  const nodeSize = useRef(props.nodeSize ?? own?.nodeSize);
  nodeSize.current = props.nodeSize ?? own?.nodeSize;
  const stackLeavesOver = useRef(props.stackLeavesOver ?? own?.stackLeavesOver);
  stackLeavesOver.current = props.stackLeavesOver ?? own?.stackLeavesOver;
  // Read when the session starts: a later value does not start it again.
  const pressToPanAtStart = useRef(props.pressToPan === true);
  const readableAtStart = useRef(props.readableFit);
  const mergeAtStart = useRef(props.mergeOnDrop === true);
  const clipboard = props.clipboard ?? own?.clipboard;
  const clipboardNow = useRef(clipboard);
  clipboardNow.current = clipboard;
  // What the overlay components inside said: read again when one of
  // them says something else.
  const [settings] = useState(createOverlaySettings);
  const looks = useSyncExternalStore(
    settings.subscribe,
    settings.get,
    settings.get
  );
  const off = offOverlays(looks);
  const offNow = useRef(off);
  offNow.current = off;
  const contentMemory = useRef<unknown>(null);
  const content = useRef<ContentOutput | null>(null);
  const [editor, setEditor] = useState<EditorSession | null>(null);
  /** What part of a large diagram is drawn; null: all of it. */
  const [area, setArea] = useState<DrawnArea>(null);
  const areaRef = useRef<DrawnArea>(null);
  /** How much is drawn for the zoom (see the viewer's far.ts): set on the
   *  svg as the view moves, and told to React only when it changes or the
   *  merged drawing is first wanted or let go. */
  const [far, setFar] = useState<{ level: FarLevel; want: FarWant }>({
    level: 0,
    want: 'off',
  });

  // One session per store and element; StrictMode creates and destroys a
  // first one, which lets go of everything it took.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Inside an `EditorRoot` the keys and commands are the ones it was given. The
    // session keeps one function for its life, which reads the keymap in
    // force, so a host changing a binding does not start the session again.
    const keymap: EditorOptions['keymap'] = inRoot
      ? Object.assign(
          (e: KeyInput): EditorAction | null => keys.current?.(e) ?? null,
          { find: (e: KeyInput): unknown => keys.current?.find(e) }
        )
      : undefined;
    // The theme and the transform in force when the session starts; later
    // ones are given to it below, so they never start it again.
    const startTheme = themeNow.current;
    const startTransform = transformNow.current;
    const startFontSet = fontSetNow.current;
    const startParts = partsNow.current;
    const startExtensions = extensionsNow.current;
    const pressToPan = pressToPanAtStart.current;
    const ed = createEditor(svg, {
      store,
      labels: labelsNow.current,
      ...startParts,
      ...(startExtensions ? { extensions: startExtensions } : {}),
      snapping: snappingNow.current,
      ...(feelNow.current ? { feel: feelNow.current } : {}),
      ...(startTheme ? { theme: startTheme } : {}),
      ...(startTransform ? { transformScene: startTransform } : {}),
      ...(startFontSet ? { fontSet: startFontSet } : {}),
      marks,
      ...(keymap ? { keymap } : {}),
      onClipboard: result => onClipboard.current?.(result),
      ...(clipboardNow.current === false ? { clipboard: false } : {}),
      ...(pressToPan ? { pressToPan } : {}),
      ...(readableAtStart.current !== undefined
        ? { readableFit: readableAtStart.current }
        : {}),
      ...(mergeAtStart.current ? { mergeOnDrop: true } : {}),
      ...(offNow.current ? { overlays: overlaysOf(offNow.current) } : {}),
      nodeSize: node => nodeSize.current?.(node),
      get stackLeavesOver() {
        return stackLeavesOver.current;
      },
      // Asked with the session's own document, which may hold a node the
      // content layer has not been given yet, such as one just added.
      textEditable: id =>
        content.current?.labelShown(id, {
          doc: store.getState().doc,
          geometry: ed.getGeometry(),
        }) !== false,
    });
    // A large diagram keeps only what is near the view in the page: the
    // view is checked as it moves, without rendering, and what is drawn
    // is replaced only when the view nears its edge.
    let level: FarLevel | null = null;
    let wanted: FarWant = 'off';
    let sizes: FarSizes | null = null;
    let sizedFor: unknown = null;
    const leveled = (zoom: number): void => {
      const scene = ed.getScene();
      const geometry = ed.getGeometry();
      if (!scene || !geometry) return;
      // The usual sizes move little while editing: read again when the
      // number of nodes changes.
      const count = geometry.nodes.length;
      if (!sizes || sizedFor !== count) {
        sizes = farSizes(scene, geometry);
        sizedFor = count;
      }
      const next = farLevel(sizes, zoom, level);
      const want: FarWant =
        next === 2 ? 'now' : farNear(sizes, zoom) ? 'ahead' : 'off';
      if (next === level && want === wanted) return;
      if (next !== level) {
        level = next;
        if (next === 0) svg.removeAttribute('data-drawsmith-far');
        else svg.setAttribute('data-drawsmith-far', String(next));
      }
      wanted = want;
      setFar({ level: next, want });
    };
    const replan = (): void => {
      const scene = ed.getScene();
      leveled(ed.viewport.get().zoom);
      let next: DrawnArea | 'keep' = null;
      // Merged from far away, the items are not shown: what is drawn of
      // them stays as it is.
      if (level === 2) return;
      if (scene && scene.items.length > CULL_ABOVE) {
        const r = ed.viewport.visibleRect();
        next = planArea(
          areaRef.current,
          { x: r.x, y: r.y, w: r.w, h: r.h },
          scene.viewBox
        );
      }
      if (next === 'keep' || next === areaRef.current) return;
      areaRef.current = next;
      setArea(next);
    };
    const apply = (v: Viewport): void => {
      groupRef.current?.setAttribute('transform', transformOf(v));
      placeGrid(gridRef.current, gridNow.current, v);
      overRef.current?.setAttribute('transform', transformOf(v));
      placeContent(contentRef.current, v);
      onView.current?.(v);
      replan();
    };
    apply(ed.viewport.get());
    const off = ed.viewport.subscribe(apply);
    const offScene = ed.subscribe(replan);
    // Inside an `EditorRoot`, the hooks reach this session; the canvas that last
    // had focus is the one they see.
    const leave = editors?.join(ed);
    const focused = () => editors?.focus(ed);
    const host = svg.parentElement;
    host?.addEventListener('focusin', focused);
    setEditor(ed);
    return () => {
      host?.removeEventListener('focusin', focused);
      leave?.();
      off();
      offScene();
      ed.destroy();
      svg.removeAttribute('data-drawsmith-far');
      setFar({ level: 0, want: 'off' });
      areaRef.current = null;
      setArea(null);
      setEditor(null);
    };
  }, [store, inRoot, editors, marks]);

  // The host's definitions in force reach the session in hand, never a new one.
  useLayoutEffect(() => {
    editor?.setDefinitions({
      icons,
      shapes,
      layouts,
      defaultLayout,
      kinds,
      rules,
      commands,
      extensions,
    });
  }, [
    editor,
    icons,
    shapes,
    layouts,
    defaultLayout,
    kinds,
    rules,
    commands,
    extensions,
  ]);

  useLayoutEffect(() => {
    if (givenMarks && !isMarkStore(givenMarks)) marks.set(givenMarks);
  }, [marks, givenMarks]);

  useLayoutEffect(() => {
    editor?.setLabels(labels);
  }, [editor, labels]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the value is read when what it says changes, not when its identity does
  useLayoutEffect(() => {
    editor?.setSnapping(snappingNow.current);
  }, [editor, snappingSays]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the value is read when what it says changes, not when its identity does
  useLayoutEffect(() => {
    editor?.setFeel(feelNow.current);
  }, [editor, feelSays]);

  useLayoutEffect(() => {
    editor?.setOverlays(overlaysOf(off));
  }, [editor, off]);

  // Without the status region nothing the editor says reaches a person
  // who cannot see it: said once, since a host may mean it.
  const silent = looks.off?.has('status') === true;
  const warned = useRef(false);
  useEffect(() => {
    if (!silent || warned.current) return;
    warned.current = true;
    console.warn(
      'Drawsmith: <Canvas.Status show={false} /> removes the region a screen reader hears the editor in. Say what `getAnnouncement()` of the session gives in a live region of your own.'
    );
  }, [silent]);

  useLayoutEffect(() => {
    editor?.setTheme(theme);
  }, [editor, theme]);

  useLayoutEffect(() => {
    editor?.setFontSet(fontSet);
  }, [editor, fontSet]);

  useLayoutEffect(() => {
    editor?.setSceneTransform(transform);
  }, [editor, transform]);

  useLayoutEffect(() => {
    if (editor) placeGrid(gridRef.current, grid, editor.viewport.get());
  }, [editor, grid]);

  useEffect(() => {
    if (!editor || !listensForMenu) return;
    return editor.onContextMenu(request => onMenu.current?.(request));
  }, [editor, listensForMenu]);

  const subscribe = editor?.subscribe ?? NOTHING;
  const scene = useSyncExternalStore(
    subscribe,
    () => editor?.getScene() ?? null,
    () => null
  );
  const overlay = useSyncExternalStore(
    subscribe,
    () => editor?.getOverlay() ?? null,
    () => null
  );
  const said = useSyncExternalStore(
    subscribe,
    () => editor?.getAnnouncement() ?? '',
    () => ''
  );
  const status = useSyncExternalStore(
    subscribe,
    () => editor?.getStatus() ?? 'loading',
    () => 'loading' as const
  );
  const busy = useSyncExternalStore(
    subscribe,
    () => editor?.isBusy() ?? false,
    () => false
  );

  useImperativeHandle(
    ref,
    (): CanvasHandle => ({
      fit: () => editor?.viewport.fit({ animate: true }),
      zoomIn: () => editor?.viewport.zoomBy(ZOOM_STEP, { animate: true }),
      zoomOut: () => editor?.viewport.zoomBy(1 / ZOOM_STEP, { animate: true }),
      zoomTo: zoom => editor?.viewport.zoomTo(zoom, { animate: true }),
      getSession: () => editor,
      focus: () => editor?.focus(),
    }),
    [editor]
  );

  // Items are drawn again only when the scene changes; unchanged items
  // are the same records, so only what moved reaches the page. A large
  // scene draws only what is near the view, read from the geometry each
  // time the scene changes, so what is dragged is drawn wherever it goes
  // near the view.
  const big = scene !== null && scene.items.length > CULL_ABOVE;
  // A tidy's nodes glide to their new places once the new scene is in the
  // page and before it is painted; a culled scene changes at once. A host's
  // content was placed in the same render, at the new places, so it glides
  // with its node from the same start, or a card would sit where its node
  // is going while the node is still on its way.
  useLayoutEffect(() => {
    const glide = editor?.getGlide();
    const geometry = editor?.getGeometry();
    if (!glide || glide.id === glided.current || !scene) return;
    glided.current = glide.id;
    if (big || !geometry || !editor) return;
    const settle = editor.getFeel().motion.settle;
    for (const layer of [itemsRef.current, contentRef.current])
      if (layer) startGlide(layer, glide, geometry, settle);
  }, [editor, scene, big]);
  // With the grid shown the scene's background is left out, so the grid
  // behind it shows, and the canvas takes its colour.
  const gridOn = grid.style !== 'none';
  const ground = gridOn ? backgroundOf(scene) : undefined;
  const only = useMemo(() => {
    const g = editor?.getGeometry();
    // Merged from far away the items are not drawn again (see below).
    if (!big || !area || !g || !scene || far.level === 2) return undefined;
    return inArea(g, area);
  }, [editor, big, area, scene, far.level]);
  const { renderNode, renderEdgeLabel, renderEndLabel, renderFrameTitle } =
    props;
  const custom =
    renderNode !== undefined ||
    renderEdgeLabel !== undefined ||
    renderEndLabel !== undefined ||
    renderFrameTitle !== undefined;
  // Seen from so far that labels are hidden, a host's content is too, and
  // its nodes are drawn plain.
  const farOut = far.level > 0;
  const doc = editor ? store.getState().doc : undefined;
  const backdrops = useMemo(() => doc && backdropIds(doc), [doc]);
  const shown = resolveContent(contentMemory, {
    renderNode,
    renderEdgeLabel,
    renderEndLabel,
    renderFrameTitle,
    doc,
    backdrops,
    geometry: editor?.getGeometry(),
    scene,
    only: farOut ? NONE : big ? only : undefined,
    selection: store.getState().selection,
    hover: overlay?.hover?.id ?? null,
    colorMode: colorMode === 'system' ? undefined : colorMode,
    marks,
    shapes,
  });
  content.current = custom ? shown : null;
  const swap = farOut ? undefined : shown.swap;
  const farDrawing = useFarDrawing(scene, far.want, backdrops);
  const drawnItems = useMemo(
    () =>
      scene ? (
        big && editor ? (
          <CanvasItems
            scene={scene}
            only={only}
            swap={swap}
            shift={editor.getItemShift}
            paintScope={paintScope}
          />
        ) : (
          // An editor never follows a link: a press on a node selects it.
          <SceneItems
            scene={scene}
            swap={swap}
            group={MarkedGroup}
            withLinks={false}
            paintScope={paintScope}
          />
        )
      ) : null,
    [scene, big, only, swap, editor, paintScope]
  );
  // Merged from far away the items are hidden, so they are left as they
  // were, not drawn again as the scene changes; they catch up, changes
  // only, when the view comes back in.
  const keptItems = useRef(drawnItems);
  if (far.level !== 2 || !keptItems.current) keptItems.current = drawnItems;
  const items = keptItems.current;
  // The layers follow the view from the start, and from when content is
  // first given.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the layers appear when content is first given
  useLayoutEffect(() => {
    if (!editor) return;
    const v = editor.viewport.get();
    overRef.current?.setAttribute('transform', transformOf(v));
    placeContent(contentRef.current, v);
  }, [editor, custom]);
  const over = overlay ? (
    <OverlayLayer overlay={overlay} area={big ? area : null} looks={looks} />
  ) : null;

  return (
    <div
      className={
        className ? `drawsmith-canvas ${className}` : 'drawsmith-canvas'
      }
      data-drawsmith-mode={colorMode}
      data-drawsmith-theme={scope?.key}
      data-drawsmith-status={status}
      data-drawsmith-busy={busy || undefined}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: ground ?? 'var(--drawsmith-background)',
        color: 'var(--drawsmith-ink)',
        ...style,
      }}
    >
      <style data-drawsmith-unsized=''>{UNSIZED_CSS}</style>
      {scope ? <style>{scope.css}</style> : null}
      <svg
        ref={svgRef}
        xmlns='http://www.w3.org/2000/svg'
        className='drawsmith-diagram'
        role='application'
        aria-roledescription={labels.canvasRole}
        aria-label={title ?? labels.canvas}
        aria-busy={status === 'loading' || busy || undefined}
        data-drawsmith-grid={gridOn ? grid.style : undefined}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: an application takes keys while it has focus
        tabIndex={0}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          // The browser's ring shows keyboard focus, inside the edge so
          // the root's clipping keeps it.
          outlineOffset: -3,
          userSelect: 'none',
          WebkitUserSelect: 'none',
          ...SCENE_STYLE,
        }}
      >
        {gridOn ? (
          <>
            <style>{GRID_STYLE}</style>
            <GridLayer id={gridId} grid={grid} ref={gridRef} />
          </>
        ) : null}
        <g ref={groupRef}>
          {farDrawing ? (
            <FarItems drawing={farDrawing} paintScope={paintScope} />
          ) : null}
          {/* The drawing is described by the editor's own announcements;
              its items are not read one by one. */}
          {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in the drawing takes focus; the canvas does */}
          <g ref={itemsRef} aria-hidden='true'>
            {/* Inside the hidden layer: rules, not words. Only once the
                session runs, which alone sets the far levels; a server's
                markup holds none. */}
            {editor ? <style>{FAR_STYLE}</style> : null}
            <MarkContext.Provider value={marks}>{items}</MarkContext.Provider>
          </g>
          {custom ? null : over}
        </g>
      </svg>
      {custom ? (
        <>
          <ContentLayer ref={contentRef} placed={shown.placed} marks={marks} />
          {/* Selection, handles and guides go over the content. */}
          <svg
            aria-hidden='true'
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              ...SCENE_STYLE,
            }}
          >
            <g ref={overRef}>{over}</g>
          </svg>
        </>
      ) : null}
      <TextFieldLayer
        editor={editor}
        field={overlay?.field ?? null}
        labels={labels}
        className={looks.textField?.className}
      />
      <OverlaySettingsContext.Provider value={settings}>
        {props.children}
      </OverlaySettingsContext.Provider>
      {silent ? null : (
        <div
          role='status'
          aria-live='polite'
          className={
            looks.status?.className
              ? `drawsmith-status ${looks.status.className}`
              : 'drawsmith-status'
          }
          data-drawsmith-overlay='status'
          style={HIDDEN}
        >
          {said}
        </div>
      )}
    </div>
  );
}

/** The session's `overlays` for the names in `off`, a space apart. */
function overlaysOf(off: string): OverlayOptions | undefined {
  if (!off) return undefined;
  const out: { [K in OverlayName]?: boolean } = {};
  for (const name of off.split(' '))
    if (name !== 'status') out[name as OverlayName] = false;
  return out;
}

/**
 * The editing canvas, and on it one component for each thing it draws
 * over the diagram (`Canvas.Selection`, `Canvas.ConnectPoints` and the
 * rest; see `OverlayComponents`), which a host puts inside it to change
 * that one thing.
 */
export const Canvas: ((props: CanvasProps) => ReactElement) &
  OverlayComponents = Object.assign(CanvasRoot, OVERLAY_COMPONENTS);
