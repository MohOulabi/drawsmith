// The editing session: a store's document drawn on one element, with the
// pointer and keys that change it. No framework: a binding shows the scene
// and the overlay it hands out and applies the viewport's transform.
//
// It keeps a picture of the document that is always right. Any change it
// did not make itself (the host's, undo, redo, a load) is drawn again from
// the document: measured, laid out (positions are kept, so this only fits
// frames and routes edges) and built into a scene. Its own changes (a
// drag, a nudge) never take that path: the moved boxes and the frames
// round them are updated in place, the edges they touch are rerouted a
// frame's worth at a time by one router kept for the session, and only
// the scene items of what changed are built again.
//
// This file owns the picture, the store subscription, the viewport, the
// listeners and the dispatch. What a press does is up to the gestures in
// `gestures/`, each behind the one interface in `gestures/types.ts`.

import {
  type DiagramDoc,
  defaultShapeRegistry,
  type EdgePath,
  type Geometry,
  type Id,
  type NodeBox,
  type Point,
  type Rect,
  type ShapeRegistry,
  type TextMeasurer,
} from '@drawsmith/core';
import {
  type Command,
  type CommandRegistry,
  type DiagramStore,
  defaultCommandRegistry,
  deleteElements,
  type Gesture,
  moveBy,
  type Op,
} from '@drawsmith/core/edit';
import {
  createDiagramIndex,
  type DiagramIndex,
} from '@drawsmith/core/geometry';
import { type LayoutWorkerFactory, layoutDoc } from '@drawsmith/core/layout';
import {
  createEditRouter,
  type EditRouter,
} from '@drawsmith/core/routing/edit';
import {
  type IconSet,
  type Measured,
  type MeasureOptions,
  measure,
  type Scene,
  type SceneOptions,
  type Theme,
  visibility,
} from '@drawsmith/core/svg';
import { attachClipboard, type ClipboardResult } from '../clipboard';
import {
  createKeymap,
  DEFAULT_BINDINGS,
  detectPlatform,
  isEditableTarget,
} from '../keys';
import {
  createViewport,
  type ViewportController,
  type Rect as ViewRect,
} from '../viewport';
import { carryPath, straightPath } from './carry';
import type { EditorExtension, ExtensionContext } from './extension';
import type { FieldEvent, FieldReply } from './field';
import {
  GESTURES,
  type GestureContext,
  type LiveEdit,
  type PointerInput,
  type SessionGesture,
  type Target,
} from './gestures';
import type { EditorAction, Keymap } from './keymap';
import {
  EMPTY_OVERLAY,
  type Overlay,
  type OverlayParts,
  overlayOf,
  sameOverlay,
} from './overlay';
import { boundsOf, type MeasureNode, Picture } from './picture';
import {
  describeSelection,
  pastThreshold,
  type SelectionChange,
} from './selection';

/** Options of `createEditor`. */
export interface EditorOptions {
  /** The document and its history. */
  store: DiagramStore;
  /** The shapes nodes are drawn with. Absent: the built-in ones. */
  shapes?: ShapeRegistry;
  /** Measures label text. Absent: the default font tables, loaded on
   *  first use. */
  measurer?: TextMeasurer;
  /** The icons nodes are drawn with. Absent: none. */
  icons?: IconSet;
  /** The theme the scene is built with. Absent: the default one. */
  theme?: Theme;
  /** Which key does what. Absent: the default bindings for this platform
   *  (`DEFAULT_BINDINGS`). */
  keymap?: Keymap;
  /** Copy, cut and paste on the element. Absent or true: on. False: off,
   *  for a host with a clipboard of its own. */
  clipboard?: boolean;
  /** Told what each copy, cut and paste did, to say so to the user. */
  onClipboard?: (result: ClipboardResult) => void;
  /** Where a `command` action finds its command by name. Absent: core's
   *  `defaultCommandRegistry`. */
  commands?: CommandRegistry;
  /** Code to attach to the session, such as a clipboard; each is undone
   *  when the session is destroyed. */
  extensions?: readonly EditorExtension[];
  /** Where layout runs; see `layoutDoc`. Absent: a worker in a page. */
  worker?: LayoutWorkerFactory | false;
  /** Milliseconds of each frame the router may take while things are
   *  dragged. Default 6. */
  routeBudget?: number;
  /** A diagram with more drawn edges than this is not routed while it is
   *  edited: edges are carried along with what they connect, because
   *  routing it would take seconds. Default 300, where layout stops
   *  routing fresh diagrams too. */
  routeLimit?: number;
}

/** Whether there is anything to show yet. */
export type EditorStatus = 'loading' | 'ready' | 'error';

