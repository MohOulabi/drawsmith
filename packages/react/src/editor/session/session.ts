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
  type DefinitionsError,
  type DiagramDoc,
  type DiagramEdge,
  definitionsError,
  type EdgePath,
  type Geometry,
  type Id,
  type NodeBox,
  type Point,
  type Rect,
  type Rule,
  registriesOf,
  type ShapeRegistry,
  type TextMeasurer,
  withCorners,
} from '@drawsmith/core';
import {
  createDiagramIndex,
  type DiagramIndex,
} from '@drawsmith/core/diagram-index';
import {
  type AutoLayoutArgs,
  addChild,
  addConnectedNode,
  addSibling,
  ancestors,
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
  type CanConnect,
  type Command,
  type CommandRegistry,
  commandRegistry,
  connectedSelection,
  contentsSelection,
  contextFor,
  type DiagramStore,
  type EditPolicy,
  editorGrid,
  elementStyle,
  type Gesture,
  keptBends,
  kindSelection,
  lookup,
  type MovedBox,
  moveBy,
  type Op,
  placesByPosition,
  policyAllows,
  policyRefusal,
  type ReplaceOp,
  type ResizeByArgs,
  resizeBy,
  type StylePatch,
  styleSelection,
  type TidyArgs,
  tidy,
  tidySelection,
  unitOf,
} from '@drawsmith/core/edit';
import type { FontSet } from '@drawsmith/core/font-set';
import {
  type LayoutNote,
  type LayoutWorkerFactory,
  layoutDoc,
} from '@drawsmith/core/layout';
import {
  createEditRouter,
  type EditRouter,
  fixedEnd,
} from '@drawsmith/core/routing/edit';
import {
  type BuildSceneOptions,
  DEFAULT_THEME,
  type Measured,
  type MeasureOptions,
  markScene,
  measure,
  type Scene,
  type SceneTransform,
  type Theme,
  visibility,
} from '@drawsmith/core/svg';
import { keyedTheme } from '../../diagram/input-key';
import {
  createMarks,
  isMarkStore,
  type MarkStore,
  type Marks,
} from '../../diagram/marks';
import { attachClipboard, type ClipboardResult } from '../clipboard';
import { createKeymap, DEFAULT_BINDINGS, detectPlatform } from '../keys';
import { isEditableTarget } from '../keys/chord';
import { DEFAULT_LABELS, type Labels, stepLabel } from '../labels';
import {
  createViewport,
  fitView,
  lowestZoom,
  type Viewport,
  type ViewportController,
} from '../viewport';
import { layOutAgain } from './auto-layout';
import {
  carryPath,
  labeled,
  straightPath,
  throughPath,
  withSetLabel,
} from './carry';
import {
  type ConnectedAsk,
  createConnectedNodes,
  type NewNodeRequest,
  type PortClickOptions,
  type PortClickRequest,
} from './connected';
import type { ConnectionRefusal } from './connection-refusal';
import type { EditorExtension, ExtensionContext } from './extension';
import type { FieldEvent, FieldReply } from './field';
import {
  GESTURES,
  type GestureContext,
  type LiveEdit,
  type PointerInput,
  type PressInput,
  type SessionGesture,
  type Target,
} from './gestures';
import { CONNECT_MANY_TOOL, CONNECT_TOOL } from './gestures/connect';
import { frameUnder } from './gestures/drop';
import { createMarquee } from './gestures/marquee';
import { PAN_TOOL } from './gestures/pan';
import {
  isPlace,
  type NodeSpec,
  PLACE_TOOL,
  type PlaceControls,
} from './gestures/place';
import { leastSize } from './gestures/resize';
import {
  isTextEdit,
  TEXT_TOOL,
  type TextGesture,
  typesCharacter,
} from './gestures/text';
import { edgeRouting } from './gestures/waypoints';
import { type Glide, planGlide } from './glide';
import { hintAt, hintKey } from './hints';
import type { EditorAction, KeyInput, SessionKeymap } from './keymap';
import {
  EMPTY_OVERLAY,
  type GestureOverlay,
  type Overlay,
  overlayOf,
  sameOverlay,
} from './overlay';
import type { EditorBaseOptions, SessionDefinitions } from './parts';
import { boundsOf, type MeasureNode, Picture } from './picture';
import { createRouteMemory } from './routes';
import {
  describeSelection,
  pastThreshold,
  pressClick,
  pressDown,
  type SelectionChange,
} from './selection';
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_SLOP,
  LONG_PRESS_MS,
  type PointerKind,
  TOUCH_SLOP,
  touchHandleAt,
} from './touch';
import { boxesOf, isMindMap, type WalkMove, walkSelection } from './walk';

/** Options of `createEditor`: the options every editing consumer takes
 *  (see `EditorBaseOptions`; `theme`, `fontSet`, `transformScene` and the definitions
 *  in `SessionDefinitions` can be changed later, in place), what a person may
 *  do (see `EditPolicy`: given here, it is written into the store, which
 *  holds it; absent, the store's stands), and the session's own. */
export interface EditorOptions extends EditorBaseOptions, EditPolicy {
  /** The document and its history. */
  store: DiagramStore;
  /** Measures label text. Absent: the default font tables, loaded on
   *  first use. With `fontSet`, measures what the set does not. */
  measurer?: TextMeasurer;
  /** Which key does what. Absent: the default bindings for this platform
   *  (`DEFAULT_BINDINGS`). */
  keymap?: SessionKeymap;
  /** Copy, cut and paste on the element. Absent or true: on. False: off,
   *  for a host with a clipboard of its own. */
  clipboard?: boolean;
  /** Told what each copy, cut and paste did, to say so to the user. */
  onClipboard?: (result: ClipboardResult) => void;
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
  /** What the editor says. Absent: the English defaults. */
  labels?: Labels;
  /** Whether the text of an element may be edited where it is drawn:
   *  false for an element whose label the canvas's own content layer
   *  replaced, since there is no drawn label to put a field over. It only
   *  ever says no; `abilities.editText` is what a host gives.
   *  @internal */
  textEditable?: (id: Id) => boolean;
}

/** A request for a context menu, for a host to draw one. */
export interface ContextMenuRequest {
  /** Where to open it on screen, in client pixels. */
  readonly client: Point;
  /** The same point in canvas units. */
  readonly at: Point;
  /** What is under it: for a key, the one selected element, else
   *  nothing. */
  readonly target: Target;
  /** The selection the menu acts on, after the press that asked for it
   *  changed it. */
  readonly selection: readonly Id[];
  /** How it was asked for: a right click, the ContextMenu key or
   *  Shift+F10, or a long press. */
  readonly input: 'pointer' | 'keyboard' | 'touch';
  /** For a key, the selection's box on screen in client pixels, so a
   *  menu can open beside what it acts on instead of over it. Absent for
   *  a pointer, and when nothing drawn is selected. */
  readonly anchor?: Rect;
}

/**
 * A double click, or a double tap, on empty canvas or a drawn frame's
 * body, which no gesture took: for a host to answer, as the design
 * system's editor does by placing a node there. Raised only with the
 * select tool, in a diagram whose nodes are placed where they are drawn
 * (not a sequence diagram or a mind map), and only while someone listens.
 */
export interface DoubleClickRequest {
  /** Where it was on screen, in client pixels. */
  readonly client: Point;
  /** The same point in canvas units. */
  readonly at: Point;
  /** The innermost drawn frame whose body it was on; absent on open
   *  canvas. */
  readonly frame?: Id;
  /** A mouse or pen, or a finger. */
  readonly input: 'pointer' | 'touch';
}

/** Whether there is anything to show yet. */
export type EditorStatus = 'loading' | 'ok' | 'error';

/** An editing session; see `createEditor`. */
export interface EditorSession {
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
  /** The picture an export draws: the scene `getScene` gives with the
   *  current marks drawn into it in the theme's styles (see `markScene`
   *  in `@drawsmith/core/svg`), so a picture made during a run shows the
   *  state the person sees, as a still drawing. The scene itself when
   *  nothing marked is styled. */
  getMarkedScene(): Scene | null;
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
  /** The shapes nodes are drawn with. */
  readonly shapes: ShapeRegistry;
  /** The theme the session measures and draws with, when it was given
   *  one or its font set gives theme keys (then with the set's families
   *  first in their stacks); exports draw in it too. */
  readonly theme?: Theme | undefined;
  /** The font set the session measures with, if any; exports draw with
   *  it too. */
  readonly fontSet?: FontSet | undefined;
  /** Measures and draws the document again with another font set
   *  (undefined: none), as `setTheme` does. */
  setFontSet(fontSet: FontSet | undefined): void;
  /** What measuring and layout said about the picture shown, as the
   *  viewer's warnings from layout: fonts no face measured
   *  (`font-not-measured`), weights and styles a family has no face for
   *  (`font-face-missing`), and layout's own notes. Listeners are told
   *  when they change. */
  getWarnings(): readonly LayoutNote[];
  /** Measures and draws the document again in another theme (undefined:
   *  the default), keeping the selection, the history and the view. A
   *  gesture in progress ends as Escape would end it. */
  setTheme(theme: Theme | undefined): void;
  /** Draws the scene again with another scene transform (undefined:
   *  none), from where everything is now, without laying it out again. */
  setSceneTransform(transform: SceneTransform | undefined): void;
  /** Replaces what the editor says. */
  setLabels(labels: Labels): void;
  /** The lowest and highest zoom the view allows now. */
  zoomLimits(): { min: number; max: number };
  /** Shows the selected elements whole in the middle of the view, with
   *  48 px round them, gliding there as `fit` does (a jump under reduced
   *  motion). A small selection is shown no larger than its natural size;
   *  asked again with the same selection while the view is still where
   *  the last call left it, it fills the view, up to 400%. False when
   *  nothing drawn is selected. */
  fitSelection(): boolean;
  /** Brings the drawn elements among `ids` into view with 48 px round
   *  them when any of them is out of view, gliding as the keyboard walk
   *  does (a jump under reduced motion), keeping the zoom; what does not
   *  fit is centred. False when none of them is drawn. */
  reveal(ids: readonly Id[]): boolean;
  /** Adding nodes by click, by dragging in, or in the middle of the
   *  view. */
  readonly place: PlaceControls;
  /** The context menu asked for and not closed yet, or null. */
  getContextMenu(): ContextMenuRequest | null;
  /** Asks for a context menu over the selection, as the ContextMenu key
   *  does; false when nobody listens for one. */
  openContextMenu(): boolean;
  /** Says the menu asked for is closed. */
  closeContextMenu(): void;
  /** Calls `listener` with each context menu asked for. While anyone
   *  listens, a right click is the editor's and the browser's own menu
   *  stays shut; with nobody listening, it is the browser's. */
  onContextMenu(listener: (request: ContextMenuRequest) => void): () => void;
  /** Calls `listener` with each double click (or double tap) on empty
   *  canvas that no gesture took. While anyone listens it is raised and
   *  the browser's own reading of it is kept from the page; with nobody
   *  listening, such a double click does what it did before. */
  onDoubleClick(listener: (request: DoubleClickRequest) => void): () => void;
  /** The node asked for where a new line was dropped on empty canvas,
   *  and not answered yet, or null. */
  getNewNodeRequest(): NewNodeRequest | null;
  /** Calls `listener` with each node asked for where a new line is
   *  dropped on empty canvas. Only while anyone listens is it asked for;
   *  with nobody listening, such a drop does nothing. */
  onNewNodeRequest(listener: (request: NewNodeRequest) => void): () => void;
  /** Calls `listener` with each click (or tap) on a node's connection
   *  point, once the press has ended. Only while anyone listens is it
   *  raised; with nobody listening, such a click does nothing. With
   *  `ghost`, while the pointer is on a point `Overlay.ghost` shows where a
   *  connected copy of the node would go. */
  onPortClick(
    listener: (request: PortClickRequest) => void,
    options?: PortClickOptions
  ): () => void;
  /** The kind of pointer last pressed on the canvas; `mouse` until one
   *  is. A host may draw larger targets after a touch. */
  getPointerType(): PointerKind;
  /** Gives the element keyboard focus, so its keys are the session's
   *  again (after a menu or a dialog closes, say). */
  focus(): void;
  /** Calls `listener` when a key bound to the host's own action `name`
   *  (`{ type: 'host', name }`) is pressed on the element. The key's
   *  default is prevented when a listener returns anything but false. */
  onAction(name: string, listener: () => unknown): () => void;
  /** The colours the canvas draws with where its element sits: the
   *  nearest `data-drawsmith-mode` (which the canvas writes for its
   *  `colors`) or `data-theme`, or `dark` or `light` class, else light, as
   *  `theme.css` reads them. */
  getColorMode(): 'light' | 'dark';
  /** True while an auto layout is being laid out; the canvas stays live
   *  meanwhile. */
  isBusy(): boolean;
  /** The last movement of Tidy up or Auto layout, for a binding to animate once, before the
   *  browser paints the new scene; null when there is none. */
  getGlide(): Glide | null;
  /** True once `copyStyle` has kept a style, which `pasteStyle` can
   *  give the selection. */
  hasCopiedStyle(): boolean;
  /** Gives the store another `canConnect` (undefined: none), keeping the
   *  rest of its policy. */
  setCanConnect(canConnect: CanConnect | undefined): void;
  /** The last connection `canConnect` refused at a drop or for a command,
   *  until the next press or connection; listeners are told when it
   *  changes. */
  getConnectionRefusal(): ConnectionRefusal | null;
  /** The host's marks on drawn elements, which the canvas draws as
   *  `data-drawsmith-mark` without building the scene again. */
  readonly marks: MarkStore;
  /** Replaces every mark; see `MarkStore.set`. */
  setMarks(marks: Marks): void;
  /** The host's own rules, as given; see `EditingOptions.rules`. */
  readonly rules: readonly Rule[];
  /** Takes the host's definitions again, in place: another list of shapes or
   *  layouts, or other icons, measures and lays the document out again
   *  as `setTheme` does, keeping the selection, the history and the view;
   *  other rules or commands change nothing drawn. Another list of
   *  extensions takes off those no longer in it and attaches those new to
   *  it, by identity, leaving the rest attached. The same values change
   *  nothing. Every list is checked first: one that cannot be used throws
   *  an error naming each problem, and nothing changes. */
  setDefinitions(definitions: SessionDefinitions): void;
}

