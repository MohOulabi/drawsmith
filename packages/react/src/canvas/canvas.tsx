// The editing canvas: an editing session drawn with React. The session
// owns the document's picture, the pointer, the keys and the view; this
// component only hosts its element, draws the scene and the overlay it
// hands out, and applies the view as a transform without rendering.

import type { ShapeRegistry } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { IconSet } from '@drawsmith/core/svg';
import { CULL_ABOVE, SCENE_STYLE, SceneItems } from '@drawsmith/react';
import {
  type CSSProperties,
  type ReactElement,
  type Ref,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { DiagramTheme } from '../diagram/theme';
import { useThemeAttribute } from '../diagram/theme';
import type { ClipboardResult } from '../editor/clipboard';
import {
  DEFAULT_LABELS,
  type LabelsInput,
  mergeLabels,
} from '../editor/labels';
import {
  type ContextMenuRequest,
  createEditor,
  type Editor,
  type EditorAction,
  type KeyInput,
  type Keymap,
} from '../editor/session';
import type { Viewport } from '../editor/viewport';
import { RootContext } from '../hooks/context';
import { CanvasItems, type DrawnArea, inArea, planArea } from './items';
import { OverlayLayer } from './overlay';
import { TextFieldLayer } from './text-field';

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
  getEditor(): Editor | null;
}

/** Props of `Canvas`. */
export interface CanvasProps {
  /** The document to edit, with its selection and history. Absent: the
   *  store of the `Root` the canvas is inside. */
  store?: DiagramStore;
  /** The canvas's own colours: `light`, `dark` or `auto`. Absent: the
   *  page's, from `theme.css`. */
  theme?: DiagramTheme;
  /** The icons nodes are drawn with, such as a set from
   *  `@drawsmith/icons`. */
  icons?: IconSet;
  /** Classes for the root element, which fills the box the host gives it. */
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
  /** Told of each context menu asked for: a right click, the ContextMenu
   *  key or Shift+F10. While it is given (or `useContextMenu` is in use)
   *  the browser's own menu stays shut over the canvas. */
  onContextMenu?: (request: ContextMenuRequest) => void;
  /** What the editor says, over the `Root`'s labels (or the English
   *  defaults outside a `Root`): any part of the dictionary. */
  labels?: LabelsInput;
  /** The shapes nodes are drawn with. Absent: the `Root`'s, else the
   *  default registry. */
  shapes?: ShapeRegistry;
}

const ZOOM_STEP = 1.25;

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

/** Where the canvas gets its store: its own prop, else the `Root` it is
 *  inside. */
function useCanvasStore(props: CanvasProps): DiagramStore {
  const root = useContext(RootContext);
  const store = props.store ?? root?.store;
  if (!store)
    throw new Error(
      'Canvas needs a store: put it inside <Root>, or pass it one as `store`.'
    );
  return store;
}

const NOTHING = (): (() => void) => () => {};

/**
 * Edits a document in a store: select, move, delete, undo and redo, with
 * pan and zoom. The store is the source of truth; the canvas shows it and
 * turns the pointer and keys into store calls (see `createEditor`).
 *
 *   <Root defaultDoc={doc}>
 *     <Canvas style={{ height: 600 }} />
 *   </Root>
 *
 * or, with a store of the host's own, `<Canvas store={store} />`.
 *
 * It fills the box the host gives it and needs `@drawsmith/core/theme.css`
 * and `@drawsmith/core/fonts.css`. The canvas is one tab stop; while it has
 * focus its keys are its own, so two canvases on a page never both react.
 * The selection is announced in a polite status region.
 */