/** An editing session; see `createEditor`. */
export interface Editor {
  /** The store it edits. */
  readonly store: DiagramStore;
  /** Pan, zoom and fit of the element. */
  readonly viewport: ViewportController;
  /** Whether the first picture is ready, or why there is none. */
  getStatus(): EditorStatus;
  /** Why there is no picture, when the status is `error`. */
  getError(): string;
  /** The scene to draw. A new object whenever anything in it changes;
   *  items that did not change are the same objects as before. */
  getScene(): Scene | null;
  /** Where everything is drawn, as the scene was built from it. */
  getGeometry(): Geometry | null;
  /** What to draw over the scene. */
  getOverlay(): Overlay;
  /** The selection in words, for a polite status region; empty until the
   *  selection first changes. */
  getAnnouncement(): string;
  /** The tool a press is read with; `select` to begin with. */
  getTool(): string;
  /** Chooses the tool a press is read with. */
  setTool(tool: string): void;
  /** Calls `listener` after anything the getters return changes. */
  subscribe(listener: () => void): () => void;
  /** Does what a key would; true when it did something. */
  perform(action: EditorAction): boolean;
  /** Tells the session what happened in the text field its overlay
   *  shows (`Overlay.field`), and says what to do with the event. */
  field(event: FieldEvent): FieldReply;
  /** Releases every listener, frame callback, timer and worker, and
   *  cancels a drag in progress. Safe to call more than once. */
  destroy(): void;
}

/** Room round the diagram when it is fitted, in pixels. */
const FIT_PADDING = 24;
/** Slack round thin lines for the pointer, in screen pixels. */
const HIT_TOLERANCE = 5;
/** Arrow presses closer together than this are one undo step. */
const NUDGE_RUN_MS = 600;
const DEFAULT_ROUTE_BUDGET = 6;
const DEFAULT_ROUTE_LIMIT = 300;
const EDITABLE_METHODS: readonly string[] = [
  'layered',
  'arranged',
  'positions',
];
const NO_ARGS: object = Object.freeze({});

/** Ops that only move things: a drag, a nudge, or their undoing. */
function onlyMoves(ops: readonly Op[]): boolean {
  return ops.every(
    op =>
      op.op === 'move' ||
      (op.op === 'update' &&
        op.set === undefined &&
        op.unset?.every(k => k === 'waypoints') === true)
  );
}

/** Whether every visible node has a position. */
function allPlaced(doc: DiagramDoc): boolean {
  return doc.nodes.every(
    n => n.hidden || (n.x !== undefined && n.y !== undefined)
  );
}

function toViewRect(r: Rect): ViewRect {
  return { x: r.x, y: r.y, width: r.w, height: r.h };
}

let tables: Promise<TextMeasurer> | undefined;

/** The default measurer: the font tables, loaded once for every session. */
function defaultMeasurer(): Promise<TextMeasurer> {
  if (!tables) {
    tables = Promise.all([
      import('@drawsmith/core/text'),
      import('@drawsmith/core/text/faces/default'),
    ]).then(([text, faces]) => text.createTableMeasurer(faces.DEFAULT_FACES));
    tables.catch(() => {
      tables = undefined;
    });
  }
  return tables;
}

interface Drawn {
  measured: Measured;
  geometry: Geometry;
  editable: boolean;
  /** Positions to write into the document so it says where every node
   *  is drawn. */
  positions: Op[];
}

/** A live edit as the session keeps it. */
interface OpenEdit extends LiveEdit {
  readonly gesture: Gesture;
}

interface PressState {
  gesture: SessionGesture;
  pointerId: number;
  start: Point;
  moved: boolean;
  /** Ended by Escape: the release does nothing. */
  dead: boolean;
}

function inputOf(e: PointerEvent | MouseEvent, at: Point): PointerInput {
  return {
    at,
    client: { x: e.clientX, y: e.clientY },
    shift: e.shiftKey,
    alt: e.altKey,
    mod: e.metaKey || e.ctrlKey,
  };
}

/**
 * Starts editing `store`'s document on `element`, the `<svg>` a binding
 * draws the scene into (inside one group, transformed by the viewport).
 *
 * A document that arrives without positions (Mermaid's) is laid out once,
 * and the positions are written into it in a batch that is part of the
 * load, not an undo step; after that every node has its place in the
 * document, so what the store hands a host can be saved and opened again
 * as it is.
 *
 * Mouse and pen: a click selects what is on top (Shift adds or takes
 * away), a click on empty canvas clears, a drag on empty canvas selects
 * what lies wholly inside the rectangle, and a drag on an element moves
 * the selection (with the element) once it has gone a few pixels, as one
 * undo step; Escape during a drag puts everything back. Space with a drag,
 * the middle button, the wheel and two fingers pan; pinch, and Ctrl or Cmd
 * with the wheel, zoom. Touch pans and pinches only. Keys reach the
 * session only while the element has focus.
 */