/** Room round the diagram when it is fitted, in pixels. */
const FIT_PADDING = 24;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** Slack round thin lines for the pointer, in screen pixels. */
const HIT_TOLERANCE = 5;
/** How long the ring of a long press stays, in milliseconds. */
const HOLD_RING_MS = 600;
/** A `dblclick` or `contextmenu` this soon after a finger lifted is the
 *  browser's own reading of that touch, which the session has read
 *  already, in milliseconds. */
const TOUCH_ECHO_MS = 800;
/** Arrow presses closer together than this are one undo step. */
const NUDGE_RUN_MS = 600;

/** How the actions that walk the selection move it. */
const WALKS: Record<string, [WalkMove, boolean]> = {
  selectNext: ['next', false],
  selectPrevious: ['previous', false],
  extendNext: ['next', true],
  extendPrevious: ['previous', true],
  selectLeft: ['left', false],
  selectRight: ['right', false],
  selectUp: ['up', false],
  selectDown: ['down', false],
  selectInside: ['inside', false],
  selectOutside: ['outside', false],
  followEdge: ['edge', false],
};

/** Room kept between an element a walk reaches and the edge of the
 *  view, in screen pixels. */
const REVEAL_MARGIN = 48;
/** How far a second `fitSelection` may zoom in, past natural size. */
const FIT_AGAIN_ZOOM = 4;
const DEFAULT_ROUTE_BUDGET = 6;
const DEFAULT_ROUTE_LIMIT = 300;
/** The registries for a host's definitions, every list checked first: one that
 *  cannot be used throws an error naming each problem in every list. */
function usableDefinitions(definitions: SessionDefinitions): {
  shapes: ShapeRegistry;
  commands: CommandRegistry;
} {
  const problems: string[] = [];
  const take = <R>(make: () => R): R | undefined => {
    try {
      return make();
    } catch (error) {
      problems.push(...((error as Partial<DefinitionsError>).problems ?? []));
      return undefined;
    }
  };
  const read = take(() => registriesOf(definitions));
  const commands = take(() => commandRegistry(definitions.commands));
  if (!read || !commands) throw definitionsError(problems);
  return { shapes: read.shapes, commands };
}

/** Whether a picture laid out this way can be edited, its places written
 *  into the document: a host's own layout's can. */
function editableMethod(method: string): boolean {
  return EDITABLE_METHODS.includes(method) || method.startsWith('custom:');
}

const NO_RULES: readonly Rule[] = [];

const EDITABLE_METHODS: readonly string[] = [
  'layered',
  'arranged',
  'positions',
  'tree',
];
const NO_ARGS: object = Object.freeze({});
/** Scenes with more items than this draw what only moved by a transform
 *  while it is edited, and build it again afterwards; see
 *  `Picture.carryShifted`. The viewer's culling threshold. */
const SHIFT_ABOVE = 1500;
/** How long a drag rests before its routes are finished, in ms: what is
 *  shown then is what the drop keeps. */
const REST_MS = 120;
/** The most edges routed after a move in a diagram too large to route
 *  while it is edited: about the edges of a dozen nodes, a few frames of
 *  work at 2,000 nodes. More keep the routes they were carried with. */
const REROUTE_LIMIT = 48;

/** The arrange commands, whose step may take nodes across the lines. */
const CROSSING_COMMANDS: ReadonlySet<string> = new Set([
  'bringForward',
  'sendBackward',
  'bringToFront',
  'sendToBack',
]);

/** Ops that only move things in `doc`: a drag, a nudge, or their undoing,
 *  which puts back the elements as they were. */
function onlyMoves(ops: readonly Op[], doc: DiagramDoc): boolean {
  return ops.every(
    op =>
      op.op === 'move' ||
      (op.op === 'update' &&
        op.set === undefined &&
        op.unset?.every(k => EDGE_PLACE.includes(k)) === true) ||
      (op.op === 'replace' && replacesPlace(op, doc))
  );
}

/** Whether two lists of waypoints are the same points. */
function sameWaypoints(
  a: readonly Point[] | undefined,
  b: readonly Point[] | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((p, i) => p.x === b[i]?.x && p.y === b[i]?.y);
}

/** The edges of `doc` whose waypoints, or places along their sides,
 *  differ from those in `was`. */
function rebent(was: DiagramDoc, doc: DiagramDoc): DiagramEdge[] {
  if (was.edges === doc.edges) return [];
  const out: DiagramEdge[] = [];
  doc.edges.forEach((e, i) => {
    const o = was.edges[i]?.id === e.id ? was.edges[i] : undefined;
    const old = o ?? was.edges.find(x => x.id === e.id);
    if (
      old &&
      old !== e &&
      (!sameWaypoints(old.waypoints, e.waypoints) ||
        old.fromAt !== e.fromAt ||
        old.toAt !== e.toAt)
    )
      out.push(e);
  });
  return out;
}

/** Whether an edge is drawn with square corners. */
function isSquare(doc: DiagramDoc, e: DiagramEdge): boolean {
  return edgeRouting(doc, e) === 'orthogonal';
}

/** Whether a `replace` changes only where a node or frame is, or an
 *  edge's bend points and the places of its ends along their sides, as
 *  undoing a move does. */
function replacesPlace(op: ReplaceOp, doc: DiagramDoc): boolean {
  const el = (op.node ?? op.group ?? op.edge) as unknown as Rec | undefined;
  const was =
    el && (lookup(doc, el.id as Id)?.el as unknown as Rec | undefined);
  if (!was) return false;
  const free = op.edge ? EDGE_PLACE : BOX_PLACE;
  for (const k in el) if (!free.includes(k) && el[k] !== was[k]) return false;
  for (const k in was) if (!free.includes(k) && !(k in el)) return false;
  return true;
}
type Rec = Record<string, unknown>;
const BOX_PLACE: readonly string[] = ['x', 'y'];
const EDGE_PLACE: readonly string[] = ['waypoints', 'fromAt', 'toAt'];

function sameRect(a: Rect | undefined, b: Rect): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** Whether every visible node has a position. */
function allPlaced(doc: DiagramDoc): boolean {
  return doc.nodes.every(
    n => n.hidden || (n.x !== undefined && n.y !== undefined)
  );
}

let tables: Promise<TextMeasurer> | undefined;
let fontSets: Promise<typeof import('@drawsmith/core/font-set')> | undefined;

/** The font set's measurer over `base`, its entry loaded on first use. */
async function setMeasurer(
  base: TextMeasurer,
  set: FontSet
): Promise<TextMeasurer> {
  if (!fontSets) {
    fontSets = import('@drawsmith/core/font-set');
    fontSets.catch(() => {
      fontSets = undefined;
    });
  }
  return (await fontSets).fontSetMeasurer(set, base);
}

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
  /** What measuring and layout said. */
  notes: LayoutNote[];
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
  /** A finger, with how the press went down and the selection before it,
   *  for a long press and for a pinch that takes the press over. */
  touch?: {
    down: PressInput;
    selection: readonly Id[];
    entered: Id | null;
  };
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
 * with the wheel, zoom. Keys reach the session only while the element has
 * focus.
 *
 * Touch: a tap selects as a click does and a double tap as a double
 * click; one finger drags an element, or pans over empty canvas; a long
 * press asks for the context menu on an element, and on empty canvas
 * starts the selection rectangle; two fingers pinch and pan, and a second
 * finger takes back a drag the first had begun. Handles have hit areas a
 * finger can find. Shift, Alt and Cmd have no touch equivalent.
 */