export function Canvas(props: CanvasProps): ReactElement {
  const { theme, icons, className, style, title, ref } = props;
  const store = useCanvasStore(props);
  const root = useContext(RootContext);
  const inRoot = root !== null;
  const commands = root?.commands;
  const keys = useRef(root?.keys.keymap);
  keys.current = root?.keys.keymap;
  const onClipboard = useRef(props.onClipboard);
  onClipboard.current = props.onClipboard;
  const onView = useRef(props.onViewportChange);
  onView.current = props.onViewportChange;
  const onMenu = useRef(props.onContextMenu);
  onMenu.current = props.onContextMenu;
  const listensForMenu = props.onContextMenu !== undefined;
  const shapes = props.shapes ?? root?.shapes;
  const editors = root?.editors;
  const labels = useMemo(
    () => mergeLabels(props.labels, root?.labels ?? DEFAULT_LABELS),
    [props.labels, root?.labels]
  );
  const labelsNow = useRef(labels);
  labelsNow.current = labels;
  const themeAttr = useThemeAttribute(theme);
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  /** What part of a large diagram is drawn; null: all of it. */
  const [area, setArea] = useState<DrawnArea>(null);
  const areaRef = useRef<DrawnArea>(null);

  // One session per store and element; StrictMode creates and destroys a
  // first one, which lets go of everything it took.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Inside a `Root` the keys and commands are the ones it was given. The
    // session keeps one function for its life, which reads the keymap in
    // force, so a host changing a binding does not start the session again.
    const keymap: Keymap | undefined = inRoot
      ? Object.assign(
          (e: KeyInput): EditorAction | null => keys.current?.(e) ?? null,
          { find: (e: KeyInput): unknown => keys.current?.find(e) }
        )
      : undefined;
    const ed = createEditor(svg, {
      store,
      labels: labelsNow.current,
      ...(shapes ? { shapes } : {}),
      ...(icons ? { icons } : {}),
      ...(keymap ? { keymap } : {}),
      ...(commands ? { commands } : {}),
      onClipboard: result => onClipboard.current?.(result),
    });
    // A large diagram keeps only what is near the view in the page: the
    // view is checked as it moves, without rendering, and what is drawn
    // is replaced only when the view nears its edge.
    const replan = (): void => {
      const scene = ed.getScene();
      let next: DrawnArea | 'keep' = null;
      if (scene && scene.items.length > CULL_ABOVE) {
        const r = ed.viewport.visibleRect();
        next = planArea(
          areaRef.current,
          { x: r.x, y: r.y, w: r.width, h: r.height },
          scene.viewBox
        );
      }
      if (next === 'keep' || next === areaRef.current) return;
      areaRef.current = next;
      setArea(next);
    };
    const apply = (v: Viewport): void => {
      groupRef.current?.setAttribute('transform', transformOf(v));
      onView.current?.(v);
      replan();
    };
    apply(ed.viewport.get());
    const off = ed.viewport.subscribe(apply);
    const offScene = ed.subscribe(replan);
    // Inside a `Root`, the hooks reach this session; the canvas that last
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
      areaRef.current = null;
      setArea(null);
      setEditor(null);
    };
  }, [store, icons, commands, inRoot, shapes, editors]);

  useLayoutEffect(() => {
    editor?.setLabels(labels);
  }, [editor, labels]);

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

  useImperativeHandle(
    ref,
    (): CanvasHandle => ({
      fit: () => editor?.viewport.fit({ animate: true }),
      zoomIn: () => editor?.viewport.zoomBy(ZOOM_STEP, { animate: true }),
      zoomOut: () => editor?.viewport.zoomBy(1 / ZOOM_STEP, { animate: true }),
      zoomTo: zoom => editor?.viewport.zoomTo(zoom, { animate: true }),
      getEditor: () => editor,
    }),
    [editor]
  );

  // Items are drawn again only when the scene changes; unchanged items
  // are the same records, so only what moved reaches the page. A large
  // scene draws only what is near the view, read from the geometry each
  // time the scene changes, so what is dragged is drawn wherever it goes
  // near the view.
  const big = scene !== null && scene.items.length > CULL_ABOVE;
  const only = useMemo(() => {
    const g = editor?.getGeometry();
    if (!big || !area || !g || !scene) return undefined;
    return inArea(g, area);
  }, [editor, big, area, scene]);
  const items = useMemo(
    () =>
      scene ? (
        big ? (
          <CanvasItems scene={scene} only={only} />
        ) : (
          <SceneItems scene={scene} />
        )
      ) : null,
    [scene, big, only]
  );

  return (
    <div
      className={className ? `ds-canvas ${className}` : 'ds-canvas'}
      data-theme={themeAttr}
      data-status={status}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: 'var(--ds-bg)',
        color: 'var(--ds-ink)',
        ...style,
      }}
    >
      <svg
        ref={svgRef}
        xmlns='http://www.w3.org/2000/svg'
        className='ds-diagram'
        role='application'
        aria-roledescription={labels.canvasRole}
        aria-label={title ?? labels.canvas}
        aria-busy={status === 'loading' || undefined}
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
        <g ref={groupRef}>
          {/* The drawing is described by the editor's own announcements;
              its items are not read one by one. */}
          {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in the drawing takes focus; the canvas does */}
          <g aria-hidden='true'>{items}</g>
          {overlay ? (
            <OverlayLayer overlay={overlay} area={big ? area : null} />
          ) : null}
        </g>
      </svg>
      <TextFieldLayer editor={editor} field={overlay?.field ?? null} />
      <div role='status' aria-live='polite' style={HIDDEN}>
        {said}
      </div>
    </div>
  );
}