export function createEditor(
  element: SVGSVGElement,
  options: EditorOptions
): Editor {
  const { store } = options;
  const shapes = options.shapes ?? defaultShapeRegistry;
  const keymap: Keymap =
    options.keymap ??
    createKeymap(DEFAULT_BINDINGS, { platform: detectPlatform() });
  const commands = options.commands ?? defaultCommandRegistry;
  const budget = options.routeBudget ?? DEFAULT_ROUTE_BUDGET;
  const limit = options.routeLimit ?? DEFAULT_ROUTE_LIMIT;
  const sceneOptions: SceneOptions = {
    shapes,
    ...(options.theme ? { theme: options.theme } : {}),
  };
  const win = element.ownerDocument.defaultView ?? window;
  const now = (): number => win.performance.now();
  const listeners = new Set<() => void>();
  const abort = new AbortController();
  /** Listeners on the window, only while a press is down. */
  let pressAbort: AbortController | null = null;
  const layoutAbort = new AbortController();

  let destroyed = false;
  let status: EditorStatus = 'loading';
  let error = '';
  let picture: Picture | null = null;
  let routed = false;
  let overlay: Overlay = EMPTY_OVERLAY;
  let announcement = '';
  let router: EditRouter | null = null;
  let routerFor: Picture | null = null;
  let index: DiagramIndex | null = null;
  let indexFor: { picture: Picture; version: number } | null = null;
  let tool = 'select';
  /** The measurer, once loaded. */
  let measurer: TextMeasurer | null = options.measurer ?? null;

  // Which of the store's events are the session's own.
  let mine = false;
  let writing = false;
  let restoring = false;

  let press: PressState | null = null;
  /** The live edit of the gesture running, if it opened one. */
  let current: OpenEdit | null = null;
  /** Edges are still waiting for their new routes. */
  let waiting = false;
  let nudge: { gesture: Gesture; timer: number } | null = null;
  let hover: Id | null = null;
  let hoverTarget: Target | null = null;
  let hoverPending: Point | null = null;
  let cursor = '';
  /** Items whose scene records must be built again. */
  const dirty = new Set<Id>();
  let frameId = 0;
  let warmId = 0;

  // Redrawing from the document, one at a time.
  let wanted = false;
  let running = false;
  let fitNext = true;

  function notify(): void {
    for (const fn of [...listeners]) fn();
  }

  function selectionChange(change: SelectionChange): void {
    if (change.type === 'unit')
      store.selectUnit(change.id, { toggle: change.toggle });
    else if (change.type === 'clear') store.clearSelection();
    else if (change.type === 'set')
      store.select(change.ids, { entered: store.getState().entered });
  }

  /** Recomputes the overlay; true when it changed. */
  function refreshOverlay(): boolean {
    let parts: OverlayParts = {};
    for (const g of gestures) {
      const p = g.overlay?.();
      if (p) parts = { ...parts, ...p };
    }
    const next = overlayOf(
      picture,
      store.getState().selection,
      hover,
      parts,
      viewport.get().zoom
    );
    if (sameOverlay(next, overlay)) return false;
    overlay = next;
    return true;
  }

  /** Shows the cursor the running gesture, else the first gesture with
   *  one for what is under the pointer, asks for. */
  function refreshCursor(): void {
    let next: string | null = null;
    if (press) next = press.gesture.cursor?.(null) ?? null;
    for (const g of gestures) {
      if (next !== null) break;
      next = g.cursor?.(press ? null : hoverTarget) ?? null;
    }
    const c = next ?? '';
    if (c === cursor) return;
    cursor = c;
    element.style.cursor = c;
  }

  // Keys first, so an arrow that nudges is taken before the viewport pans
  // with it.
  element.addEventListener('keydown', onKeyDown, { signal: abort.signal });
  element.addEventListener('keyup', onKeyUp, { signal: abort.signal });
  element.addEventListener('blur', onBlur, { signal: abort.signal });
  element.addEventListener('pointerdown', onPointerDown, {
    signal: abort.signal,
  });
  element.addEventListener('pointermove', onHoverMove, {
    signal: abort.signal,
    passive: true,
  });
  element.addEventListener('pointerleave', onLeave, { signal: abort.signal });
  element.addEventListener('dblclick', onDoubleClick, {
    signal: abort.signal,
  });
  const addedTabIndex = !element.hasAttribute('tabindex');
  if (addedTabIndex) element.setAttribute('tabindex', '0');

  const viewport = createViewport(element, {
    mode: 'full-page',
    padding: FIT_PADDING,
    bounds: null,
    // The viewport pans with the presses a gesture leaves to it (touch,
    // the middle button, Space held); every other press is the editor's.
    canDrag: e => pans(e),
  });
  const offView = viewport.subscribe(view => {
    if (view.zoom !== overlay.zoom && refreshOverlay()) notify();
  });

  const context: GestureContext = {
    store,
    element,
    shapes,
    picture: () => picture,
    zoom: () => viewport.get().zoom,
    view() {
      const r = element.getBoundingClientRect();
      const a = viewport.toContent(r.left, r.top);
      const b = viewport.toContent(r.left + r.width, r.top + r.height);
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    },
    targetAt,
    index: hitIndex,
    measureNode,
    edit: openEdit,
    select(change) {
      selectionChange(change);
    },
    schedule,
    changed() {
      if (destroyed) return;
      refreshCursor();
      if (refreshOverlay()) notify();
    },
    tool: () => tool,
    setTool,
    draw: () => flush(),
    measurer: () => measurer,
    announce(text) {
      announcement = text;
      notify();
    },
    bound: e => keymap(e) !== null || keymap.find?.(e) != null,
  };
  const gestures: SessionGesture[] = GESTURES.map(make => make(context));

  function pans(e: PointerEvent): boolean {
    return gestures.some(g => g.pans?.(e) === true);
  }

  // The store.

  const offOps = store.onOps(event => {
    if (destroyed || writing || restoring) return;
    if (mine) {
      if (picture) moved(event.doc);
      return;
    }
    // Someone else changed the document while a gesture of ours was open:
    // that gesture is over.
    if (current && !current.gesture.open) endPress();
    if (nudge && !nudge.gesture.open) {
      win.clearTimeout(nudge.timer);
      nudge = null;
    }
    if (
      picture?.editable &&
      !routed &&
      !running &&
      onlyMoves(event.ops) &&
      !current
    ) {
      // A large diagram is not laid out again for an undone drag: its
      // boxes go back and its edges are carried with them.
      moved(event.doc);
      flush();
      return;
    }
    redraw();
  });
  const offChange = store.onChange(event => {
    if (destroyed || event.source !== 'load') return;
    endPress();
    hover = null;
    redraw(true);
  });
  const offSelection = store.onSelectionChange(event => {
    if (destroyed) return;
    announcement = describeSelection(store.getState().doc, event.selection);
    refreshOverlay();
    notify();
  });

  // Drawing from the document.

  async function draw(doc: DiagramDoc): Promise<Drawn | string | null> {
    const m = options.measurer ?? (await defaultMeasurer());
    if (destroyed) return null;
    measurer = m;
    const measured = measure(doc, measureOptions(m));
    const vis = visibility(doc);
    let drawn = 0;
    for (const e of doc.edges) if (vis.edges.has(e.id)) drawn++;
    if (drawn > limit && allPlaced(doc))
      return {
        measured,
        geometry: unrouted(doc, measured),
        editable: true,
        positions: [],
      };
    const laid = await layoutDoc(doc, measured.sizes, {
      shapes,
      signal: layoutAbort.signal,
      ...(options.worker !== undefined ? { worker: options.worker } : {}),
    });
    if (destroyed) return null;
    if (!laid.ok) {
      if (laid.reason === 'aborted') return null;
      return laid.notes[0]?.message ?? 'The diagram could not be laid out.';
    }
    const editable = EDITABLE_METHODS.includes(laid.method);
    const positions: Op[] = [];
    if (editable) {
      const byId = new Map(doc.nodes.map(n => [n.id, n]));
      for (const b of laid.geometry.nodes) {
        const n = byId.get(b.id);
        // Whole units, so the document reads cleanly and moving by whole
        // units never leaves a trail of rounding in it.
        const x = Math.round(b.x);
        const y = Math.round(b.y);
        if (n && (n.x !== x || n.y !== y))
          positions.push({ op: 'update', id: b.id, set: { x, y } });
      }
    }
    return { measured, geometry: laid.geometry, editable, positions };
  }

  function measureOptions(m: TextMeasurer): MeasureOptions {
    return {
      shapes,
      measurer: m,
      ...(options.icons ? { icons: options.icons } : {}),
    };
  }

  /** One node measured on its own, as it would be in its document. */
  function measureNode(
    node: Parameters<MeasureNode>[0]
  ): ReturnType<MeasureNode> {
    if (!measurer) return null;
    const { group: _g, lifeline: _l, ...alone } = node;
    const one = measure(
      {
        version: 1,
        ...(picture?.doc.kind ? { kind: picture.doc.kind } : {}),
        nodes: [alone],
        edges: [],
      },
      measureOptions(measurer)
    );
    const size = one.sizes.nodes[0];
    const text = one.nodes[0];
    return size && text ? { size: { w: size.w, h: size.h }, text } : null;
  }

  /** A geometry for a diagram too large to route: boxes where the
   *  document puts them, frames fitted round them, and edges kept as they
   *  were drawn, carried where their ends moved, or straight. */
  function unrouted(doc: DiagramDoc, measured: Measured): Geometry {
    const vis = visibility(doc);
    const sizes = new Map(measured.sizes.nodes.map(s => [s.id, s]));
    const nodes: NodeBox[] = [];
    for (const n of doc.nodes) {
      const s = sizes.get(n.id);
      if (!vis.nodes.has(n.id) || !s || n.x === undefined || n.y === undefined)
        continue;
      nodes.push({ id: n.id, x: n.x, y: n.y, w: s.w, h: s.h });
    }
    const seed = new Picture(
      doc,
      measured,
      { nodes, groups: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } },
      sceneOptions,
      true,
      {
        viewBox: { x: 0, y: 0, w: 0, h: 0 },
        title: '',
        description: '',
        items: [],
      }
    );
    const groups = (doc.groups ?? [])
      .filter(g => vis.frames.has(g.id))
      .map(g => {
        const box = seed.box(g.id);
        return box ? { id: g.id, ...box } : null;
      })
      .filter(b => b !== null);
    const before = picture;
    const edges: EdgePath[] = [];
    const labels = new Map(measured.sizes.edgeLabels.map(l => [l.id, l]));
    for (const e of doc.edges) {
      if (!vis.edges.has(e.id)) continue;
      const a = seed.box(e.from);
      const b = seed.box(e.to);
      if (!a || !b) continue;
      const old = before?.edge(e.id);
      const wasA = before?.box(e.from);
      const wasB = before?.box(e.to);
      if (old && wasA && wasB) {
        const da = { x: a.x - wasA.x, y: a.y - wasA.y };
        const db = { x: b.x - wasB.x, y: b.y - wasB.y };
        const moves = (d: Point) => d.x !== 0 || d.y !== 0;
        edges.push(
          moves(da) || moves(db)
            ? carryPath(old, moves(da) ? da : null, moves(db) ? db : null)
            : old
        );
        continue;
      }
      const path = straightPath(e.id, a, b);
      const size = labels.get(e.id)?.label;
      const [p, q] = path.points as [Point, Point];
      if (size)
        path.label = {
          x: (p.x + q.x) / 2 - size.w / 2,
          y: (p.y + q.y) / 2 - size.h / 2,
          w: size.w,
          h: size.h,
        };
      edges.push(path);
    }
    const g = { nodes, groups, edges };
    return { ...g, bounds: boundsOf(g) };
  }

  function redraw(fit = false): void {
    if (fit) fitNext = true;
    wanted = true;
    if (!running) void run();
  }

  async function run(): Promise<void> {
    running = true;
    try {
      while (wanted && !destroyed) {
        wanted = false;
        const { doc, version } = store.getState();
        let drawn: Drawn | string | null;
        try {
          drawn = await draw(doc);
        } catch (e) {
          drawn = e instanceof Error ? e.message : String(e);
        }
        if (destroyed || drawn === null) return;
        if (wanted || store.getState().version !== version) {
          wanted = true;
          continue;
        }
        if (typeof drawn === 'string') {
          status = 'error';
          error = drawn;
          notify();
          continue;
        }
        let shown = doc;
        if (drawn.positions.length > 0) {
          writing = true;
          let out: ReturnType<DiagramStore['apply']>;
          try {
            out = store.apply(drawn.positions, {
              ifVersion: version,
              merge: true,
              source: 'host',
            });
          } finally {
            writing = false;
          }
          if (!out.ok || store.getState().version !== out.version) {
            wanted = true;
            continue;
          }
          shown = store.getState().doc;
        }
        const next = new Picture(
          shown,
          drawn.measured,
          drawn.geometry,
          sceneOptions,
          drawn.editable
        );
        if (drawn.positions.length > 0) {
          // The positions written are whole units, a fraction away from
          // where layout put the nodes: bring the picture to them.
          next.carry(next.move(shown).deltas);
          next.redrawAll();
        }
        adopt(next);
      }
    } finally {
      running = false;
    }
  }

  /** Shows a new picture. */
  function adopt(next: Picture): void {
    picture = next;
    routed = next.editable && next.geometry.edges.length <= limit;
    router = null;
    routerFor = null;
    index = null;
    status = 'ready';
    error = '';
    dirty.clear();
    setBounds();
    refreshOverlay();
    notify();
    warmUp();
  }

  /** Gives the viewport the picture's bounds. Only the first picture of a
   *  document is fitted; after that the view stays where the reader put
   *  it while the diagram changes under it. */
  function setBounds(): void {
    if (!picture) return;
    const bounds = toViewRect(picture.scene.viewBox);
    if (fitNext) {
      fitNext = false;
      viewport.setBounds(bounds);
      viewport.fit();
      return;
    }
    if (viewport.isFitted()) viewport.set(viewport.get());
    viewport.setBounds(bounds);
  }

  /** Builds the router while nothing else is happening, so the first drag
   *  does not wait for it. */
  function warmUp(): void {
    if (warmId || !routed) return;
    warmId = win.setTimeout(() => {
      warmId = 0;
      if (!destroyed && !press) ensureRouter();
    }, 50);
  }

  function ensureRouter(): EditRouter | null {
    if (!picture || !routed) return null;
    if (router && routerFor === picture) return router;
    router = createEditRouter(
      picture.doc,
      picture.geometry,
      picture.measured.sizes,
      { shapes }
    );
    routerFor = picture;
    return router;
  }

  function hitIndex(): DiagramIndex | null {
    if (!picture) return null;
    if (
      !index ||
      indexFor?.picture !== picture ||
      indexFor.version !== picture.version
    ) {
      index = createDiagramIndex(picture.doc, picture.geometry, {
        shapes,
        sizes: picture.measured.sizes,
      });
      indexFor = { picture, version: picture.version };
    }
    return index;
  }

  /** What is under a canvas point: what a gesture draws there, else the
   *  topmost part of the diagram, else nothing. */
  function targetAt(p: Point): Target {
    for (const g of gestures) {
      const t = g.hit?.(p);
      if (t) return t;
    }
    const hit = hitIndex()?.hitTest(p, {
      zoom: viewport.get().zoom,
      tolerance: HIT_TOLERANCE,
    });
    return hit ? { kind: 'element', hit } : { kind: 'empty' };
  }

  // Moving: the session's own batches.

  /** The document moved some nodes: boxes, frames and edges follow. */
  function moved(doc: DiagramDoc): void {
    const p = picture as Picture;
    const m = p.move(doc, measureNode);
    for (const id of m.ids) dirty.add(id);
    if (m.ids.size === 0) return;
    const r = routed ? ensureRouter() : null;
    if (r) {
      r.move(m.changes);
      if (current) waiting = true;
    } else for (const id of p.carry(m.deltas)) dirty.add(id);
  }

  function takePaths(paths: readonly EdgePath[]): void {
    for (const id of (picture as Picture).setPaths(paths)) dirty.add(id);
  }

  /** Draws what changed. */
  function flush(): void {
    if (!picture || dirty.size === 0) return;
    picture.redraw(dirty);
    dirty.clear();
    refreshOverlay();
    notify();
  }

  function runMine<A>(gesture: Gesture, command: Command<A>, args: A): void {
    mine = true;
    try {
      gesture.run(command, args);
    } finally {
      mine = false;
    }
  }

  function schedule(): void {
    if (!frameId && !destroyed) frameId = win.requestAnimationFrame(frame);
  }

  /** One frame: the running gesture's, a frame's worth of routing, what
   *  changed drawn, and what is under a pointer that is not pressed. */
  function frame(): void {
    frameId = 0;
    const start = now();
    if (press) press.gesture.frame?.();
    if (current) {
      if (waiting && router) {
        const step = router.step(() => now() - start > budget);
        takePaths(step.changed);
        waiting = !step.done;
      }
      flush();
      if (waiting) schedule();
    }
    if (hoverPending && !press) {
      const t = targetAt(hoverPending);
      for (const g of gestures) g.hover?.(hoverPending, t);
      hoverPending = null;
      hoverTarget = t;
      const id = t.kind === 'element' ? t.hit.id : null;
      refreshCursor();
      if (id !== hover) {
        hover = id;
        if (refreshOverlay()) notify();
      }
    }
  }

  // Live edits.

  function openEdit(): LiveEdit | null {
    if (!picture?.editable || current || destroyed) return null;
    ensureRouter();
    const gesture = store.gesture();
    const before = picture.snapshot();
    const edit: OpenEdit = {
      gesture,
      get open() {
        return current === edit && gesture.open;
      },
      run(command, args) {
        if (current === edit) runMine(gesture, command, args);
      },
      commit() {
        if (current !== edit) return;
        current = null;
        // Frames the gesture fitted round a nesting of its own are fitted
        // again from the document, as layout fits them.
        const regrouped = picture?.regrouped === true;
        settleMoves();
        gesture.commit();
        if (regrouped) redraw();
      },
      cancel() {
        if (current !== edit) return;
        current = null;
        waiting = false;
        restoring = true;
        try {
          gesture.cancel();
        } finally {
          restoring = false;
        }
        before.doc = store.getState().doc;
        picture = before;
        router = null;
        routerFor = null;
        dirty.clear();
        refreshOverlay();
        notify();
        warmUp();
      },
    };
    current = edit;
    return edit;
  }

  /** Finishes a move: edges routed exactly, the whole scene built once
   *  with its bounds. */
  function settleMoves(): void {
    waiting = false;
    if (!picture) return;
    if (routed && router && routerFor === picture) takePaths(router.settle());
    if (routed) {
      // Cheap below the routing limit, and it gives the background and
      // the view box their new size.
      dirty.clear();
      picture.redrawAll();
      refreshOverlay();
      notify();
    } else flush();
    setBounds();
  }

  function commitNudge(): void {
    if (!nudge) return;
    const n = nudge;
    nudge = null;
    win.clearTimeout(n.timer);
    n.gesture.commit();
  }

  /** Lets go of the press in progress, if any, keeping what it did. */
  function endPress(): void {
    pressAbort?.abort();
    pressAbort = null;
    const pr = press;
    press = null;
    const edit = current;
    current = null;
    waiting = false;
    if (edit?.gesture.open) edit.gesture.commit();
    // The gesture forgets the press; its edit is already closed, so this
    // takes nothing back.
    pr?.gesture.cancel?.();
  }

  // Pointer.

  function onPointerDown(e: PointerEvent): void {
    if (destroyed || press || !picture) return;
    if (e.button !== 0 || pans(e)) return;
    commitNudge();
    const at = viewport.toContent(e.clientX, e.clientY);
    const input = { ...inputOf(e, at), target: targetAt(at), tool };
    hover = null;
    hoverPending = null;
    const gesture = gestures.find(g => g.press?.(input) === true);
    if (!gesture) return;
    press = {
      gesture,
      pointerId: e.pointerId,
      start: { x: e.clientX, y: e.clientY },
      moved: false,
      dead: false,
    };
    pressAbort = new AbortController();
    const signal = pressAbort.signal;
    win.addEventListener('pointermove', onPressMove, { signal });
    win.addEventListener('pointerup', onPressUp, { signal });
    win.addEventListener('pointercancel', onPressCancel, { signal });
    win.addEventListener('keydown', onPressKey, { signal, capture: true });
    refreshCursor();
    if (refreshOverlay()) notify();
  }

  function onPressMove(e: PointerEvent): void {
    const pr = press;
    if (!pr || e.pointerId !== pr.pointerId || pr.dead) return;
    if (!pr.moved) {
      if (!pastThreshold(pr.start, { x: e.clientX, y: e.clientY })) return;
      pr.moved = true;
      try {
        element.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone.
      }
    }
    pr.gesture.move?.(inputOf(e, viewport.toContent(e.clientX, e.clientY)));
  }

  function onPressUp(e: PointerEvent): void {
    const pr = press;
    if (!pr || e.pointerId !== pr.pointerId) return;
    pressAbort?.abort();
    pressAbort = null;
    press = null;
    if (frameId) {
      win.cancelAnimationFrame(frameId);
      frameId = 0;
    }
    if (!pr.dead)
      pr.gesture.end?.(
        inputOf(e, viewport.toContent(e.clientX, e.clientY)),
        pr.moved
      );
    // Edges still waiting for routes, or a hover that came meanwhile.
    if (waiting || hoverPending) schedule();
    refreshCursor();
  }

  function onPressCancel(e: PointerEvent): void {
    const pr = press;
    if (!pr || e.pointerId !== pr.pointerId) return;
    pressAbort?.abort();
    pressAbort = null;
    press = null;
    pr.gesture.cancel?.();
    refreshCursor();
    if (refreshOverlay()) notify();
  }

  function onPressKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !press) return;
    e.preventDefault();
    e.stopPropagation();
    press.dead = true;
    press.gesture.cancel?.();
  }

  function onHoverMove(e: PointerEvent): void {
    if (press || e.pointerType === 'touch') return;
    hoverPending = viewport.toContent(e.clientX, e.clientY);
    schedule();
  }

  function onLeave(): void {
    for (const g of gestures) g.hover?.(null, null);
    hoverPending = null;
    hoverTarget = null;
    refreshCursor();
    if (hover !== null) {
      hover = null;
      if (refreshOverlay()) notify();
    }
  }

  function onDoubleClick(e: MouseEvent): void {
    if (destroyed || press || !picture || e.button !== 0) return;
    const at = viewport.toContent(e.clientX, e.clientY);
    const input = { ...inputOf(e, at), target: targetAt(at), tool };
    for (const g of gestures)
      if (g.doubleClick?.(input)) {
        e.preventDefault();
        return;
      }
  }

  // Keys.

  /** Offers a key to the running gesture, then to every gesture. */
  function offerKey(e: KeyboardEvent, down: boolean): boolean {
    if (press?.gesture.key?.(e, down)) return true;
    return gestures.some(g => g !== press?.gesture && g.key?.(e, down));
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || destroyed) return;
    if (offerKey(e, true)) return;
    const action = keymap(e);
    if (action) {
      // A chord bound to a command is the editor's even when the command
      // has nothing to do now; the others fall through when they do
      // nothing, so an arrow with nothing selected pans.
      if (perform(action) || action.type === 'command') e.preventDefault();
    } else if (e.repeat && !isEditableTarget(e.target) && keymap.find?.(e))
      e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (destroyed) return;
    offerKey(e, false);
  }

  function onBlur(): void {
    for (const g of gestures) g.blur?.();
    commitNudge();
  }

  function nudgeBy(dx: number, dy: number): boolean {
    if (!picture?.editable || press) return false;
    if (store.getState().selection.length === 0) return false;
    if (!nudge) {
      ensureRouter();
      nudge = { gesture: store.gesture(), timer: 0 };
    }
    runMine(nudge.gesture, moveBy, { by: { x: dx, y: dy } });
    settleMoves();
    win.clearTimeout(nudge.timer);
    nudge.timer = win.setTimeout(commitNudge, NUDGE_RUN_MS);
    return true;
  }

  function perform(action: EditorAction): boolean {
    if (destroyed) return false;
    const st = store.getState();
    switch (action.type) {
      case 'delete':
        if (st.selection.length === 0) return false;
        commitNudge();
        store.run(deleteElements, {});
        return true;
      case 'undo':
        commitNudge();
        store.undo();
        return true;
      case 'redo':
        commitNudge();
        store.redo();
        return true;
      case 'select-all':
        commitNudge();
        store.selectAll();
        return true;
      case 'escape':
        if (current) {
          if (press) press.dead = true;
          const pr = press;
          // The gesture lets go of its edit, which puts everything back.
          if (pr) pr.gesture.cancel?.();
          else current.cancel();
          return true;
        }
        commitNudge();
        if (st.selection.length === 0 && st.entered === null) return false;
        store.clearSelection();
        return true;
      case 'nudge':
        return nudgeBy(action.dx, action.dy);
      case 'command': {
        const entry = commands.get(action.name);
        if (!entry || press) return false;
        commitNudge();
        const out = store.run(
          entry.run as Command<unknown>,
          action.args ?? NO_ARGS
        );
        return out.ok && out.changed;
      }
    }
  }

  function setTool(next: string): void {
    if (next === tool || destroyed) return;
    tool = next;
    refreshCursor();
    notify();
  }

  redraw(true);

  const extensionContext: ExtensionContext = {
    toCanvas: (x, y) => viewport.toContent(x, y),
    perform,
    geometry: () => picture?.geometry ?? null,
  };
  const detach = (options.extensions ?? []).map(attach =>
    attach(element, store, extensionContext)
  );
  if (options.clipboard !== false)
    detach.push(
      attachClipboard(element, store, {
        toCanvas: extensionContext.toCanvas,
        visibleRect: () => viewport.visibleRect(),
        shapes,
        ...(options.measurer ? { measurer: options.measurer } : {}),
        ...(options.icons ? { icons: options.icons } : {}),
        ...(options.worker !== undefined ? { worker: options.worker } : {}),
        ...(options.onClipboard ? { onResult: options.onClipboard } : {}),
      })
    );

  return {
    store,
    viewport,
    getStatus: () => status,
    getError: () => error,
    getScene: () => {
      let scene = picture?.shown() ?? null;
      for (const g of gestures) if (scene && g.scene) scene = g.scene(scene);
      return scene;
    },
    getGeometry: () => picture?.geometry ?? null,
    getOverlay: () => overlay,
    getAnnouncement: () => announcement,
    getTool: () => tool,
    setTool,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    perform,
    field(event) {
      if (destroyed) return 'pass';
      for (const g of gestures) {
        const reply = g.field?.(event);
        if (reply) return reply;
      }
      return 'pass';
    },
    destroy() {
      if (destroyed) return;
      for (const off of detach.reverse()) off();
      // A drag still going is taken back; a run of nudges is kept.
      if (current) perform({ type: 'escape' });
      commitNudge();
      destroyed = true;
      endPress();
      layoutAbort.abort();
      abort.abort();
      if (frameId) win.cancelAnimationFrame(frameId);
      frameId = 0;
      if (warmId) win.clearTimeout(warmId);
      warmId = 0;
      offView();
      offOps();
      offChange();
      offSelection();
      viewport.destroy();
      if (addedTabIndex) element.removeAttribute('tabindex');
      element.style.cursor = '';
      listeners.clear();
      router = null;
      index = null;
      picture = null;
    },
  };
}