export function createEditor(
  element: SVGSVGElement,
  options: EditorOptions
): EditorSession {
  const { store } = options;
  /** The host's definitions in hand: each list as given, and the registries
   *  made from them, all checked before anything starts. */
  let given: SessionDefinitions = {
    shapes: options.shapes,
    layouts: options.layouts,
    icons: options.icons,
    rules: options.rules,
    commands: options.commands,
    extensions: options.extensions,
  };
  let { shapes: givenShapes, commands } = usableDefinitions(given);
  const keymap: SessionKeymap =
    options.keymap ??
    createKeymap(DEFAULT_BINDINGS, { platform: detectPlatform() });
  const budget = options.routeBudget ?? DEFAULT_ROUTE_BUDGET;
  const limit = options.routeLimit ?? DEFAULT_ROUTE_LIMIT;
  /** The theme the host gave, and the font set. */
  let givenTheme = options.theme;
  let fontSet = options.fontSet;
  /** The theme measured and drawn with: the host's, with the keys the
   *  font set gives. */
  const themeOf = (): Theme | undefined =>
    fontSet && Object.keys(fontSet.keys).length
      ? keyedTheme(givenTheme ?? DEFAULT_THEME, fontSet)
      : givenTheme;
  let theme = themeOf();
  let refusal: ConnectionRefusal | null = null;
  // What a person may do is the store's; given here, it is written there.
  if (
    options.abilities !== undefined ||
    options.readOnly !== undefined ||
    options.canConnect !== undefined
  )
    store.setPolicy({
      abilities: options.abilities,
      readOnly: options.readOnly,
      canConnect: options.canConnect,
    });
  const givenMarks = options.marks;
  const marks =
    givenMarks && isMarkStore(givenMarks) ? givenMarks : createMarks();
  if (givenMarks && !isMarkStore(givenMarks)) marks.set(givenMarks);
  /** The measurer of the font set in hand, made once per set and base. */
  let setMeasured: {
    set: FontSet;
    base: TextMeasurer;
    m: TextMeasurer;
  } | null = null;
  /** What the last drawing from the document said. */
  let warnings: readonly LayoutNote[] = [];
  /** The shapes on the theme's corner scale: layout, routing, hit testing
   *  and the scene all read their outlines from this one registry. */
  let shapes = withCorners(givenShapes, theme?.node.radii);
  /** What every picture builds its scene with; `setTheme` and
   *  `setSceneTransform` change it in place, so pictures already made
   *  build with it too. */
  const sceneOptions: BuildSceneOptions = {
    shapes,
    ...(theme ? { theme } : {}),
    ...(options.transformScene
      ? { transformScene: options.transformScene }
      : {}),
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
  /** The node being placed when listeners were last told, and how to
   *  read it once the gestures are made. */
  let lastPlaced: NodeSpec | null = null;
  let placed: (() => NodeSpec | null) | null = null;
  let router: EditRouter | null = null;
  let routerFor: Picture | null = null;
  let index: DiagramIndex | null = null;
  let indexFor: { picture: Picture; version: number } | null = null;
  let tool = 'select';
  /** The measurer, once loaded. */
  let measurer: TextMeasurer | null = options.measurer ?? null;
  let labels: Labels = options.labels ?? DEFAULT_LABELS;
  let menu: ContextMenuRequest | null = null;
  const menuListeners = new Set<(request: ContextMenuRequest) => void>();
  const doubleListeners = new Set<(request: DoubleClickRequest) => void>();
  let pointerType: PointerKind = 'mouse';
  /** Fingers down on the canvas, by pointer id, in client pixels. */
  const touches = new Map<number, Point>();
  let touchAbort: AbortController | null = null;
  /** Two or more fingers went down: the view has them until all lift. */
  let pinching = false;
  let lastTouchUp = Number.NEGATIVE_INFINITY;
  let lastTap: { at: Point; time: number } | null = null;
  let holdTimer = 0;
  let holdRing: Point | null = null;
  let holdRingTimer = 0;
  /** Where a pan by one finger last was, in client pixels. */
  let panLast: Point = { x: 0, y: 0 };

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
  /** Where the pointer was when it came onto the handle under it, which
   *  the hint is drawn by, and which handle that was. */
  let hintPoint: Point | null = null;
  let hintFor = '';
  let cursor = '';
  /** Items whose scene records must be built again. */
  const dirty = new Set<Id>();
  /** Items were drawn moved since the last flush. */
  let reshifted = false;
  /** Nodes moved since their edges were last routed, in a diagram too
   *  large to route while it is edited; see `rerouteStep`. */
  const movedSince = new Set<Id>();
  /** Edges waiting to be routed after a move. */
  let reroute: Id[] | null = null;
  let rerouteBatch = 2;
  let frameId = 0;
  let warmId = 0;

  /** An auto layout being laid out: cancelled by the next one. */
  let autoAbort: AbortController | null = null;
  /** The picture a tidy or an auto layout started from, while its
   *  result is drawn. */
  let glideFrom: Picture | null = null;
  let glide: Glide | null = null;
  let glideCount = 0;
  /** Nodes a tidy or an auto layout moved, whose edges are routed once its picture is
   *  shown in a diagram too large to route while it is edited. */
  let rerouteNext: readonly Id[] | null = null;
  /** The style copied by `copyStyle`, kept in the session. */
  let copiedStyle: StylePatch | null = null;
  /** The element a walk by key reached, which shows a focus ring while it
   *  is selected, until a pointer goes down. */
  let walkAt: Id | null = null;
  /** How many edges each element has been followed along, so the next
   *  goes along the next edge. */
  const turns = new Map<Id, number>();

  /** The pictures shown, so undo and redo give their routes back. */
  const memory = createRouteMemory();
  /** The next drawing routes everything afresh: the first picture of a
   *  document. */
  let fresh = true;
  /** When the live edit last moved something, and the timer that looks
   *  again once it has rested. */
  let lastMoved = 0;
  let restTimer = 0;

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
    let parts: GestureOverlay = {};
    for (const g of gestures) {
      const p = g.overlay?.();
      if (p) parts = { ...parts, ...p };
    }
    const { selection, entered } = store.getState();
    if (walkAt !== null && !selection.includes(walkAt)) walkAt = null;
    const hint =
      press || !hintFor
        ? null
        : hintAt(store.getState().doc, hoverTarget, hintPoint, labels);
    // A finger panning the view moves nothing.
    const dragging =
      press?.moved === true && !press.dead && press.gesture !== touchGesture;
    const next = overlayOf(
      picture,
      selection,
      hover,
      { ...parts, focus: walkAt, entered, hint, dragging },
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
    const c = next ?? (autoAbort ? 'progress' : '');
    if (c === cursor) return;
    cursor = c;
    element.style.cursor = c;
  }

  // Keys first, so an arrow that nudges is taken before the viewport pans
  // with it.
  element.addEventListener('keydown', onKeyDown, { signal: abort.signal });
  element.addEventListener('keyup', onKeyUp, { signal: abort.signal });
  element.addEventListener('blur', onBlur, { signal: abort.signal });
  element.addEventListener('focus', onFocus, { signal: abort.signal });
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
  element.addEventListener('contextmenu', onContextMenu, {
    signal: abort.signal,
  });
  // No callout, text selection or magnifier from a finger resting on the
  // canvas.
  const TOUCH_STYLE = [
    'user-select',
    '-webkit-user-select',
    '-webkit-touch-callout',
  ];
  for (const k of TOUCH_STYLE) element.style.setProperty(k, 'none');
  const addedTabIndex = !element.hasAttribute('tabindex');
  if (addedTabIndex) element.setAttribute('tabindex', '0');

  const viewport = createViewport(element, {
    mode: 'full-page',
    padding: FIT_PADDING,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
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
    get shapes() {
      return shapes;
    },
    picture: () => picture,
    zoom: () => viewport.get().zoom,
    view() {
      const r = element.getBoundingClientRect();
      const a = viewport.toCanvas(r.left, r.top);
      const b = viewport.toCanvas(r.left + r.width, r.top + r.height);
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    },
    targetAt,
    index: hitIndex,
    measureNode,
    get theme() {
      return theme;
    },
    textEditable: id => options.textEditable?.(id) !== false,
    edit: openEdit,
    select(change) {
      selectionChange(change);
    },
    schedule,
    changed() {
      if (destroyed) return;
      refreshCursor();
      // The node being placed is told even when the overlay stays the same
      // (a drag in let go of outside the canvas), so `place.get()` never
      // reaches a listener a change late.
      const now = placed?.() ?? null;
      const moved = now !== lastPlaced;
      lastPlaced = now;
      if (refreshOverlay() || moved) notify();
    },
    tool: () => tool,
    setTool,
    draw: () => flush(),
    redraw: () => redraw(),
    stackAt,
    measurer: () => measurer,
    announce(text) {
      announcement = text;
      notify();
    },
    bound(e) {
      const key = keyIn(e);
      const action = keymap(key);
      // A tool's key types into the one selected node instead, as typing
      // there always has.
      if (action?.type === 'tool' && textGesture.types()) return false;
      return action !== null || keymap.find?.(key) != null;
    },
    labels: () => labels,
    toCanvas: (x, y) => viewport.toCanvas(x, y),
    openContextMenu: (input, source) => openMenu(input, source),
    routeAfter(doc, id) {
      const p = picture;
      if (!p?.editable || !routed) return null;
      if (p.geometry.edges.length > limit) return null;
      const r = createEditRouter(doc, p.geometry, p.measured.sizes, {
        shapes,
        drawn: { doc: p.doc, boxes: p.geometry, paths: p.geometry.edges },
      });
      const path = r.paths().find(e => e.id === id);
      return path ? path.points.map(q => ({ x: q.x, y: q.y })) : null;
    },
    drawPaths(paths, labelsAsGiven) {
      if (!picture) return;
      const r = labelsAsGiven ? null : ensureRouter();
      takePaths(r ? paths.map(p => r.labelled(p.id, p.points) ?? p) : paths);
      flush();
    },
    labelAfter(doc, id) {
      const p = picture;
      if (!p) return null;
      if (!p.editable || !routed || p.geometry.edges.length > limit) {
        // Nothing is routed: a label given back sits in the middle of its
        // line, as a line drawn here afresh has it.
        const path = p.edge(id);
        const size = p.measured.sizes.edgeLabels.find(l => l.id === id)?.label;
        return (path && labeled(path, size).label) ?? null;
      }
      // As `keepRoutes` will draw it.
      const shown = memory.recall(doc) ?? { doc: p.doc, geometry: p.geometry };
      const r = createEditRouter(doc, p.geometry, p.measured.sizes, {
        shapes,
        drawn: {
          doc: shown.doc,
          boxes: shown.geometry,
          paths: shown.geometry.edges,
        },
      });
      return r.paths().find(e => e.id === id)?.label ?? null;
    },
    canConnect: () => store.getState().policy.canConnect,
    allows: ability => policyAllows(store.getState().policy, ability),
    refuse,
    portClicked: ask =>
      connected.click({
        ...ask,
        input: pointerType === 'touch' ? 'touch' : 'pointer',
      }),
    portGhost: (from, port) => connected.ghost(from, port),
    requestNode: (ask, closed) =>
      connected.request(
        { ...ask, input: pointerType === 'touch' ? 'touch' : 'pointer' },
        closed
      ),
    openField: id => textGesture.open(id),
    addWithField: (node, at) => textGesture.add(node, at),
  };

  /** Says once, in the status region, that the step just taken sent
   *  nodes behind the lines or brought them in front, in the words its
   *  history title uses, so a person who cannot see the canvas knows. */
  function sayCrossing(): void {
    const step = store.getState().history.undo[0]?.name;
    if (!step || typeof step.value !== 'boolean') return;
    if (!CROSSING_COMMANDS.has(step.command ?? '')) return;
    announcement = stepLabel(step, labels);
    notify();
  }

  /** Keeps a refused connection for the host and says why. */
  function refuse(r: ConnectionRefusal): void {
    refusal = r;
    announcement = labels.connectionRefused(r.reason);
    notify();
  }
  const gestures: SessionGesture[] = GESTURES.map(make => make(context));
  const textGesture = gestures.find(isTextEdit) as TextGesture;
  /** Nodes added connected to another, by click, key or drop. */
  const connected = createConnectedNodes({
    store,
    shapes: () => shapes,
    picture: () => picture,
    measureNode,
    labels: () => labels,
    refuse,
    announce: context.announce,
    reveal: box => revealBox(box),
    openField: (id, typed) => textGesture.open(id, typed),
    changed: context.changed,
  });
  const placing = gestures.find(isPlace)?.controls as PlaceControls;
  placed = () => placing.get();
  const marquee = gestures[GESTURES.indexOf(createMarquee)] as SessionGesture;
  /** One finger on what no gesture takes pans the view; this draws the
   *  ring of a long press and says the last pointer was a finger. */
  const touchGesture: SessionGesture = {
    move(input) {
      viewport.panBy(input.client.x - panLast.x, input.client.y - panLast.y);
      panLast = input.client;
    },
    end(input, moved) {
      if (moved) return;
      // A tap on a frame's body selects the frame, as a click does.
      const t = targetAt(input.at);
      const frame = t.kind === 'empty' ? t.frame : undefined;
      if (frame === undefined) {
        selectionChange({ type: 'clear' });
        return;
      }
      const st = store.getState();
      const down = pressDown(st.doc, st.selection, st.entered, frame, false);
      selectionChange(down.change);
      if (down.press.on === 'element')
        selectionChange(pressClick(down.press, frame));
    },
    overlay: () =>
      pointerType === 'touch' || holdRing
        ? { touch: pointerType === 'touch', hold: holdRing }
        : null,
  };
  gestures.push(touchGesture);

  function pans(e: PointerEvent): boolean {
    return gestures.some(g => g.pans?.(e) === true);
  }

  // The store.

  /** The newest undo step last looked at, so a step is said once. */
  let lastStep: unknown = store.getState().history.undo[0];
  /** Says, once, that a group became a frame or a frame a group that is
   *  not drawn, whoever ran it (a key, the inspector, a menu), so a
   *  person whose container stops being drawn hears why. */
  function sayFrameChange(): void {
    const { undo, redo } = store.getState().history;
    const top = undo[0];
    if (top === lastStep) return;
    lastStep = top;
    // A step just taken, not one undo or redo uncovered.
    if (redo.length > 0) return;
    const step = top?.name;
    if (step?.command !== 'setFrame' || typeof step.value !== 'boolean') return;
    announcement = labels.frameChanged(step.value);
    notify();
  }

  /** The steps that move or resize nodes, whose bends taken off lines
   *  the session says. Auto layout's history step says its own. */
  const PRUNING: ReadonlySet<string> = new Set([
    'moveBy',
    'resize',
    'resizeBy',
    'matchSize',
    'align',
    'distribute',
    'tidy',
    'tidySelection',
  ]);
  /** The newest undo step looked at for bends taken off. */
  let lastPruned: unknown = store.getState().history.undo[0];
  /** Says, once, how many bends a move or a resize just took off lines
   *  (a gesture's step is made when it ends, so this listens to every
   *  change rather than to ops). */
  const offPruned = store.subscribe(() => {
    if (destroyed) return;
    const { undo, redo } = store.getState().history;
    const top = undo[0];
    if (top === lastPruned) return;
    lastPruned = top;
    const step = top?.name;
    if (redo.length > 0 || !step?.bends || !PRUNING.has(step.command ?? ''))
      return;
    announcement = labels.bendsRemoved(step.bends, step.lines ?? 1);
    notify();
  });

  const offOps = store.onOps(event => {
    if (destroyed || writing || restoring) return;
    sayFrameChange();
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
      !current &&
      onlyMoves(event.ops, picture.doc)
    ) {
      // A large diagram is not laid out again for an undone drag: its
      // boxes go back and its edges are carried with them, or take the
      // routes they had when the document was last like this.
      moved(event.doc);
      recallRoutes(event.doc);
      flush();
      return;
    }
    redraw();
  });
  const offChange = store.onChange(event => {
    if (destroyed || event.source !== 'load') return;
    fresh = true;
    memory.clear();
    endPress();
    hover = null;
    menu = null;
    redraw(true);
  });
  const offSelection = store.onSelectionChange(event => {
    if (destroyed) return;
    announcement = describeSelection(
      store.getState().doc,
      event.selection,
      labels,
      event.entered
    );
    refreshOverlay();
    notify();
  });

  // Drawing from the document.

  async function draw(doc: DiagramDoc): Promise<Drawn | string | null> {
    const base = options.measurer ?? (await defaultMeasurer());
    const set = fontSet;
    let m = base;
    if (set) {
      if (setMeasured?.set !== set || setMeasured.base !== base)
        setMeasured = { set, base, m: await setMeasurer(base, set) };
      m = setMeasured.m;
    }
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
        notes: measured.notes,
      };
    const laid = await layoutDoc(doc, measured.sizes, {
      shapes,
      ...(given.layouts ? { layouts: given.layouts } : {}),
      ...(options.stackLeaves !== undefined
        ? { stackLeaves: options.stackLeaves }
        : {}),
      signal: layoutAbort.signal,
      ...(options.worker !== undefined ? { worker: options.worker } : {}),
    });
    if (destroyed) return null;
    if (!laid.ok) {
      if (laid.reason === 'aborted') return null;
      return laid.notes[0]?.message ?? labels.layoutFailed;
    }
    const editable = editableMethod(laid.method);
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
      positions.push(...keeperBends(doc, laid));
    }
    return {
      measured,
      geometry: laid.geometry,
      editable,
      positions,
      notes: [...measured.notes, ...laid.notes],
    };
  }

  /** The bends the layout keeper's moves leave on the lines at what it
   *  moved to make room, written with the places it gave, so the document
   *  says what is drawn: a line keeps its bends as a move by hand keeps
   *  them. */
  function keeperBends(
    doc: DiagramDoc,
    laid: { geometry: Geometry; arranged?: { moved: readonly Id[] } }
  ): Op[] {
    const ops: Op[] = [];
    const moved = laid.arranged?.moved ?? [];
    if (moved.length === 0 || !picture) return ops;
    const now = new Map(laid.geometry.nodes.map(b => [b.id, b]));
    const changes = new Map<Id, MovedBox>();
    for (const id of moved) {
      const was = picture.box(id);
      const box = now.get(id);
      if (was && box) changes.set(id, { was, now: box });
    }
    for (const e of doc.edges) {
      if (!e.waypoints || e.locked) continue;
      if (!changes.has(e.from) && !changes.has(e.to)) continue;
      const kept = keptBends(e, changes, id => now.get(id));
      if (kept === e.waypoints) continue;
      ops.push(
        kept && kept.length > 0
          ? {
              op: 'update',
              id: e.id,
              set: { waypoints: kept.map(p => ({ x: p.x, y: p.y })) },
            }
          : { op: 'update', id: e.id, unset: ['waypoints'] }
      );
    }
    return ops;
  }

  function measureOptions(m: TextMeasurer): MeasureOptions {
    return {
      shapes,
      measurer: m,
      ...(given.icons ? { icons: given.icons } : {}),
      ...(theme ? { theme } : {}),
      nodeSize: options.nodeSize,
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
    // The routes this document had when it was last shown, where their
    // ends are still where they were.
    const shown = fresh ? undefined : memory.recall(doc)?.geometry;
    const shownEdge = new Map(shown?.edges.map(p => [p.id, p]));
    const shownBox = new Map<Id, Rect>();
    for (const n of shown?.nodes ?? []) shownBox.set(n.id, n);
    for (const g of shown?.groups ?? []) shownBox.set(g.id, g);
    for (const e of doc.edges) {
      if (!vis.edges.has(e.id)) continue;
      const a = seed.box(e.from);
      const b = seed.box(e.to);
      if (!a || !b) continue;
      const kept = shownEdge.get(e.id);
      if (
        kept &&
        sameRect(shownBox.get(e.from), a) &&
        sameRect(shownBox.get(e.to), b)
      ) {
        edges.push(kept);
        continue;
      }
      const old = before?.edge(e.id);
      const wasA = before?.box(e.from);
      const wasB = before?.box(e.to);
      const prior = before?.doc.edges.find(x => x.id === e.id);
      if (
        prior &&
        (!sameWaypoints(prior.waypoints, e.waypoints) ||
          prior.fromAt !== e.fromAt ||
          prior.toAt !== e.toAt)
      ) {
        // Bent, or given back to the router, or an end given another place
        // along its side, since it was drawn.
        const path = throughPath(
          e.id,
          a,
          b,
          e.waypoints ?? [],
          isSquare(doc, e)
        );
        edges.push(
          labeled(onFixedEnds(doc, e, path, a, b), labels.get(e.id)?.label)
        );
        continue;
      }
      if (old && wasA && wasB) {
        const da = { x: a.x - wasA.x, y: a.y - wasA.y };
        const db = { x: b.x - wasB.x, y: b.y - wasB.y };
        const moves = (d: Point) => d.x !== 0 || d.y !== 0;
        edges.push(
          moves(da) || moves(db)
            ? onFixedEnds(
                doc,
                e,
                carryPath(old, moves(da) ? da : null, moves(db) ? db : null),
                a,
                b
              )
            : old
        );
        continue;
      }
      const path = onFixedEnds(doc, e, straightPath(e.id, a, b), a, b);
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
    // Labels set by hand go where every drawer puts them on the line as
    // it is now.
    // One given back since sits in the middle of its line, as a line
    // drawn afresh here has it.
    const byId = new Map(doc.edges.map(e => [e.id, e]));
    const wasSet = new Set(
      before?.doc.edges.filter(e => e.labelAt !== undefined).map(e => e.id)
    );
    for (let i = 0; i < edges.length; i++) {
      const path = edges[i] as EdgePath;
      const e = byId.get(path.id);
      if (e?.labelAt !== undefined)
        edges[i] = withSetLabel(path, doc, e, nodes);
      else if (wasSet.has(path.id))
        edges[i] = labeled(path, labels.get(path.id)?.label);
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
        warnings = drawn.notes;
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
        adopt(next, keepRoutes(next));
      }
    } finally {
      running = false;
    }
  }

  /**
   * Gives a picture drawn again from the document the routes of the
   * picture shown before it, or of the last picture of an equal document
   * (an undo, a redo), wherever the change between the two does not have
   * to change them, and routes the rest round them. Gives the router that
   * did it, for the session to keep; null for the first picture of a
   * document, or one not routed while it is edited.
   */
  function keepRoutes(next: Picture): EditRouter | null {
    const was = picture;
    if (fresh || !was?.editable || !next.editable) return null;
    if (next.geometry.edges.length > limit) return null;
    const shown = memory.recall(next.doc) ?? {
      doc: was.doc,
      geometry: was.geometry,
    };
    const r = createEditRouter(next.doc, next.geometry, next.measured.sizes, {
      shapes,
      drawn: {
        doc: shown.doc,
        boxes: shown.geometry,
        paths: shown.geometry.edges,
      },
    });
    next.setPaths(r.paths());
    next.redrawAll();
    return r;
  }

  /** In a diagram not routed while it is edited, gives the edges the
   *  routes they had when the document was last like `doc`, when every
   *  box is where it was then. */
  function recallRoutes(doc: DiagramDoc): void {
    const p = picture;
    const shown = memory.recall(doc)?.geometry;
    if (!p || !shown || shown.nodes.length !== p.geometry.nodes.length) return;
    for (const n of shown.nodes) if (!sameRect(p.node(n.id), n)) return;
    takePaths(shown.edges);
    movedSince.clear();
    reroute = null;
  }

  /** Shows a new picture, with the router that routed it if one did. */
  function adopt(next: Picture, kept: EditRouter | null = null): void {
    if (glideFrom) {
      const g = planGlide(glideFrom.geometry, next.geometry, ++glideCount);
      if (g) glide = g;
      glideFrom = null;
    }
    picture = next;
    routed = next.editable && next.geometry.edges.length <= limit;
    router = routed ? kept : null;
    routerFor = router ? next : null;
    fresh = false;
    memory.remember(next.doc, next.geometry);
    index = null;
    status = 'ok';
    error = '';
    dirty.clear();
    movedSince.clear();
    reroute = null;
    if (rerouteNext && !routed) {
      for (const id of rerouteNext) movedSince.add(id);
      idleLater();
    }
    rerouteNext = null;
    setBounds();
    refreshOverlay();
    notify();
    warmUp();
    connected.shown();
    for (const g of gestures) g.shown?.();
  }

  /** Gives the viewport the picture's bounds. Only the first picture of a
   *  document is fitted; after that the view stays where the reader put
   *  it while the diagram changes under it. */
  function setBounds(): void {
    if (!picture) return;
    const bounds = picture.scene.viewBox;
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
    // Seeded with the picture's own paths, it keeps every one of them
    // until an edit has to change it.
    router = createEditRouter(
      picture.doc,
      picture.geometry,
      picture.measured.sizes,
      {
        shapes,
        drawn: {
          doc: picture.doc,
          boxes: picture.geometry,
          paths: picture.geometry.edges,
        },
      }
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
    const t =
      pointerType === 'touch'
        ? touchHandleAt(overlay, p, viewport.get().zoom, gestureHit)
        : null;
    return t ?? gestureHit(p) ?? diagramAt(p);
  }

  /** What a gesture draws at a canvas point, at its own hit area. */
  function gestureHit(p: Point): Target | null {
    for (const g of gestures) {
      const t = g.hit?.(p);
      if (t) return t;
    }
    return null;
  }

  function diagramAt(p: Point): Target {
    const hit = hitIndex()?.hitTest(p, {
      zoom: viewport.get().zoom,
      tolerance: HIT_TOLERANCE,
    });
    if (hit) return { kind: 'element', hit };
    const frame = frameBodyAt(p);
    return frame === undefined ? { kind: 'empty' } : { kind: 'empty', frame };
  }

  /** The drawn frames a press may land in the body of, with how deep each
   *  is nested, for the picture on screen. */
  let bodies: {
    picture: Picture;
    version: number;
    frames: Id[];
    depth: ReadonlyMap<Id, number>;
  } | null = null;

  /** The innermost drawn frame whose body holds `p`, where no member is.
   *  A collapsed frame is a node of its own, hit by its box. */
  function frameBodyAt(p: Point): Id | undefined {
    const pic = picture;
    if (!pic) return undefined;
    if (bodies?.picture !== pic || bodies.version !== pic.version) {
      const vis = visibility(pic.doc);
      bodies = {
        picture: pic,
        version: pic.version,
        frames: [...vis.frames],
        depth: vis.depth,
      };
    }
    if (bodies.frames.length === 0) return undefined;
    return frameUnder(pic, bodies.frames, bodies.depth, p);
  }

  /** What a click could select under `p`, topmost first (see
   *  `GestureContext.stackAt`). */
  function stackAt(p: Point): Id[] {
    const st = store.getState();
    const out: Id[] = [];
    const seen = new Set<Id>();
    const add = (id: Id) => {
      const unit = unitOf(st.doc, id, st.entered);
      if (seen.has(unit)) return;
      seen.add(unit);
      out.push(unit);
    };
    for (const h of hitIndex()?.hitTestAll(p, {
      zoom: viewport.get().zoom,
      tolerance: HIT_TOLERANCE,
    }) ?? [])
      add(h.id);
    // The frames round the point, innermost first, below what they hold.
    const pic = picture;
    if (pic) {
      frameBodyAt(p);
      const round = (bodies?.frames ?? []).filter(id => {
        const b = pic.box(id);
        return (
          b !== undefined &&
          p.x >= b.x &&
          p.x <= b.x + b.w &&
          p.y >= b.y &&
          p.y <= b.y + b.h
        );
      });
      const depth = bodies?.depth;
      round.sort((a, b) => (depth?.get(b) ?? 0) - (depth?.get(a) ?? 0));
      for (const id of round) add(id);
    }
    return out;
  }

  // Moving: the session's own batches.

  /** The document moved some nodes, or bent some edges: boxes, frames
   *  and edges follow. */
  function moved(doc: DiagramDoc): void {
    const p = picture as Picture;
    const was = p.doc;
    const m = p.move(doc, measureNode);
    const r = routed ? ensureRouter() : null;
    const bent = rebent(was, doc);
    if (bent.length > 0) {
      if (r) {
        r.reshape(bent);
        if (current) {
          waiting = true;
          restLater();
        }
      } else
        for (const id of p.setPaths(unroutedBends(p, bent, m.deltas)))
          dirty.add(id);
    }
    if (m.ids.size === 0) return;
    // Labels and hollow heads over a backdrop that moved take another
    // colour: they are built again.
    for (const id of m.over) dirty.add(id);
    if (r) {
      for (const id of m.ids) dirty.add(id);
      r.move(m.changes);
      if (current) {
        waiting = true;
        restLater();
      }
    } else if (p.scene.items.length > SHIFT_ABOVE) {
      for (const id of m.deltas.keys()) movedSince.add(id);
      // Rebuilding hundreds of items a frame is what makes a large drag
      // slow: what only moved is drawn moved, and built again later.
      const was = p.scene;
      for (const id of p.carryShifted(m, dirty)) dirty.add(id);
      if (p.scene !== was) reshifted = true;
    } else {
      for (const id of m.deltas.keys()) movedSince.add(id);
      for (const id of m.ids) dirty.add(id);
      for (const id of p.carry(m.deltas)) dirty.add(id);
    }
  }

  /** Builds again at once every item drawn moved by a transform, for
   *  what reads the scene's records (the text field reads where text is
   *  drawn). */
  function tidyNow(): void {
    if (!picture?.shifted) return;
    picture.tidy();
    notify();
  }

  /** A line in a diagram that is not routed, with each fixed end carried
   *  onto the point every drawer puts it at (`fixedEnd`), at the boxes
   *  `a` and `b` its ends have now. */
  function onFixedEnds(
    doc: DiagramDoc,
    e: DiagramEdge,
    path: EdgePath,
    a: Rect,
    b: Rect
  ): EdgePath {
    const by = (end: 'from' | 'to'): Point | null => {
      const port = end === 'from' ? e.fromPort : e.toPort;
      if (port === undefined) return null;
      const id = end === 'from' ? e.from : e.to;
      const at = fixedEnd(
        shapes,
        doc.nodes.find(n => n.id === id),
        end === 'from' ? a : b,
        port,
        end === 'from' ? e.fromAt : e.toAt
      );
      const p = end === 'from' ? path.points[0] : path.points.at(-1);
      return at && p ? { x: at.x - p.x, y: at.y - p.y } : null;
    };
    const from = by('from');
    const to = by('to');
    return from || to ? carryPath(path, from, to) : path;
  }

  /** New lines for edges bent or given back to the router in a diagram
   *  that is not routed: through their waypoints, or straight when they
   *  have none and neither end moved (an end that moved carries it). */
  function unroutedBends(
    p: Picture,
    edges: readonly DiagramEdge[],
    deltas: ReadonlyMap<Id, Point>
  ): EdgePath[] {
    const out: EdgePath[] = [];
    const labels = p.measured.sizes.edgeLabels;
    for (const e of edges) {
      const a = p.box(e.from);
      const b = p.box(e.to);
      const wps = e.waypoints ?? [];
      if (!a || !b || !p.edge(e.id)) continue;
      if (wps.length === 0 && (deltas.has(e.from) || deltas.has(e.to)))
        continue;
      const path = onFixedEnds(
        p.doc,
        e,
        throughPath(e.id, a, b, wps, isSquare(p.doc, e)),
        a,
        b
      );
      out.push(
        withSetLabel(
          labeled(path, labels.find(l => l.id === e.id)?.label),
          p.doc,
          e,
          p.geometry.nodes
        )
      );
    }
    return out;
  }

  /** Notes that the live edit changed something, and looks again once it
   *  has rested, to finish its routes. */
  function restLater(): void {
    lastMoved = now();
    win.clearTimeout(restTimer);
    restTimer = win.setTimeout(() => {
      restTimer = 0;
      schedule();
    }, REST_MS + 10);
  }

  function takePaths(paths: readonly EdgePath[]): void {
    for (const id of (picture as Picture).setPaths(paths)) dirty.add(id);
  }

  /** Draws what changed. */
  function flush(): void {
    if (!picture || (dirty.size === 0 && !reshifted)) {
      idleLater();
      return;
    }
    reshifted = false;
    picture.redraw(dirty);
    dirty.clear();
    refreshOverlay();
    notify();
    idleLater();
  }

  /** Work left for frames when nothing is being dragged: items drawn
   *  moved are built again, and edges at what moved are routed. */
  function idleLater(): void {
    if (current) return;
    if (picture?.shifted || (!nudge && (movedSince.size > 0 || reroute)))
      schedule();
  }

  /**
   * In a diagram too large to route while it is edited, routes the edges
   * at the nodes moved since the last time, once they have stopped: a few
   * at a time while the frame has time, each batch with a router of its
   * own over every box, so an edge carried through a node finds its way
   * round it. A move that touches more than `REROUTE_LIMIT` edges keeps
   * them carried, since routing them would take seconds.
   */
  function rerouteStep(timeUp: () => boolean): void {
    const p = picture;
    if (!p || routed || !p.editable) return;
    if (!reroute) {
      if (movedSince.size === 0) return;
      const ids: Id[] = [];
      for (const e of p.doc.edges)
        if ((movedSince.has(e.from) || movedSince.has(e.to)) && p.edge(e.id))
          ids.push(e.id);
      movedSince.clear();
      if (ids.length === 0 || ids.length > REROUTE_LIMIT) return;
      reroute = ids;
    }
    while (reroute.length > 0) {
      const t0 = now();
      const take = new Set(reroute.splice(0, rerouteBatch));
      const r = createEditRouter(
        { ...p.doc, edges: p.doc.edges.filter(e => take.has(e.id)) },
        p.geometry,
        p.measured.sizes,
        { shapes }
      );
      takePaths(r.paths());
      // As many edges next time as fitted in about half the budget.
      const spent = now() - t0;
      if (spent < budget / 4) rerouteBatch *= 2;
      else if (spent > budget / 2 && rerouteBatch > 1) rerouteBatch /= 2;
      if (timeUp()) break;
    }
    if (reroute.length === 0) {
      reroute = null;
      memory.remember(p.doc, p.geometry);
    }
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
      // Resting: the routes are finished now, so letting go keeps what
      // is shown.
      if (
        !waiting &&
        router &&
        routerFor === picture &&
        now() - lastMoved >= REST_MS
      )
        takePaths(router.settle());
      flush();
      if (waiting) schedule();
    } else if (!press && picture) {
      const timeUp = () => now() - start > budget;
      if (!nudge) rerouteStep(timeUp);
      if (picture.shifted && !timeUp()) {
        picture.tidy(timeUp);
        reshifted = true;
      }
      flush();
    }
    if (hoverPending && !press) {
      // The pan tool takes every press, so nothing under the pointer is
      // shown as something a press would take.
      const panning = tool === PAN_TOOL;
      const t: Target = panning ? { kind: 'empty' } : targetAt(hoverPending);
      for (const g of gestures)
        g.hover?.(panning ? null : hoverPending, panning ? null : t);
      const key = hintKey(t);
      const hinted = key !== hintFor;
      if (hinted) {
        hintFor = key;
        hintPoint = hoverPending;
      }
      hoverPending = null;
      hoverTarget = t;
      // A frame's body shows the frame as what a click there would take.
      const id =
        t.kind === 'element'
          ? t.hit.id
          : t.kind === 'empty'
            ? (t.frame ?? null)
            : null;
      refreshCursor();
      if (id !== hover || hinted) {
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
        movedSince.clear();
        router = null;
        routerFor = null;
        dirty.clear();
        refreshOverlay();
        notify();
        warmUp();
        idleLater();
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
    if (routed && router && routerFor === picture) {
      takePaths(router.settle());
      router.commit();
    }
    if (routed) {
      // Cheap below the routing limit, and it gives the background and
      // the view box their new size.
      dirty.clear();
      picture.redrawAll();
      refreshOverlay();
      notify();
    } else flush();
    memory.remember(picture.doc, picture.geometry);
    setBounds();
  }

  function commitNudge(): void {
    if (!nudge) return;
    const n = nudge;
    nudge = null;
    win.clearTimeout(n.timer);
    n.gesture.commit();
    idleLater();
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
    if (destroyed) return;
    const kind: PointerKind =
      e.pointerType === 'touch' || e.pointerType === 'pen'
        ? e.pointerType
        : 'mouse';
    if (kind !== pointerType || walkAt !== null) {
      pointerType = kind;
      walkAt = null;
      refreshOverlay();
      notify();
    }
    if (refusal) {
      refusal = null;
      notify();
    }
    if (kind === 'touch' && touchDown(e)) return;
    if (press || !picture) return;
    if (menu) closeMenu();
    connected.cancel();
    if (e.button !== 0 || pans(e)) return;
    commitNudge();
    const at = viewport.toCanvas(e.clientX, e.clientY);
    const input = { ...inputOf(e, at), target: targetAt(at), tool };
    hover = null;
    hoverPending = null;
    const touch = kind === 'touch';
    const st = store.getState();
    // A finger on empty canvas pans rather than drawing the rectangle,
    // which a long press starts instead; so does one on anything else no
    // gesture takes.
    const gesture =
      gestures.find(
        g => !(touch && g === marquee) && g.press?.(input) === true
      ) ?? (touch ? touchGesture : undefined);
    if (!gesture) return;
    press = {
      gesture,
      pointerId: e.pointerId,
      start: { x: e.clientX, y: e.clientY },
      moved: false,
      dead: false,
      ...(touch
        ? {
            touch: {
              down: input,
              selection: st.selection,
              entered: st.entered,
            },
          }
        : {}),
    };
    if (touch) {
      panLast = press.start;
      if (tool === 'select') holdTimer = win.setTimeout(onHold, LONG_PRESS_MS);
    }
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
      const slop = pr.touch ? TOUCH_SLOP : undefined;
      if (!pastThreshold(pr.start, { x: e.clientX, y: e.clientY }, slop))
        return;
      clearHold();
      pr.moved = true;
      try {
        element.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone.
      }
      if (refreshOverlay()) notify();
    }
    pr.gesture.move?.(inputOf(e, viewport.toCanvas(e.clientX, e.clientY)));
  }

  function onPressUp(e: PointerEvent): void {
    const pr = press;
    if (!pr || e.pointerId !== pr.pointerId) return;
    pressAbort?.abort();
    pressAbort = null;
    press = null;
    clearHold();
    if (frameId) {
      win.cancelAnimationFrame(frameId);
      frameId = 0;
    }
    const input = inputOf(e, viewport.toCanvas(e.clientX, e.clientY));
    if (!pr.dead) pr.gesture.end?.(input, pr.moved);
    if (pr.touch) tapped(pr, input);
    // Edges still waiting for routes, or a hover that came meanwhile.
    if (waiting || hoverPending) schedule();
    refreshCursor();
    if (pr.moved && refreshOverlay()) notify();
  }

  function onPressCancel(e: PointerEvent): void {
    const pr = press;
    if (!pr || e.pointerId !== pr.pointerId) return;
    pressAbort?.abort();
    pressAbort = null;
    press = null;
    clearHold();
    pr.gesture.cancel?.();
    refreshCursor();
    if (refreshOverlay()) notify();
  }

  // Touch.

  /** A finger going down; true when it is not the first, which goes on
   *  as a press. A second finger hands every finger to the view, which
   *  pinches with them, and takes back what the first had begun, as
   *  Escape does: fingers rarely land together, so the first finger's
   *  drag is most often the start of the pinch rather than a move. */
  function touchDown(e: PointerEvent): boolean {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) {
      touchAbort = new AbortController();
      const signal = touchAbort.signal;
      win.addEventListener(
        'pointermove',
        m => {
          if (touches.has(m.pointerId))
            touches.set(m.pointerId, { x: m.clientX, y: m.clientY });
        },
        { signal, passive: true }
      );
      win.addEventListener('pointerup', touchUp, { signal });
      win.addEventListener('pointercancel', touchUp, { signal });
      return false;
    }
    if (pinching) return true;
    pinching = true;
    lastTap = null;
    const pr = press;
    if (pr && pr.pointerId !== e.pointerId) {
      pressAbort?.abort();
      pressAbort = null;
      press = null;
      clearHold();
      pr.dead = true;
      pr.gesture.cancel?.();
      // The selection a press made as it went down goes back too.
      if (pr.touch)
        store.select(pr.touch.selection, { entered: pr.touch.entered });
      refreshCursor();
      if (refreshOverlay()) notify();
    }
    for (const [id, p] of touches)
      if (id !== e.pointerId) viewport.adoptPointer(id, p.x, p.y);
    return true;
  }

  function touchUp(e: PointerEvent): void {
    if (!touches.delete(e.pointerId)) return;
    lastTouchUp = now();
    if (touches.size > 0) return;
    pinching = false;
    touchAbort?.abort();
    touchAbort = null;
  }

  function clearHold(): void {
    if (holdTimer) win.clearTimeout(holdTimer);
    holdTimer = 0;
  }

  /** A finger rested without moving: on empty canvas the selection
   *  rectangle starts, on anything else the context menu is asked for. */
  function onHold(): void {
    holdTimer = 0;
    const pr = press;
    if (!pr?.touch || pr.moved || pr.dead || destroyed) return;
    const input = pr.touch.down;
    if (pr.gesture === touchGesture) {
      if (!marquee.press?.({ ...input, target: { kind: 'empty' } })) return;
      pr.gesture = marquee;
      pr.moved = true;
    } else {
      // A finger resting on a connection point is still a tap there.
      if (
        input.target.kind === 'empty' ||
        input.target.kind === 'port' ||
        menuListeners.size === 0
      )
        return;
      pr.dead = true;
      pr.gesture.cancel?.();
      openMenu(input, 'touch');
    }
    lastTap = null;
    showHold(input.at);
    refreshCursor();
  }

  function showHold(at: Point): void {
    holdRing = at;
    if (holdRingTimer) win.clearTimeout(holdRingTimer);
    holdRingTimer = win.setTimeout(() => {
      holdRingTimer = 0;
      holdRing = null;
      if (refreshOverlay()) notify();
    }, HOLD_RING_MS);
    if (refreshOverlay()) notify();
  }

  /** A finger lifted: a second tap close to the first, in time and on
   *  screen, is a double tap. */
  function tapped(pr: PressState, input: PointerInput): void {
    if (pr.dead || pr.moved || pinching) {
      lastTap = null;
      return;
    }
    const t = now();
    const was = lastTap;
    lastTap = { at: input.client, time: t };
    if (
      !was ||
      t - was.time > DOUBLE_TAP_MS ||
      pastThreshold(was.at, input.client, DOUBLE_TAP_SLOP)
    )
      return;
    lastTap = null;
    doubleAt({ ...input, target: targetAt(input.at), tool }, 'touch');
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
    hoverPending = viewport.toCanvas(e.clientX, e.clientY);
    schedule();
  }

  function onLeave(): void {
    for (const g of gestures) g.hover?.(null, null);
    hoverPending = null;
    hoverTarget = null;
    refreshCursor();
    if (hover !== null || hintFor) {
      hover = null;
      hintFor = '';
      if (refreshOverlay()) notify();
    }
  }

  function onDoubleClick(e: MouseEvent): void {
    if (destroyed || press || !picture || e.button !== 0) return;
    // A double tap was read as one already.
    if (now() - lastTouchUp < TOUCH_ECHO_MS) return;
    const at = viewport.toCanvas(e.clientX, e.clientY);
    if (doubleAt({ ...inputOf(e, at), target: targetAt(at), tool }))
      e.preventDefault();
  }

  function doubleAt(
    input: PressInput,
    source: 'pointer' | 'touch' = 'pointer'
  ): boolean {
    if (!picture) return false;
    tidyNow();
    if (gestures.some(g => g.doubleClick?.(input))) return true;
    return askDoubleClick(input, source);
  }

  /** Tells whoever listens of a double click on empty canvas that no
   *  gesture took; false, and nothing is told, when nobody listens. */
  function askDoubleClick(
    input: PressInput,
    source: 'pointer' | 'touch'
  ): boolean {
    const t = input.target;
    if (doubleListeners.size === 0 || t.kind !== 'empty') return false;
    if (input.tool !== 'select' || !picture?.editable) return false;
    const request: DoubleClickRequest = {
      client: input.client,
      at: input.at,
      ...(t.frame === undefined ? {} : { frame: t.frame }),
      input: source,
    };
    for (const fn of [...doubleListeners]) fn(request);
    return true;
  }

  // Context menus.

  function closeMenu(): void {
    if (!menu) return;
    menu = null;
    notify();
  }

  function raiseMenu(request: ContextMenuRequest): void {
    menu = request;
    notify();
    for (const fn of [...menuListeners]) fn(request);
  }

  /** A menu at a pointer: what is under it selected first unless it is
   *  selected already, the selection cleared over empty canvas. */
  function openMenu(input: PointerInput, source: 'pointer' | 'touch'): boolean {
    if (destroyed || menuListeners.size === 0 || !picture) return false;
    const at = targetAt(input.at);
    // On a frame's body the menu is the frame's, as a click selects it.
    const target: Target =
      at.kind === 'empty' && at.frame !== undefined
        ? {
            kind: 'element',
            hit: { kind: 'group', id: at.frame, part: 'frame' },
          }
        : at;
    const st = store.getState();
    if (target.kind === 'empty') {
      if (st.selection.length > 0 || st.entered !== null)
        store.clearSelection();
    } else {
      const id = 'id' in target ? target.id : target.hit.id;
      selectionChange(
        pressDown(st.doc, st.selection, st.entered, id, false).change
      );
    }
    raiseMenu({
      client: input.client,
      at: input.at,
      target,
      selection: store.getState().selection,
      input: source,
    });
    return true;
  }

  function onContextMenu(e: MouseEvent): void {
    // A finger asks for the menu by a long press of the session's own;
    // the browser's would put its callout over the canvas.
    if (touches.size > 0 || now() - lastTouchUp < TOUCH_ECHO_MS) {
      e.preventDefault();
      return;
    }
    if (destroyed || press || menuListeners.size === 0) return;
    e.preventDefault();
    const at = viewport.toCanvas(e.clientX, e.clientY);
    openMenu(inputOf(e, at), 'pointer');
  }

  /** The box round the drawn elements among `ids`, in canvas units. */
  function boxOf(ids: readonly Id[]): Rect | null {
    if (!picture) return null;
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    const take = (x: number, y: number, w = 0, h = 0) => {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + w);
      y1 = Math.max(y1, y + h);
    };
    for (const id of ids) {
      const b = picture.box(id);
      if (b) take(b.x, b.y, b.w, b.h);
      else for (const p of picture.edge(id)?.points ?? []) take(p.x, p.y);
    }
    return Number.isFinite(x0)
      ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
      : null;
  }

  /** A menu over the selection, for a key: at the middle of its box, or
   *  of the view when nothing drawn is selected. */
  function keyMenu(): boolean {
    if (destroyed || menuListeners.size === 0) return false;
    // A view still gliding (after a walk brought something into view)
    // stops where it is, so the menu placed beside the selection now is
    // not closed by the glide moving the view under it. A fitted view is
    // left fitted.
    if (!viewport.isFitted()) viewport.set(viewport.get());
    const selection = store.getState().selection;
    const box = boxOf(selection);
    const view = context.view();
    const at = box
      ? { x: box.x + box.w / 2, y: box.y + box.h / 2 }
      : { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const only = selection.length === 1 ? selection[0] : undefined;
    const kind =
      only === undefined ? undefined : lookup(store.getState().doc, only)?.kind;
    const target: Target =
      only !== undefined && kind && box
        ? {
            kind: 'element',
            hit: {
              kind,
              id: only,
              part: kind === 'group' ? 'frame' : kind,
            },
          }
        : { kind: 'empty' };
    const corner = box ? viewport.toClient(box.x, box.y) : null;
    const zoom = viewport.get().zoom;
    raiseMenu({
      client: viewport.toClient(at.x, at.y),
      at,
      target,
      selection,
      input: 'keyboard',
      ...(box && corner
        ? {
            anchor: {
              x: corner.x,
              y: corner.y,
              w: box.w * zoom,
              h: box.h * zoom,
            },
          }
        : {}),
    });
    return true;
  }

  // The view.

  function zoomLimits(): { min: number; max: number } {
    const r = element.getBoundingClientRect();
    const bounds = picture ? picture.scene.viewBox : null;
    return {
      min: lowestZoom(
        MIN_ZOOM,
        bounds,
        { width: r.width, height: r.height },
        FIT_PADDING
      ),
      max: MAX_ZOOM,
    };
  }

  /** Where the last `fitSelection` left the view, and for what. */
  let lastFit: { selection: string; view: Viewport } | null = null;

  function fitSelection(): boolean {
    const { selection } = store.getState();
    const box = boxOf(selection);
    if (!box) return false;
    const r = element.getBoundingClientRect();
    const { min, max } = zoomLimits();
    const key = selection.join('\n');
    const now = viewport.get();
    // Asked again while nothing has moved the view: as close as fits.
    const again =
      lastFit !== null &&
      lastFit.selection === key &&
      Math.abs(lastFit.view.x - now.x) < 0.5 &&
      Math.abs(lastFit.view.y - now.y) < 0.5 &&
      Math.abs(lastFit.view.zoom - now.zoom) < 1e-3;
    const view = fitView(
      box,
      { width: r.width, height: r.height },
      REVEAL_MARGIN,
      min,
      max,
      again ? Math.min(max, FIT_AGAIN_ZOOM) : 1
    );
    if (!view) return false;
    lastFit = { selection: key, view: viewport.set(view, { animate: true }) };
    return true;
  }

  // Keys.

  /** Offers a key to the running gesture, then to every gesture. */
  function offerKey(e: KeyboardEvent, down: boolean): boolean {
    if (press?.gesture.key?.(e, down)) return true;
    return gestures.some(g => g !== press?.gesture && g.key?.(e, down));
  }

  /** In a mind map, a key as the keymap reads it there, so the mind map's
   *  own bindings apply; elsewhere the event itself. */
  function keyIn(e: KeyboardEvent): KeyboardEvent | KeyInput {
    if (!isMindMap(store.getState().doc)) return e;
    // A plain record: a keyboard event's fields cannot be set over.
    return {
      key: e.key,
      code: e.code,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      repeat: e.repeat,
      target: e.target,
      diagram: 'mindmap',
    } as KeyInput;
  }

  /** Whether the last key down was Escape: in a mind map, whose Tab adds
   *  a child, Tab then leaves the canvas as it does elsewhere. */
  let escaped = false;
  /** Whether a mind map has said how its keys go since the session
   *  began. */
  let saidMindMap = false;

  function onFocus(): void {
    if (destroyed || saidMindMap || !isMindMap(store.getState().doc)) return;
    saidMindMap = true;
    announcement = labels.mindMapKeys;
    notify();
  }

  /** In a mind map with no topics, a typed character adds the first one
   *  with its text started, as typing on a selected node edits it. */
  function startEmptyMap(e: KeyboardEvent): boolean {
    const st = store.getState();
    if (st.doc.nodes.length > 0 || press || !textGesture.types()) return false;
    if (!typesCharacter(e) || isEditableTarget(e.target)) return false;
    const out = store.run(addChild, {}, { command: 'addChild' });
    const id = store.getState().selection[0];
    if (!out.ok || !out.changed || id === undefined) return false;
    connected.name(id, e.key);
    return true;
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || destroyed) return;
    const wasEscaped = escaped;
    escaped = e.key === 'Escape';
    if (
      e.key === 'Tab' &&
      wasEscaped &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      isMindMap(store.getState().doc)
    )
      return;
    if (startEmptyMap(e)) {
      e.preventDefault();
      return;
    }
    const action = keymap(keyIn(e));
    const nudging = isNudge(action);
    // A key may open a text field over what was just moved; arrows only
    // move it again.
    if (!nudging) tidyNow();
    if (offerKey(e, true)) return;
    if (action) {
      // A chord bound to a command is the editor's even when the command
      // has nothing to do now, except a nudge, which falls through when it
      // moves nothing, so an arrow with nothing selected pans; the session's
      // own actions fall through too, but for undo and redo, which are the
      // editor's whatever the history holds. A walk is the editor's always,
      // so Alt with an arrow never goes back a page.
      if (
        perform(action, true) ||
        (action.type === 'command' && !nudging) ||
        action.type === 'undo' ||
        action.type === 'redo' ||
        WALKS[action.type]
      )
        e.preventDefault();
    } else if (
      e.repeat &&
      !isEditableTarget(e.target) &&
      keymap.find?.(keyIn(e))
    )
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

  /** Whether a key runs `moveBy` or `resizeBy`: a nudge, which a run of
   *  presses makes one undo step of. */
  function isNudge(action: EditorAction | null): boolean {
    if (action?.type !== 'command') return false;
    const run = commands.get(action.name)?.run;
    return run === moveBy || run === resizeBy;
  }

  /** `resizeBy`'s arguments with the least size each selected node may
   *  take at its new width, as its label is measured. */
  function withLeast(args: unknown): unknown {
    const a = args as ResizeByArgs;
    const st = store.getState();
    const least: Record<Id, { w: number; h: number }> = {};
    const grid = a.grid ? editorGrid(st.doc) : null;
    const step = grid && grid.style !== 'none' ? grid.size : 1;
    for (const id of a.ids ?? st.selection) {
      const found = lookup(st.doc, id);
      if (found?.kind !== 'node') continue;
      const w = (found.el.w ?? a.boxes?.[id]?.w ?? 0) + a.by.x * step;
      least[id] = leastSize(context, found.el, w);
    }
    return { ...a, least };
  }

  /** Runs `moveBy` or `resizeBy` as one press of a run of nudges, which
   *  ends as one undo step once the keys rest. */
  function nudgeWith(run: Command<never>, args: unknown): boolean {
    if (!picture?.editable || press) return false;
    if (store.getState().selection.length === 0) return false;
    if (!nudge) {
      ensureRouter();
      nudge = { gesture: store.gesture(), timer: 0 };
    }
    if (run === resizeBy)
      runMine(nudge.gesture, resizeBy, withLeast(args) as ResizeByArgs);
    else runMine(nudge.gesture, moveBy, args as Parameters<typeof moveBy>[1]);
    settleMoves();
    win.clearTimeout(nudge.timer);
    nudge.timer = win.setTimeout(commitNudge, NUDGE_RUN_MS);
    return true;
  }

  /** Does what `action` asks; `fromKey` when a key asked, so a run of
   *  arrow keys moving the selection is one undo step. */
  function perform(action: EditorAction, fromKey = false): boolean {
    if (destroyed) return false;
    const st = store.getState();
    switch (action.type) {
      case 'undo':
        commitNudge();
        return store.undo();
      case 'redo':
        commitNudge();
        return store.redo();
      case 'selectAll':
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
        if (st.entered !== null && lookup(st.doc, st.entered)) {
          // Out one level: the entered group is selected, inside the
          // group round it when that is one that is not drawn.
          const up = ancestors(st.doc, st.entered)[0];
          const found = up === undefined ? undefined : lookup(st.doc, up);
          const into =
            found?.kind === 'group' && found.el.frame === false
              ? (up as Id)
              : null;
          store.select([st.entered], { entered: into });
          return true;
        }
        store.clearSelection();
        return true;
      case 'contextMenu':
        return keyMenu();
      case 'fitSelection':
        return fitSelection();
      case 'tool':
        return chooseTool(action.tool, action.node);
      case 'command': {
        const entry = commands.get(action.name);
        if (!entry || press) return false;
        if (entry.run === addConnectedNode) {
          commitNudge();
          return addConnectedBy(action.args);
        }
        const args = withBoxes(action.args ?? NO_ARGS);
        // The policy is asked first, so nothing starts that it refuses (a
        // run of nudges, an auto layout), and a connection it refuses says
        // why.
        const no = policyRefusal(
          contextFor(st.doc, {
            selection: st.selection,
            entered: st.entered,
            policy: st.policy,
          }),
          entry.run,
          args
        );
        if (no) {
          if (no.by === 'canConnect')
            refuse({ from: no.from, to: no.to, reason: no.reason });
          return false;
        }
        if ((entry.run === moveBy || entry.run === resizeBy) && fromKey)
          return nudgeWith(entry.run, args);
        commitNudge();
        if (
          (entry.run === autoLayout || entry.run === autoLayoutSelection) &&
          !(args as AutoLayoutArgs).places
        )
          return startAutoLayout(
            entry.run === autoLayout,
            args as AutoLayoutArgs
          );
        if (entry.run === tidy || entry.run === tidySelection)
          return runTidy(entry.run as Command<TidyArgs>, args);
        const out = store.run(entry.run as Command<unknown>, args, {
          command: action.name,
        });
        if (out.ok && out.changed) sayCrossing();
        // A topic added by key or control has its text opened once drawn.
        const made = store.getState().selection[0];
        if (
          out.ok &&
          out.changed &&
          (entry.run === addChild || entry.run === addSibling) &&
          made !== undefined
        )
          connected.name(made);
        return out.ok && out.changed;
      }
      case 'host': {
        let handled = false;
        for (const fn of [...(hostListeners.get(action.name) ?? [])])
          if (fn() !== false) handled = true;
        return handled;
      }
      case 'selectConnected':
      case 'selectReachable': {
        const next = connectedSelection(
          st.doc,
          st.selection,
          action.type === 'selectReachable'
        );
        if (next.length === st.selection.length) return false;
        commitNudge();
        store.select(next, { entered: st.entered });
        return true;
      }
      case 'selectNodes':
      case 'selectEdges': {
        const next = kindSelection(
          st.doc,
          st.selection,
          action.type === 'selectNodes' ? 'node' : 'edge'
        );
        if (
          next.length === st.selection.length &&
          next.every((id, i) => id === st.selection[i])
        )
          return false;
        commitNudge();
        store.select(next);
        return true;
      }
      case 'selectContents': {
        const next = contentsSelection(st.doc, st.selection, st.entered);
        if (!next) return false;
        commitNudge();
        store.select(next.ids, { entered: next.entered });
        return true;
      }
      case 'copyStyle': {
        const only = st.selection.length === 1 ? st.selection[0] : undefined;
        const style = only === undefined ? null : elementStyle(st.doc, only);
        announcement = style ? labels.styleCopied : labels.styleNotCopied;
        if (style) copiedStyle = style;
        notify();
        return style !== null;
      }
      case 'pasteStyle': {
        if (!copiedStyle || st.selection.length === 0) return false;
        commitNudge();
        const out = store.run(styleSelection, { style: copiedStyle });
        return out.ok && out.changed;
      }
      default:
        return walk(action.type);
    }
  }

  /** Runs `addConnectedNode` as a key or a control does: beside the one
   *  selected node unless the arguments name another, by the points
   *  `canConnect` allows, and names the new node once it is drawn. */
  function addConnectedBy(args: unknown): boolean {
    const a = (args ?? {}) as Partial<ConnectedAsk> & { id?: Id };
    const sel = store.getState().selection;
    const from = a.id ?? (sel.length === 1 ? sel[0] : undefined);
    if (from === undefined || !a.side) return false;
    return (
      connected.add({
        from,
        side: a.side,
        node: a.node,
        at: a.at,
        fromPort: a.fromPort,
        toPort: a.toPort,
      }) !== null
    );
  }

  /** Moves the selection by key (see `walkSelection`), and brings where
   *  it went into view. */
  function walk(name: string): boolean {
    const p = picture;
    const how = WALKS[name];
    if (!how || !p || press) return false;
    const [move, extend] = how;
    const st = store.getState();
    const out = walkSelection(st.doc, p, st, walkAt, move, extend, turns);
    if (!out) return false;
    commitNudge();
    walkAt = out.at;
    store.select(out.selection, { entered: out.entered });
    if (refreshOverlay()) notify();
    const box = boxesOf(p)(out.at);
    if (box) revealBox(box);
    return true;
  }

  /** Brings a box into view with room round it when any of it is out of
   *  view, gliding as the viewport glides (a jump for reduced motion). */
  function revealBox(box: Rect): void {
    const r = viewport.visibleRect();
    if (
      box.x >= r.x &&
      box.y >= r.y &&
      box.x + box.w <= r.x + r.w &&
      box.y + box.h <= r.y + r.h
    )
      return;
    const z = viewport.get().zoom;
    const m = Math.min(REVEAL_MARGIN / z, r.w / 4, r.h / 4);
    const shift = (lo: number, size: number, from: number, span: number) =>
      size > span - 2 * m
        ? from + span / 2 - (lo + size / 2)
        : lo < from + m
          ? from + m - lo
          : lo + size > from + span - m
            ? from + span - m - (lo + size)
            : 0;
    const dx = shift(box.x, box.w, r.x, r.w);
    const dy = shift(box.y, box.h, r.y, r.h);
    if (dx || dy) viewport.panBy(dx * z, dy * z, { animate: true });
  }

  function reveal(ids: readonly Id[]): boolean {
    const box = boxOf(ids);
    if (!box) return false;
    revealBox(box);
    return true;
  }

  /**
   * A command's arguments with the boxes of everything drawn, for those
   * that line things up (`align`, `distribute`), which need them for
   * nodes whose size layout decides. Arguments that give boxes, or are
   * not a plain record, are left as they are; other commands ignore them.
   */
  function withBoxes(args: unknown): unknown {
    if (
      !picture ||
      typeof args !== 'object' ||
      args === null ||
      Array.isArray(args) ||
      'boxes' in args
    )
      return args;
    const boxes: Record<Id, Rect> = {};
    for (const b of [...picture.geometry.nodes, ...picture.geometry.groups])
      boxes[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
    // Lines by the box round their paths, which a step in paint order
    // compares them by.
    for (const e of picture.geometry.edges) {
      const ps = e.points;
      if (ps.length === 0) continue;
      let x0 = Number.POSITIVE_INFINITY;
      let y0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let y1 = Number.NEGATIVE_INFINITY;
      for (const p of ps) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
      boxes[e.id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    return { ...args, boxes };
  }

  /**
   * Tidies the diagram or the selection where it is drawn: the boxes and
   * frame titles as drawn go to the command, which works out the places
   * at once; the picture is then drawn again from the document as after
   * any edit, so only the edges at what moved, and those its new boxes
   * cross, are routed again, and the nodes glide to their places.
   */
  function runTidy(run: Command<TidyArgs>, args: unknown): boolean {
    const p = picture;
    if (!p?.editable || destroyed) return false;
    const titles: Record<Id, { w: number; h: number }> = {};
    for (const t of p.measured.sizes.groupTitles)
      titles[t.id] = { w: t.w, h: t.h };
    glideFrom = p;
    const out = store.run(run as Command<unknown>, {
      ...(args as object),
      titles,
    });
    if (!out.ok || !out.changed) {
      glideFrom = null;
      return false;
    }
    // In a diagram too large to route while it is edited, the edges of
    // what moved are routed once the picture is shown.
    rerouteNext = p.geometry.nodes
      .filter(b => {
        const n = lookup(store.getState().doc, b.id);
        return n?.kind === 'node' && (n.el.x !== b.x || n.el.y !== b.y);
      })
      .map(b => b.id);
    return true;
  }

  /**
   * Lays the diagram, or the selection, out again (see `auto-layout.ts`) and
   * writes the places as one undo step. It runs in the layout worker and
   * the canvas stays live meanwhile; a second request cancels the first.
   * False when there is nothing to lay out.
   */
  function startAutoLayout(whole: boolean, args: AutoLayoutArgs): boolean {
    const p = picture;
    if (!p?.editable || !measurer || destroyed) return false;
    const st = store.getState();
    const ctx = contextFor(st.doc, {
      selection: st.selection,
      entered: st.entered,
    });
    if (!autoLayoutRequest(ctx, whole, args)) return false;
    autoAbort?.abort();
    const abort = new AbortController();
    autoAbort = abort;
    refreshCursor();
    notify();
    void runAutoLayout(whole, args, abort).finally(() => {
      if (autoAbort !== abort) return;
      autoAbort = null;
      if (destroyed) return;
      refreshCursor();
      notify();
    });
    return true;
  }

  async function runAutoLayout(
    whole: boolean,
    args: AutoLayoutArgs,
    abort: AbortController
  ): Promise<void> {
    for (;;) {
      const p = picture;
      const m = measurer;
      if (!p || !m) return;
      const st = store.getState();
      const measured =
        p.doc === st.doc ? p.measured : measure(st.doc, measureOptions(m));
      const laid = await layOutAgain(
        st.doc,
        st.selection,
        st.entered,
        whole,
        args,
        measured.sizes,
        {
          shapes,
          signal: abort.signal,
          routeLimit: limit,
          box: id => picture?.box(id),
          drawn: p.geometry,
          noRoom: whole ? labels.autoLayoutLocked : labels.autoLayoutNoRoom,
          ...(options.worker !== undefined ? { worker: options.worker } : {}),
          ...(options.stackLeaves !== undefined
            ? { stackLeaves: options.stackLeaves }
            : {}),
          ...(given.layouts ? { layouts: given.layouts } : {}),
        }
      );
      if (abort.signal.aborted || destroyed) return;
      // The document changed while it was laid out: lay it out again.
      if (store.getState().version !== st.version) continue;
      if (typeof laid === 'string') {
        announcement = laid;
        notify();
      }
      if (!laid || typeof laid === 'string') return;
      const run = { ...args, places: laid.places };
      if (!laid.geometry) {
        // A selection: drawn again from the document, which routes only
        // the edges at what moved.
        glideFrom = picture;
        rerouteNext = Object.keys(laid.places);
        const out = store.run(autoLayoutSelection, run);
        if (!out.ok || !out.changed) glideFrom = rerouteNext = null;
        return;
      }
      // The whole diagram: shown as laid out, with its own routes.
      writing = true;
      let out: ReturnType<DiagramStore['run']>;
      try {
        out = store.run(autoLayout, run);
      } finally {
        writing = false;
      }
      if (!out.ok || !out.changed) return;
      const doc = store.getState().doc;
      const geometry = laid.geometry;
      const labelSizes = new Map(
        measured.sizes.edgeLabels.map(l => [l.id, l.label])
      );
      const at = new Map(geometry.nodes.map(b => [b.id, b]));
      for (const id of laid.unrouted ?? []) {
        const e = doc.edges.find(x => x.id === id);
        const a = e && at.get(e.from);
        const b = e && at.get(e.to);
        if (a && b)
          geometry.edges.push(
            labeled(straightPath(id, a, b), labelSizes.get(id))
          );
      }
      const next = new Picture(doc, measured, geometry, sceneOptions, true);
      next.carry(next.move(doc).deltas);
      next.redrawAll();
      glideFrom = picture;
      if (laid.unrouted?.length) {
        const ends = new Set<Id>();
        for (const id of laid.unrouted) {
          const e = doc.edges.find(x => x.id === id);
          if (e) ends.add(e.from).add(e.to);
        }
        rerouteNext = [...ends];
      }
      adopt(next);
      return;
    }
  }

  /** Listeners for the host's own actions, by name. */
  const hostListeners = new Map<string, Set<() => unknown>>();

  /** Chooses a tool as a key does: only one the policy and the diagram
   *  let a person use, and an armed shape for the place tool. */
  function chooseTool(next: string, node?: NodeSpec): boolean {
    if (press || destroyed) return false;
    const { policy, doc } = store.getState();
    if (next === PLACE_TOOL) {
      if (!node || policy.readOnly) return false;
      placing.arm(node);
      return true;
    }
    if (
      next === TEXT_TOOL &&
      (!policyAllows(policy, 'editText') || !placesByPosition(doc))
    )
      return false;
    if (
      (next === CONNECT_TOOL || next === CONNECT_MANY_TOOL) &&
      !policyAllows(policy, 'connect')
    )
      return false;
    placing.cancel();
    setTool(next);
    return true;
  }

  function setTool(next: string): void {
    if (next === tool || destroyed) return;
    tool = next;
    refreshCursor();
    refreshOverlay();
    notify();
  }

  redraw(true);

  const extensionContext: ExtensionContext = {
    toCanvas: (x, y) => viewport.toCanvas(x, y),
    perform,
    geometry: () => picture?.geometry ?? null,
    onPortClick: (listener, opts) => connected.listenClicks(listener, opts),
  };
  /** The extensions attached, in the order given, each with what takes
   *  it off. */
  let attached: { extension: EditorExtension; off: () => void }[] = [];
  /** Attaches the extensions of `next` not attached yet and takes off
   *  those it no longer holds, matched by identity. */
  function attachExtensions(next: readonly EditorExtension[]): void {
    const left = [...attached];
    const kept: typeof attached = [];
    for (const extension of next) {
      const i = left.findIndex(a => a.extension === extension);
      if (i >= 0) {
        kept.push(left[i] as (typeof attached)[number]);
        left.splice(i, 1);
      } else
        kept.push({
          extension,
          off: extension(element, store, extensionContext),
        });
    }
    for (const a of left.reverse()) a.off();
    attached = kept;
  }
  attachExtensions(given.extensions ?? []);
  const detach: (() => void)[] = [];
  if (options.clipboard !== false)
    detach.push(
      attachClipboard(element, store, {
        toCanvas: extensionContext.toCanvas,
        visibleRect: () => viewport.visibleRect(),
        get shapes() {
          return shapes;
        },
        // Read at each paste: the font set's measurer once it is made.
        get measurer() {
          return fontSet ? (measurer ?? undefined) : options.measurer;
        },
        // Read at each paste, so icons and a theme given later measure
        // what is pasted.
        get icons() {
          return given.icons;
        },
        get theme() {
          return theme;
        },
        ...(options.worker !== undefined ? { worker: options.worker } : {}),
        ...(options.onClipboard ? { onResult: options.onClipboard } : {}),
        labels: () => labels,
      })
    );

  /** Measures and draws again in the theme and font set in hand,
   *  keeping the selection, the history and the view. */
  function retheme(): void {
    const next = themeOf();
    theme = next;
    shapes = withCorners(givenShapes, next?.node.radii);
    sceneOptions.shapes = shapes;
    if (next) sceneOptions.theme = next;
    else delete sceneOptions.theme;
    // Every size may change: routes kept from the old sizes do not fit.
    if (current) perform({ type: 'escape' });
    endPress();
    fresh = true;
    memory.clear();
    redraw();
  }

  function getScene(): Scene | null {
    let scene = picture?.shown() ?? null;
    for (const g of gestures) if (scene && g.scene) scene = g.scene(scene);
    return scene;
  }

  return {
    store,
    viewport,
    getStatus: () => status,
    getError: () => error,
    getScene,
    getMarkedScene: () => {
      const scene = getScene();
      return scene && markScene(scene, marks, theme);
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
        if (!reply) continue;
        // In a mind map Tab commits the text and then does what Tab does
        // there: adds a child, with its text open.
        if (
          reply === 'handled' &&
          event.type === 'key' &&
          event.key === 'Tab' &&
          !event.shift &&
          !event.alt &&
          !event.mod &&
          !event.composing &&
          isMindMap(store.getState().doc)
        ) {
          const action = keymap({
            key: 'Tab',
            shiftKey: false,
            altKey: false,
            ctrlKey: false,
            metaKey: false,
            diagram: 'mindmap',
          });
          if (action) perform(action, true);
        }
        return reply;
      }
      return 'pass';
    },
    destroy() {
      if (destroyed) return;
      for (const off of detach.reverse()) off();
      attachExtensions([]);
      // A drag still going is taken back; a run of nudges is kept.
      if (current) perform({ type: 'escape' });
      commitNudge();
      connected.cancel();
      destroyed = true;
      endPress();
      clearHold();
      if (holdRingTimer) win.clearTimeout(holdRingTimer);
      touchAbort?.abort();
      touches.clear();
      for (const k of TOUCH_STYLE) element.style.removeProperty(k);
      layoutAbort.abort();
      autoAbort?.abort();
      abort.abort();
      if (frameId) win.cancelAnimationFrame(frameId);
      frameId = 0;
      if (warmId) win.clearTimeout(warmId);
      if (restTimer) win.clearTimeout(restTimer);
      warmId = 0;
      offView();
      offOps();
      offPruned();
      offChange();
      offSelection();
      viewport.destroy();
      if (addedTabIndex) element.removeAttribute('tabindex');
      element.style.cursor = '';
      listeners.clear();
      router = null;
      index = null;
      picture = null;
      menu = null;
      menuListeners.clear();
      doubleListeners.clear();
    },
    get shapes() {
      return shapes;
    },
    get theme() {
      return theme;
    },
    get fontSet() {
      return fontSet;
    },
    getWarnings() {
      return warnings;
    },
    setFontSet(next) {
      if (destroyed || next === fontSet) return;
      fontSet = next;
      setMeasured = null;
      retheme();
    },
    setTheme(next) {
      if (destroyed || next === givenTheme) return;
      givenTheme = next;
      retheme();
    },
    get rules() {
      return given.rules ?? NO_RULES;
    },
    setDefinitions(next) {
      if (destroyed) return;
      const merged: SessionDefinitions = { ...given, ...next };
      const usable = usableDefinitions(merged);
      const redraw =
        merged.shapes !== given.shapes ||
        merged.layouts !== given.layouts ||
        merged.icons !== given.icons;
      const changed =
        redraw ||
        merged.rules !== given.rules ||
        merged.commands !== given.commands;
      const extensionsChanged = merged.extensions !== given.extensions;
      given = merged;
      givenShapes = usable.shapes;
      commands = usable.commands;
      if (extensionsChanged) attachExtensions(merged.extensions ?? []);
      if (redraw) retheme();
      else if (changed) notify();
    },
    setSceneTransform(next) {
      if (destroyed || next === sceneOptions.transformScene) return;
      if (next) sceneOptions.transformScene = next;
      else delete sceneOptions.transformScene;
      if (!picture) return;
      picture.redrawAll();
      notify();
    },
    setLabels(next) {
      if (next === labels) return;
      labels = next;
      // What was said last is said again in the new words.
      if (announcement)
        announcement = describeSelection(
          store.getState().doc,
          store.getState().selection,
          labels,
          store.getState().entered
        );
      notify();
    },
    zoomLimits,
    fitSelection,
    reveal,
    place: placing,
    getContextMenu: () => menu,
    openContextMenu: keyMenu,
    closeContextMenu: closeMenu,
    onContextMenu(listener) {
      menuListeners.add(listener);
      return () => {
        menuListeners.delete(listener);
      };
    },
    onDoubleClick(listener) {
      doubleListeners.add(listener);
      return () => {
        doubleListeners.delete(listener);
      };
    },
    getNewNodeRequest: () => connected.get(),
    onNewNodeRequest: listener => connected.listen(listener),
    onPortClick: (listener, opts) => connected.listenClicks(listener, opts),
    getPointerType: () => pointerType,
    focus: () => {
      if (!destroyed) element.focus({ preventScroll: true });
    },
    onAction(name, listener) {
      const set = hostListeners.get(name) ?? new Set();
      hostListeners.set(name, set);
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    getColorMode: () => {
      const near = element.closest(
        '[data-drawsmith-mode], [data-theme], .dark, .light'
      );
      const named =
        near?.getAttribute('data-drawsmith-mode') ??
        near?.getAttribute('data-theme');
      if (named === 'dark' || named === 'light') return named;
      return near?.classList.contains('dark') ? 'dark' : 'light';
    },
    isBusy: () => autoAbort !== null,
    getGlide: () => glide,
    hasCopiedStyle: () => copiedStyle !== null,
    setCanConnect(canConnect) {
      store.setPolicy({ ...store.getState().policy, canConnect });
    },
    getConnectionRefusal: () => refusal,
    marks,
    setMarks: next => marks.set(next),
  };
}
