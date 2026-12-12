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
  type HostLayouts,
  type Id,
  type Kind,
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
  anglesOf,
  editingOf,
  flipsOf,
  hasSeatingRegions,
  isSeated,
  kindWithin,
  lockedBy,
  regionLines,
  regionOf,
  seatsMembers,
  stackOf,
} from '@drawsmith/core/document';
import {
  type AutoLayoutArgs,
  addChild,
  addConnectedNode,
  addSibling,
  ancestors,
  autoLayout,
  autoLayoutSelection,
  bendChangeOps,
  type CanConnect,
  type Command,
  type CommandRegistry,
  commandRegistry,
  connectedSelection,
  connectRuleOf,
  contentsSelection,
  contextFor,
  type DiagramStore,
  type EditPolicy,
  editingReader,
  editorGrid,
  elementStyle,
  followingSelection,
  frameSelection,
  type Gesture,
  holds,
  isSequenceRule,
  kindSelection,
  lookup,
  type MovedBox,
  mergeEnds,
  mergeRefusal,
  moveBy,
  type Op,
  policyAllows,
  policyRefusal,
  type ReplaceOp,
  type ResizeByArgs,
  type RunOptions,
  resizeBy,
  type StylePatch,
  sameDefaultLayout,
  separateEnds,
  separateRefusal,
  setGroup,
  stackStep,
  styleSelection,
  tidy,
  tidySelection,
  unitOf,
} from '@drawsmith/core/edit';
import type { FontSet } from '@drawsmith/core/font-set';
import {
  type LayoutNote,
  type LayoutWorkerFactory,
  layoutDoc,
  loadSequenceRegion,
  type SequenceRegionLayout,
} from '@drawsmith/core/layout';
import {
  createEditRouter,
  type EditRouter,
  routingOf,
} from '@drawsmith/core/routing/edit';
import {
  type Flips,
  flipFields,
  kindLookOf,
  type Measured,
  type MeasureOptions,
  markScene,
  measure,
  round2,
  type Scene,
  type SceneItem,
  type SceneTransform,
  sameBox,
  sameFlips,
  visibility,
} from '@drawsmith/core/svg';
import { DEFAULT_THEME, fontSetTheme, type Theme } from '@drawsmith/core/theme';
import {
  createMarks,
  createViewport,
  fitView,
  isMarkStore,
  lowestZoom,
  type MarkStore,
  type Marks,
  readableZoom,
  type Viewport,
  type ViewportController,
} from '@drawsmith/dom';
import type { ClipboardResult } from '../clipboard';
import { createKeymap, defaultBindings, detectPlatform } from '../keys';
import { DEFAULT_LABELS, type Labels, withKinds } from '../labels';
import { asEdited } from './as-region';
import { drawnBoxes, withDrawnBoxes } from './boxes';
import {
  carryPath,
  fixedEndShift,
  labeled,
  straightPath,
  throughPath,
  withSetLabel,
} from './carry';
import { clipboard } from './clipboard';
import {
  type ConnectedAsk,
  createConnectedNodes,
  type NewNodeRequest,
  type PortClickOptions,
  type PortClickRequest,
} from './connected';
import type { ConnectionRefusal } from './connection-refusal';
import type {
  EditorExtension,
  ExtensionContext,
  ShownPicture,
} from './extension';
import { extensionHost } from './extensions';
import { type Feel, type FeelOptions, resolveFeel, sameFeel } from './feel';
import type { FieldEvent, FieldReply } from './field';
import {
  createGestures,
  type GestureContext,
  type LiveEdit,
  type PointerInput,
  type PressInput,
  type SessionGesture,
  type Target,
} from './gestures';
import { CONNECT_MANY_TOOL, CONNECT_TOOL } from './gestures/connect';
import { frameUnder } from './gestures/drop';
import { kindKeyStep, kindKeySteps } from './gestures/kind-move';
import { PAN_TOOL } from './gestures/pan';
import { PLACE_TOOL, type PlaceControls } from './gestures/place';
import { addFirst } from './gestures/region-place';
import { hostSnapping } from './gestures/snapping';
import { TEXT_TOOL } from './gestures/text';
import { type Glide, type GlideOnly, planGlide } from './glide';
import { hintAt, hintKey } from './hints';
import { inPlace } from './in-place';
import { createKeyDispatch } from './key-dispatch';
import type { EditorAction, SessionKeymap } from './keymap';
import { leastSize } from './limits';
import type { NodeSpec } from './node-spec';
import {
  EMPTY_OVERLAY,
  type GestureOverlay,
  type HandleTarget,
  joinConnect,
  type Overlay,
  overlayOf,
  sameOverlay,
} from './overlay';
import {
  ALL_OVERLAYS,
  type OverlayName,
  type OverlayOptions,
  resolveOverlays,
  sameOverlays,
  shownConnect,
} from './overlays';
import { OWN_KINDS } from './own-kinds';
import type {
  EditorBaseOptions,
  SessionDefinitions,
  SnappingOptions,
} from './parts';
import {
  geometryBounds,
  type ItemShift,
  itemShift,
  type MeasureNode,
  Picture,
  type SceneOptions,
} from './picture';
import { createRearrange } from './rearrange';
import { boxesBox, pointsBox } from './rects';
import {
  type ContextMenuFor,
  type ContextMenuRequest,
  createReports,
  type DoubleClickRequest,
} from './reports';
import { createRouteMemory } from './routes';
import { createRows } from './rows';
import { createSaid } from './said';
import {
  describeSelection,
  pastThreshold,
  type SelectionChange,
} from './selection';
import {
  type BeginAction,
  type BeginItems,
  type HandedPress,
  handedPress,
  type LiveCommand,
  liveCommand,
} from './takeover';
import { createFingers, type PointerKind, touchHandleAt } from './touch';
import { boxesOf, type WalkMove, walkSelection } from './walk';

/** Options of `createEditor`: the options every editing consumer takes
 *  (see `EditorBaseOptions`; `theme`, `fontSet`, `transformScene` and the definitions
 *  in `SessionDefinitions` can be changed later, in place), what a person may
 *  do, where things may move and what may come in and go out (see
 *  `EditPolicy`, `onMove`, `onResize`, `onImport`, `onExport` and `canChange` among it: given here, it is written into the store, which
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
  /** What the editor says. Absent: the English defaults. The label and
   *  words each of `kinds` brings are laid under these, so a kind's own
   *  words show where the host gives none. */
  labels?: Labels;
  /** For a canvas set in a page that scrolls, such as a column of text:
   *  the wheel and a swipe over it scroll the page until it is pressed
   *  (a click, or a tap of a finger). Then the wheel pans it as usual,
   *  until Escape or a press outside it gives the page its scroll back.
   *  Ctrl or Cmd with the wheel, and a pinch, always zoom. The element
   *  carries `data-drawsmith-press-to-pan`, and `data-drawsmith-engaged`
   *  while it pans, for the page to show a hint. Read when the session
   *  starts. Default false: the canvas takes every wheel event. */
  pressToPan?: boolean;
  /** The least size, in pixels on screen, of a node's label in the first
   *  view of a document. A diagram that fitted whole would draw its labels
   *  smaller, as a wide flow on a phone does, opens at that size instead,
   *  from its top and its reading start (the left, or the right where the
   *  canvas reads right to left), and the person pans to the rest. Fit
   *  still shows the whole diagram. Read when the session starts. Default
   *  none: the first view shows the whole diagram. */
  readableFit?: number;
  /** An end of a line dragged onto the end of another line lands on the
   *  same point of its node, the side and place that line's end has, so
   *  the two merge when they look alike. A ring and a short hint show the
   *  point, and every line the drop moves is previewed. Read when the
   *  session starts. Default false: an end lands only on a connection
   *  point, a side of its own node or a node's body. */
  mergeOnDrop?: boolean;
  /** Kinds of the library's own, each named by the built-in diagram its
   *  things are edited as (`sequence`, `mindmap`): the moves one brings
   *  are asked before that diagram's own gestures. Read when the session
   *  starts.
   *  @internal */
  ownKinds?: readonly Kind[];
  /** Which of the things drawn over the diagram are on, by name (see
   *  `OVERLAY_NAMES`): each on unless false. One that is off is not
   *  worked out, is not in the overlay handed out, and takes no press:
   *  with `resizeHandles` off no handle is drawn or found under the
   *  pointer, and the keys and commands that resize still do. A changed
   *  value reaches a running session in place (`setOverlays`). */
  overlays?: OverlayOptions | undefined;
  /** Whether the text of an element may be edited where it is drawn:
   *  false for an element whose label the canvas's own content layer
   *  replaced, since there is no drawn label to put a field over. It only
   *  ever says no; `abilities.editText` is what a host gives.
   *  @internal */
  textEditable?: (id: Id) => boolean;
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
  /** The item `item` of the scene was made from by moving it, and how far,
   *  when the session moved it by a transform instead of drawing it again
   *  (a large diagram while it is edited); undefined for an item drawn as
   *  it is. A renderer may draw `base` moved by (`x`, `y`): the same
   *  picture as `item`, with only a transform changing from one frame to
   *  the next. Asked of the session that made the scene, so the answer
   *  never depends on which copy of the package a page loaded. */
  getItemShift(item: SceneItem): ItemShift | undefined;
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
  /** Takes another choice about snapping (`EditorBaseOptions.snapping`:
   *  undefined for on, an object, or false for off). It applies from the
   *  next pointer move, to a drag in progress and to a shape being placed
   *  as well. */
  setSnapping(snapping: SnappingOptions | false | undefined): void;
  /** How the editor feels in the hand now: `DEFAULT_FEEL` with what the
   *  host gave over it. */
  getFeel(): Feel;
  /** Takes another feel (`EditorBaseOptions.feel`: undefined for the
   *  default). It applies from the next press; the sizes drawn and the
   *  view's limits change at once. */
  setFeel(feel: FeelOptions | undefined): void;
  /** Takes another answer to which overlays are on
   *  (`EditorOptions.overlays`: undefined for all of them). What was
   *  turned off leaves the overlay at once and takes no press from then
   *  on. */
  setOverlays(overlays: OverlayOptions | undefined): void;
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
  /**
   * What a person holds now: every element the open gesture has recorded
   * (see `DiagramStore.gestureIds`), what the pointer is down on, the
   * element whose text field is open and the box with a selected row.
   * Text that arrives changes none of them, and removes nothing one of
   * them refers to, until it is let go.
   * @internal
   */
  held(): ReadonlySet<Id>;
  /**
   * Calls `listener` with each picture shown from now on, as an
   * extension's context does; gives back the call that stops it.
   * @internal
   */
  onShown(listener: (shown: ShownPicture) => void): () => void;
  /**
   * While text arrives, or what waited lands after it ended, gives the
   * written nodes that may make room in a document: each growth lays them
   * out from where they are, at the size they are drawn, and what it
   * moved glides. Gives back the call that stops it, after which every
   * place is a pin again.
   * @internal
   */
  placing(mayMove: (doc: DiagramDoc) => ReadonlySet<Id>): () => void;
  /**
   * Lays the nodes among `ids` out again as a set, round everything else,
   * and hands the places to `write`, which gives true when it wrote them;
   * what moved glides once. Nothing happens for fewer than two nodes, or
   * when there is no room.
   * @internal
   */
  settle(
    ids: readonly Id[],
    write: (places: Record<Id, Point>) => boolean
  ): Promise<void>;
  /**
   * Draws once more, laying out afresh the regions that grew from the
   * picture on screen while text arrived (a mind map), what moved gliding.
   * @internal
   */
  regrow(): void;
  /** Adding nodes by click, by dragging in, or in the middle of the
   *  view. */
  readonly place: PlaceControls;
  /**
   * Hands the press `event` on a host's own element to the gesture behind
   * `action`, as a press on the canvas's own control for `item` would
   * start it: the drag, its snapping, Shift and the other keys, Escape
   * and a finger then work as they do there, and the canvas takes focus.
   * It works whether that overlay is shown or not. Call it from the
   * element's `pointerdown`, and give the element `touch-action: none`.
   * False, and nothing happens, when no gesture takes the press.
   */
  begin<A extends BeginAction>(
    action: A,
    item: BeginItems[A],
    event: PointerEvent
  ): boolean;
  /**
   * Runs the command called `command` a frame at a time, as the canvas's
   * own drags do: each `update` shows at once, and `commit` makes them
   * one undo step. Null while a press or another live edit is open, or
   * before the first picture, or for a command not known.
   */
  live<A = unknown>(command: string): LiveCommand<A> | null;
  /** The context menu asked for and not closed yet, or null. */
  getContextMenu(): ContextMenuRequest | null;
  /** Asks for a context menu over the selection, as the ContextMenu key
   *  does; false when nobody listens for one. With `ask`, the menu is for
   *  an element named outside the canvas, at a point on screen, as a
   *  right click on its row in an element list asks: the element is
   *  selected alone first unless it is selected already, and the request
   *  says it came from `outside`. False too when the document has no
   *  such element. */
  openContextMenu(ask?: ContextMenuFor): boolean;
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
  /** Says the host answers the nodes asked for itself, reading them with
   *  `getNewNodeRequest`, until the function given back is called: while
   *  it does, a new line dropped on empty canvas asks for one, as it does
   *  while anyone listens. */
  answerNewNodes(): () => void;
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
   *  `colors`, `system` until the page is live, read as the reader's
   *  setting) or `data-theme`, or `dark` or `light` class, else light, as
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

/** How far a second `fitSelection` may zoom in, past natural size. */
const FIT_AGAIN_ZOOM = 4;
const DEFAULT_ROUTE_BUDGET = 6;
const DEFAULT_ROUTE_LIMIT = 300;
/** The registries for a host's definitions, every list checked first: one that
 *  cannot be used throws an error naming each problem in every list. */
/** What of `feel` the viewport works by. */
function viewOf(feel: Feel) {
  return {
    padding: feel.view.fitPadding,
    minZoom: feel.view.minZoom,
    maxZoom: feel.view.maxZoom,
    dragThreshold: feel.drag.after,
    glide: feel.view.glide,
  };
}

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
  const commands = take(() =>
    commandRegistry(definitions.commands, definitions.kinds)
  );
  if (!read || !commands) throw definitionsError(problems);
  return { shapes: read.shapes, commands };
}

const NO_RULES: readonly Rule[] = [];

const NO_ARGS: object = Object.freeze({});

/** Whether `v` is a plain record of arguments. */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** How the session performs a command it does more for than run it (see
 *  `PERFORMERS` in `createEditor`); each gives whether anything changed. */
interface Performer {
  first?(args: unknown): boolean;
  byKey?(args: unknown): boolean;
  perform?(args: unknown): boolean | undefined;
  changed?(): void;
}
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

/** Ops that only move things in `doc`: a drag, a nudge, or their undoing,
 *  which puts back the elements as they were. */
function onlyMoves(ops: readonly Op[], doc: DiagramDoc): boolean {
  return ops.every(
    op =>
      op.op === 'move' ||
      movesRegion(op, doc) ||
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
  return routingOf(doc, e) === 'orthogonal';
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
/** `deltas` without the nodes of the sequence regions `regions` of
 *  `doc`. */
function outsideRegions(
  deltas: ReadonlyMap<Id, Point>,
  doc: DiagramDoc,
  regions: ReadonlySet<Id>,
  kinds: readonly Kind[] | undefined
): ReadonlyMap<Id, Point> {
  const out = new Map<Id, Point>();
  for (const [id, d] of deltas) {
    const region = isSeated(doc, id)
      ? sequenceRegion(doc, id, kinds)
      : undefined;
    if (region === undefined || !regions.has(region)) out.set(id, d);
  }
  return out;
}

/** The sequence region a node or a message of `doc` is drawn in, if any:
 *  one with the built-in rule, or one of a host's kind among `kinds` laid
 *  out as a sequence diagram. */
function sequenceRegion(
  doc: DiagramDoc,
  id: Id,
  kinds: readonly Kind[] | undefined
): Id | undefined {
  const g = regionOf(doc, id);
  return g && isSequenceRule(g.layout?.name, kinds) ? g.id : undefined;
}

/**
 * The sequence regions whose drawing `doc` changes from `was` in a way
 * only their rule draws: a member's size, tail, room or drop, its order,
 * or a range it covers. Null when the change needs measuring again (a
 * label, or something added or taken away), which only a drawing from
 * the document does.
 */
function respaced(
  was: DiagramDoc,
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined
): Set<Id> | null {
  const out = new Set<Id>();
  let relabelled = false;
  if (was.nodes !== doc.nodes) {
    if (was.nodes.length !== doc.nodes.length) return null;
    const before = new Map(was.nodes.map(n => [n.id, n]));
    doc.nodes.forEach((n, i) => {
      if (was.nodes[i] === n) return;
      const region = isSeated(doc, n.id)
        ? sequenceRegion(doc, n.id, kinds)
        : undefined;
      if (region === undefined) return;
      const o = before.get(n.id);
      if (!o || o.label !== n.label) relabelled = true;
      out.add(region);
    });
  }
  if (was.edges !== doc.edges) {
    if (was.edges.length !== doc.edges.length) return null;
    const before = new Map(was.edges.map(e => [e.id, e]));
    doc.edges.forEach((e, i) => {
      if (was.edges[i] === e || e.variant !== 'message') return;
      const region = sequenceRegion(doc, e.from, kinds);
      if (region === undefined) return;
      const o = before.get(e.id);
      if (!o || o.label !== e.label) relabelled = true;
      out.add(region);
    });
  }
  return relabelled ? null : out;
}

/** Whether `op` only moves a region whose rule places its members, by
 *  setting its origin, as moving one and undoing that do. */
function movesRegion(op: Op, doc: DiagramDoc): boolean {
  if (op.op !== 'update' || op.unset !== undefined || !op.set) return false;
  const found = lookup(doc, op.id);
  return (
    found?.kind === 'group' &&
    seatsMembers(found.el.layout?.name) &&
    Object.keys(op.set).every(k => BOX_PLACE.includes(k))
  );
}

type Rec = Record<string, unknown>;
const BOX_PLACE: readonly string[] = ['x', 'y'];
const EDGE_PLACE: readonly string[] = ['waypoints', 'fromAt', 'toAt'];

/** Whether `a` is drawn as `b`: the same place, size, angle and flips. */
function sameRect(a: Rect | undefined, b: Rect): boolean {
  return !!a && sameBox(a, b) && sameFlips(a as Flips, b as Flips);
}

/** Whether every visible node has a position of its own, or is seated by
 *  a region whose rule places its members (a mind map topic, a lifeline),
 *  which the region's own layout seats. A member of a stack never counts:
 *  its place is the stack's, which only layout gives, so a document with a
 *  visible one is always drawn through layout. */
function allPlaced(doc: DiagramDoc): boolean {
  return doc.nodes.every(
    n =>
      n.hidden ||
      (stackOf(doc, n.id)
        ? false
        : isSeated(doc, n.id) || (n.x !== undefined && n.y !== undefined))
  );
}

const ROUTABLE = new WeakMap<
  DiagramDoc,
  { host: HostLayouts; doc: DiagramDoc }
>();
const LAID_WHOLE = new WeakMap<
  DiagramDoc,
  { host: HostLayouts; lines: ReadonlySet<Id> }
>();

/** Whether `doc` is laid out whole by a layout that sets every place, a
 *  host's or a kind's (`editing.byPosition` false on the canvas): each
 *  drawing places its nodes and draws its lines afresh. */
function laidWhole(doc: DiagramDoc, host: HostLayouts): boolean {
  return editingOf(doc, null, host).byPosition === false;
}

/** The lines the layout draws itself, which the session never routes:
 *  those regions draw (`regionLines`), and every line of a document laid
 *  out whole by a layout that sets every place (`laidWhole`), which draws
 *  them again with the boxes on every drawing. */
function ownLines(doc: DiagramDoc, host: HostLayouts): ReadonlySet<Id> {
  const known = LAID_WHOLE.get(doc);
  if (known?.host === host) return known.lines;
  const lines = laidWhole(doc, host)
    ? new Set(doc.edges.map(e => e.id))
    : regionLines(doc);
  LAID_WHOLE.set(doc, { host, lines });
  return lines;
}

/** `doc` without the lines the layout draws itself (`ownLines`): what the
 *  editing router is given, so it never routes a mind map's branches, a
 *  sequence diagram's messages or a kind's own lines again. `doc` itself
 *  when it has none. */
function routable(doc: DiagramDoc, host: HostLayouts): DiagramDoc {
  const own = ownLines(doc, host);
  if (own.size === 0) return doc;
  const known = ROUTABLE.get(doc);
  if (known?.host === host) return known.doc;
  const out = { ...doc, edges: doc.edges.filter(e => !own.has(e.id)) };
  ROUTABLE.set(doc, { host, doc: out });
  return out;
}

/** How many of the lines `geometry` draws for `doc` the session routes:
 *  the lines the layout draws itself are not counted. */
function routedCount(
  doc: DiagramDoc,
  geometry: Geometry,
  host: HostLayouts
): number {
  const own = ownLines(doc, host);
  if (own.size === 0) return geometry.edges.length;
  let n = 0;
  for (const e of geometry.edges) if (!own.has(e.id)) n++;
  return n;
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
  /** Positions to write into the document so it says where every node
   *  is drawn, after the ops that make a document whose own rule seats
   *  every node one region on a free canvas. */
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
  /** The element the press went down on, moved or not. */
  on: Id | null;
  /** What the press went down on. */
  target: Target;
  start: Point;
  moved: boolean;
  /** Ended by Escape: the release does nothing. */
  dead: boolean;
  /** Started from a host's element for a control of this overlay, which
   *  counts as shown until the press ends. */
  handed?: OverlayName;
  /** A finger, with how the press went down and the selection before it,
   *  for a long press and for a pinch that takes the press over. */
  touch?: {
    down: PressInput;
    selection: readonly Id[];
    entered: Id | null;
  };
}

const NO_IDS: readonly Id[] = [];

/** The overlay that draws each handle a press can be on. A handle a
 *  diagram kind shows is drawn by the overlay its glyph names, which is
 *  read where the handles are worked out. */
const HANDLE_OVERLAY: {
  readonly [K in Exclude<HandleTarget['kind'], 'kindHandle'>]: OverlayName;
} & {
  readonly [K in Target['kind']]?: OverlayName;
} = {
  handle: 'resizeHandles',
  rotate: 'rotateHandle',
  port: 'connectPoints',
  end: 'lineHandles',
  bend: 'lineHandles',
};

/** The handle `t` is, for the overlay; null for the diagram or nothing. */
function handleOf(t: Target | null): HandleTarget | null {
  return t && t.kind !== 'element' && t.kind !== 'empty' ? t : null;
}

/** The element a press on `t` is on, if any. */
function pressedId(t: Target): Id | null {
  if (t.kind === 'element') return t.hit.id;
  if (t.kind === 'empty') return t.frame ?? null;
  return t.id;
}

/** Keys a drag changes on what it holds: the places of nodes, the bends
 *  of lines and the bounds of groups. */
const DRAGGED = new Set(['x', 'y', 'w', 'h', 'waypoints']);

/** True when `b` is `a` with only elements in `held` changed, and those
 *  only where a drag changes them. */
function heldMovedOnly<T extends { id: Id }>(
  a: readonly T[],
  b: readonly T[],
  held: ReadonlySet<Id>
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as T;
    const y = b[i] as T;
    if (x === y) continue;
    if (x.id !== y.id || !held.has(x.id)) return false;
    const rx = x as unknown as Record<string, unknown>;
    const ry = y as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(rx), ...Object.keys(ry)]))
      if (!DRAGGED.has(k) && rx[k] !== ry[k]) return false;
  }
  return true;
}

/** True when every change from `was` to `doc` only moved, resized or bent
 *  elements in `held`, as a drag of them does. */
function onlyHeldMoved(
  was: DiagramDoc,
  doc: DiagramDoc,
  held: ReadonlySet<Id>
): boolean {
  if (held.size === 0) return false;
  const a = was as unknown as Record<string, unknown>;
  const b = doc as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (k !== 'nodes' && k !== 'edges' && k !== 'groups' && a[k] !== b[k])
      return false;
  return (
    heldMovedOnly(was.nodes, doc.nodes, held) &&
    heldMovedOnly(was.edges, doc.edges, held) &&
    heldMovedOnly(was.groups ?? [], doc.groups ?? [], held)
  );
}

/** The frame work a growth may take while a pointer moves, in ms, and
 *  still be drawn at once. */
const GROWTH_WHILE_MOVING_MS = 8;

/**
 * The size an editor's element is drawn at on a side its host gives no
 * size: as wide as the box it is in and 480 pixels tall, the size a React
 * `Canvas` given none has. Written as the svg's own `width` and `height`,
 * which any size the host's style sheets or style give win over.
 */
const UNSIZED = { width: '100%', height: '480' } as const;

/** The sides of `element` its host gives no size in its attributes or its
 *  own style, which a browser would draw at 300 by 150 pixels. */
function unsizedSides(element: SVGSVGElement): ('width' | 'height')[] {
  return (['width', 'height'] as const).filter(
    side => !element.hasAttribute(side) && !element.style[side]
  );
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
 * An element whose attributes and own style give it no width or no height
 * is given `width="100%"` or `height="480"`, which `destroy` takes off
 * again, so it is the size a `Canvas` given none is, not a browser's 300
 * by 150; a size from the host's style sheets wins over them.
 *
 * A document that arrives without positions (Mermaid's) is laid out once,
 * and the positions are written into it in a batch that is part of the
 * load, not an undo step; after that every node has its place in the
 * document, so what the store hands a host can be saved and opened again
 * as it is. A document whose own rule sets every place (a mind map, a
 * sequence diagram, a host's layout that places its own nodes) is made
 * one region on a free canvas (`asRegion`) in that same batch, so anything
 * can be added, moved and turned beside it; a host that wants an editor
 * of mind maps alone limits the tools in its own interface.
 *
 * Mouse and pen: a click selects what is on top (Shift adds or takes
 * away), a click on empty canvas clears, a drag on empty canvas selects
 * by a rectangle (the nodes it touches and the lines and frames wholly
 * inside it, unless `feel.marquee.rule` says otherwise), and a drag on an
 * element moves the selection (with the element) once it has gone a few
 * pixels, as one undo step; Escape during a drag puts everything back.
 * Space with a drag, the middle button, the wheel and two fingers pan;
 * pinch, and Ctrl or Cmd with the wheel, zoom. Keys reach the session
 * only while the element has focus.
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
    defaultLayout: options.defaultLayout,
    kinds: options.kinds,
    icons: options.icons,
    rules: options.rules,
    commands: options.commands,
    extensions: options.extensions,
  };
  let { shapes: givenShapes, commands } = usableDefinitions(given);
  /** The keys of an editor given no keymap: the default bindings, then
   *  those the kinds bring, made again when the kinds change. */
  const ownKeymap = () =>
    createKeymap(defaultBindings(given.kinds), {
      platform: detectPlatform(),
    });
  let ownKeys = options.keymap ? null : ownKeymap();
  const keymap: SessionKeymap =
    options.keymap ??
    Object.assign((e: Parameters<SessionKeymap>[0]) => ownKeys?.(e) ?? null, {
      find: (e: Parameters<SessionKeymap>[0]) => ownKeys?.find(e),
    });
  const budget = options.routeBudget ?? DEFAULT_ROUTE_BUDGET;
  const limit = options.routeLimit ?? DEFAULT_ROUTE_LIMIT;
  /** The theme the host gave, and the font set. */
  let givenTheme = options.theme;
  let fontSet = options.fontSet;
  /** The theme measured and drawn with: the host's, with the keys the
   *  font set gives. */
  const themeOf = (): Theme | undefined =>
    fontSet && Object.keys(fontSet.keys).length
      ? fontSetTheme(fontSet, givenTheme ?? DEFAULT_THEME)
      : givenTheme;
  let theme = themeOf();
  let refusal: ConnectionRefusal | null = null;
  // What a person may do, and what may come in and go out, is the
  // store's; given here, it is written there.
  if (
    options.abilities !== undefined ||
    options.readOnly !== undefined ||
    options.canConnect !== undefined ||
    options.onImport !== undefined ||
    options.onExport !== undefined ||
    options.onMove !== undefined ||
    options.onResize !== undefined ||
    options.canChange !== undefined
  )
    store.setPolicy({
      abilities: options.abilities,
      readOnly: options.readOnly,
      canConnect: options.canConnect,
      onImport: options.onImport,
      onExport: options.onExport,
      onMove: options.onMove,
      onResize: options.onResize,
      canChange: options.canChange,
    });
  // What the host says about layout, and its own shapes, are the store's
  // too, where commands read them; given here, they are written there.
  if (
    options.layouts !== undefined ||
    options.defaultLayout !== undefined ||
    options.kinds !== undefined ||
    options.shapes !== undefined
  )
    store.setLayouts({
      layouts: options.layouts,
      defaultLayout: options.defaultLayout,
      kinds: options.kinds,
      shapes: options.shapes,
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
  const sceneOptions: SceneOptions = {
    shapes,
    ...(theme ? { theme } : {}),
    ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
    ...(given.kinds ? { kinds: given.kinds } : {}),
    ...(options.transformScene
      ? { transformScene: options.transformScene }
      : {}),
  };
  /** What routing and the index read besides the document: the shapes,
   *  and the layout of a document that names none. */
  const drawnWith = () => ({
    shapes,
    ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
    ...(given.kinds ? { kinds: given.kinds } : {}),
  });
  const win = element.ownerDocument.defaultView ?? window;
  /** Whether the page round the canvas reads right to left, which a
   *  host's layout and a kind's are told (`LayoutOptions.reading`). The
   *  svg's own direction is not asked: a drawing sets its own. */
  function readsRtl(): boolean {
    const around = element.parentElement ?? element;
    return win.getComputedStyle?.(around).direction === 'rtl';
  }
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
  /** The host's words, and those with the kinds' own words under them:
   *  what the session says. */
  let hostLabels: Labels = options.labels ?? DEFAULT_LABELS;
  let labels: Labels = withKinds(hostLabels, given.kinds);
  let snapping = hostSnapping(options.snapping);
  let feel = resolveFeel(options.feel);
  /** Which overlays are on. */
  let shown = resolveOverlays(options.overlays);
  /** What connecting drew last, and that with the overlays that are off
   *  left out: one object while neither changes. */
  let connectFrom: Overlay['connect'] = null;
  let connectShown: Overlay['connect'] = null;
  let pointerType: PointerKind = 'mouse';

  // Which of the store's events are the session's own.
  let mine = false;
  let writing = false;
  let restoring = false;

  let press: PressState | null = null;
  /** The overlay of a press being handed in, while gestures are asked. */
  let handing: OverlayName | null = null;
  /** When the pointer of a press last moved. */
  let movedAt = 0;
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
  /** The picture a tidy or an auto layout started from, while its
   *  result is drawn. */
  let glideFrom: Picture | null = null;
  /** What a growth of arriving text may animate, with `glideFrom`. */
  let glideOnly: GlideOnly | undefined;
  /** The written nodes that may make room, while text arrives. */
  let mayMove: ((doc: DiagramDoc) => ReadonlySet<Id>) | null = null;
  /** The settle at the end of a writing was written: a view that still
   *  follows the writing follows it there too. */
  let settled = false;
  /** The next drawing lays out afresh the regions grown while text
   *  arrived. */
  let regrow = false;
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

  /** One sequence region laid out at once, once its parts are loaded:
   *  what a frame of a drag inside one draws again. */
  let regionLayout: SequenceRegionLayout | null = null;
  let regionLoading = false;
  /** The live edit open now laid out a region on its own: the whole
   *  picture is drawn again when it ends. */
  let regionStepped = false;

  /** Loads the layout of one sequence region, for the frames of a drag. */
  function loadRegionLayout(): void {
    if (regionLayout || regionLoading) return;
    regionLoading = true;
    loadSequenceRegion().then(
      f => {
        regionLayout = f;
      },
      () => {
        regionLoading = false;
      }
    );
  }

  // Redrawing from the document, one at a time.
  let wanted = false;
  let running = false;
  let fitNext = true;
  /** A press while text arrived: the view no longer follows what is
   *  written, and stops being fitted at the next change of bounds. */
  let letGo = false;
  /** What the last picture drawn as text arrived took, in ms. */
  let growthCost = 0;

  function notify(): void {
    tellShown();
    for (const fn of [...listeners]) fn();
  }

  /** Extensions told of each picture shown, and what they were last told
   *  of, so a notice that changed nothing drawn tells them nothing. */
  const shownListeners = new Set<(shown: ShownPicture) => void>();
  let toldPicture: Picture | null = null;
  let toldDoc: DiagramDoc | null = null;
  let toldVersion = -1;
  function tellShown(): void {
    const p = picture;
    if (shownListeners.size === 0 || !p) return;
    if (p === toldPicture && p.doc === toldDoc && p.version === toldVersion)
      return;
    toldPicture = p;
    toldDoc = p.doc;
    toldVersion = p.version;
    const shown: ShownPicture = { doc: p.doc, geometry: p.geometry };
    for (const fn of [...shownListeners]) fn(shown);
  }

  function selectionChange(change: SelectionChange): void {
    if (change.type === 'unit')
      store.selectUnit(change.id, { toggle: change.toggle });
    else if (change.type === 'clear') store.clearSelection();
    else if (change.type === 'set')
      store.select(change.ids, { entered: store.getState().entered });
    else if (change.type === 'row')
      store.select([change.row.id], {
        entered: store.getState().entered,
        row: change.row,
      });
  }

  /** Recomputes the overlay; true when it changed. */
  function refreshOverlay(): boolean {
    let parts: GestureOverlay = {};
    for (const g of gestures) {
      const p = g.overlay?.();
      if (!p) continue;
      // Two gestures may each draw part of connecting (a message's end
      // handles, a node's points): both are drawn.
      const connect =
        p.connect && parts.connect
          ? joinConnect(parts.connect, p.connect)
          : (p.connect ?? parts.connect);
      // So may handles: a lifeline's header and its tail.
      const handles =
        p.handles && parts.handles
          ? [...parts.handles, ...p.handles]
          : (p.handles ?? parts.handles);
      parts = {
        ...parts,
        ...p,
        ...(connect !== undefined ? { connect } : {}),
        ...(handles !== undefined ? { handles } : {}),
      };
    }
    // A kind's handles step aside while text is typed.
    if (parts.field && parts.kindHandles) {
      const { kindHandles: _aside, ...rest } = parts;
      parts = rest;
    }
    if (shown !== ALL_OVERLAYS) parts = shownParts(parts);
    const { selection, entered, row } = store.getState();
    if (walkAt !== null && !selection.includes(walkAt)) walkAt = null;
    // A gesture's own words while it runs (the angle while turning), else
    // what the handle under a resting pointer is.
    const hint =
      parts.hint ??
      (press || !hintFor || !feel.hover.hint
        ? null
        : hintAt(store.getState().doc, hoverTarget, hintPoint, labels));
    // A finger panning the view moves nothing.
    const dragging =
      press?.moved === true && !press.dead && press.gesture !== fingers.gesture;
    // The handle held, else the one under a resting pointer.
    const held = handleOf(press ? press.target : hoverTarget);
    const next = overlayOf(
      picture,
      shown.selection ? (parts.selecting ?? selection) : NO_IDS,
      shown.selection ? hover : null,
      {
        ...parts,
        focus: shown.selection ? walkAt : null,
        entered: shown.selection ? entered : null,
        row: shown.selectedRow && !parts.selecting ? row : null,
        hint: shown.hint ? hint : null,
        dragging,
        pointed: held ? { target: held, pressed: press !== null } : null,
      },
      viewport.get().zoom,
      feel
    );
    if (sameOverlay(next, overlay)) return false;
    overlay = next;
    return true;
  }

  /** What gestures draw with the overlays that are off left out. */
  function shownParts(parts: GestureOverlay): GestureOverlay {
    const out: { -readonly [K in keyof GestureOverlay]: GestureOverlay[K] } = {
      ...parts,
    };
    if (!shown.marquee) delete out.marquee;
    if (!shown.guides) delete out.guides;
    if (!shown.resizeHandles) {
      delete out.handles;
      delete out.resizeBox;
    }
    if (!shown.rotateHandle) delete out.rotate;
    if (!shown.lineHandles) {
      delete out.bends;
      delete out.labelPlace;
    }
    if (!shown.dropMarks) {
      delete out.drop;
      delete out.insert;
      delete out.stop;
    }
    if (!shown.ghost) delete out.ghost;
    if (!shown.regions) delete out.regions;
    if (!shown.kindHandles) delete out.kindHandles;
    if (!shown.hint) delete out.hint;
    if (!shown.holdRing) delete out.hold;
    if (!shown.textField) delete out.field;
    if (out.connect) {
      if (out.connect !== connectFrom) {
        connectFrom = out.connect;
        connectShown = shownConnect(out.connect, shown);
      }
      out.connect = connectShown;
    }
    return out;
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
    const c = next ?? (rearrange.busy() ? 'progress' : '');
    if (c === cursor) return;
    cursor = c;
    element.style.cursor = c;
  }

  // Keys first, so an arrow that nudges is taken before the viewport pans
  // with it.
  element.addEventListener('keydown', e => keys.onKeyDown(e), {
    signal: abort.signal,
  });
  element.addEventListener('keyup', e => keys.onKeyUp(e), {
    signal: abort.signal,
  });
  element.addEventListener('blur', () => keys.onBlur(), {
    signal: abort.signal,
  });
  element.addEventListener('focus', () => keys.onFocus(), {
    signal: abort.signal,
  });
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
  const addedSize = unsizedSides(element);
  for (const side of addedSize) element.setAttribute(side, UNSIZED[side]);

  const viewport = createViewport(element, {
    mode: 'full-page',
    pressToPan: options.pressToPan === true,
    readableZoom: readableZoom(options.readableFit, theme?.node.fontSize),
    ...viewOf(feel),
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
    view: {
      zoom: () => viewport.get().zoom,
      visible() {
        const r = element.getBoundingClientRect();
        const a = viewport.toCanvas(r.left, r.top);
        const b = viewport.toCanvas(r.left + r.width, r.top + r.height);
        return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      },
      toCanvas: (x, y) => viewport.toCanvas(x, y),
    },
    hits: { targetAt, stackAt, index: hitIndex },
    shows: name => shown[name] || handing === name || press?.handed === name,
    measureNode,
    get theme() {
      return theme;
    },
    edit: openEdit,
    frames(region) {
      // Only a region the built-in sequence layout places is laid out
      // again frame by frame here (`relayRegions`).
      const st = store.getState();
      const group = region === null ? undefined : lookup(st.doc, region);
      const follows =
        group?.kind === 'group' &&
        isSequenceRule(group.el.layout?.name, st.kinds) &&
        regionLayout !== null;
      return (follows ? openEdit() : null) ?? store.gesture();
    },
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
    drawNow: () => flush(),
    drawFromDocument: () => redraw(),
    command: name => commands.get(name),
    ownKinds: () => options.ownKinds ?? OWN_KINDS,
    followed(name) {
      const entry = commands.get(name);
      if (entry) PERFORMERS.get(entry.run)?.changed?.();
    },
    layoutUnit(kind, region, inner) {
      const p = picture;
      if (!p) return undefined;
      const sizes = p.measured.sizes;
      // A region the built-in sequence layout places is laid out at once
      // by that layout, once it is loaded.
      const group = region === null ? undefined : lookup(p.doc, region);
      const st = store.getState();
      if (
        group?.kind === 'group' &&
        isSequenceRule(group.el.layout?.name, st.kinds)
      ) {
        if (!regionLayout || region === null) return undefined;
        return regionLayout(st.doc, region, sizes, {
          shapes,
          inner,
          kinds: st.kinds,
        })?.geometry;
      }
      const layout = kind.layout;
      if (typeof layout !== 'object' || !layout.runNow) return undefined;
      try {
        const out = layout.runNow(inner, {
          shapes,
          sizes,
          ...(readsRtl() ? { reading: 'rtl' as const } : {}),
        });
        const origin =
          region === null ? { x: 0, y: 0 } : p.region(region)?.origin;
        if (!origin) return undefined;
        const size = new Map(sizes.nodes.map(n => [n.id, n]));
        // A size the layout changed is the box, as the layout's own run
        // makes it; one it left is the size measured.
        const given = new Map(inner.nodes.map(n => [n.id, n]));
        const nodes = out.doc.nodes.flatMap(n => {
          const sz = size.get(n.id);
          const was = given.get(n.id);
          return n.x === undefined || n.y === undefined || !sz
            ? []
            : [
                {
                  id: n.id,
                  x: origin.x + n.x,
                  y: origin.y + n.y,
                  w: n.w !== was?.w && Number(n.w) > 0 ? (n.w as number) : sz.w,
                  h: n.h !== was?.h && Number(n.h) > 0 ? (n.h as number) : sz.h,
                },
              ];
        });
        let x0 = 0;
        let y0 = 0;
        let x1 = 0;
        let y1 = 0;
        nodes.forEach((b, i) => {
          x0 = i ? Math.min(x0, b.x) : b.x;
          y0 = i ? Math.min(y0, b.y) : b.y;
          x1 = i ? Math.max(x1, b.x + b.w) : b.x + b.w;
          y1 = i ? Math.max(y1, b.y + b.h) : b.y + b.h;
        });
        return {
          nodes,
          groups: [],
          edges: [...(out.edges ?? [])],
          bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
        };
      } catch {
        return undefined;
      }
    },
    measurer: () => measurer,
    announce(text) {
      announcement = text;
      notify();
    },
    bound(e) {
      const key = keys.keyIn(e);
      const action = keymap(key);
      // A tool's key types into the one selected node instead, as typing
      // there always has.
      if (action?.type === 'tool' && textGesture.types()) return false;
      return action !== null || keymap.find?.(key) != null;
    },
    rowAt: (id, at) => rows.at(id, at),
    labels: () => labels,
    snapping: () => snapping,
    feel: () => feel,
    pointerType: () => pointerType,
    openContextMenu: (input, source) => reports.openMenu(input, source),
    allows: ability => policyAllows(store.getState().policy, ability),
    routes: {
      routeAfter(doc, id) {
        const path = pathsAfter(doc)?.find(e => e.id === id);
        return path ? path.points.map(q => ({ x: q.x, y: q.y })) : null;
      },
      routesAfter(doc) {
        const p = picture;
        const out: { id: Id; points: Point[] }[] = [];
        for (const e of pathsAfter(doc) ?? []) {
          const was = p?.edge(e.id)?.points;
          if (
            !was ||
            was.length !== e.points.length ||
            was.some((q, i) => q.x !== e.points[i]?.x || q.y !== e.points[i]?.y)
          )
            out.push({ id: e.id, points: e.points.map(q => ({ ...q })) });
        }
        return out;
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
        if (!routed || routedCount(p.doc, p.geometry, given) > limit) {
          // Nothing is routed: a label given back sits in the middle of its
          // line, as a line drawn here afresh has it.
          const path = p.edge(id);
          const size = p.measured.sizes.edgeLabels.find(
            l => l.id === id
          )?.label;
          return (path && labeled(path, size).label) ?? null;
        }
        // As `keepRoutes` will draw it.
        const shown = memory.recall(doc) ?? {
          doc: p.doc,
          geometry: p.geometry,
        };
        const r = createEditRouter(
          routable(doc, given),
          p.geometry,
          p.measured.sizes,
          {
            ...drawnWith(),
            drawn: {
              doc: routable(shown.doc, given),
              boxes: shown.geometry,
              paths: shown.geometry.edges,
            },
          }
        );
        return r.paths().find(e => e.id === id)?.label ?? null;
      },
    },
    connecting: {
      canConnect: () => {
        const st = store.getState();
        return connectRuleOf(st.policy.canConnect, st.kinds);
      },
      mergeOnDrop: options.mergeOnDrop === true,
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
    },
    text: {
      editable: id => shown.textField && options.textEditable?.(id) !== false,
      openField: id => textGesture.open(id),
      addWithField: (node, at, index) => textGesture.add(node, at, index),
      nameAdded: id => connected.name(id),
    },
  };

  /** Every path the editing router gives were the document `doc`, every
   *  route of the picture kept where the change leaves it; null where
   *  nothing is routed while editing. */
  function pathsAfter(doc: DiagramDoc): readonly EdgePath[] | null {
    const p = picture;
    if (!p || !routed || routedCount(p.doc, p.geometry, given) > limit)
      return null;
    return createEditRouter(
      routable(doc, given),
      p.geometry,
      p.measured.sizes,
      {
        ...drawnWith(),
        drawn: {
          doc: routable(p.doc, given),
          boxes: p.geometry,
          paths: p.geometry.edges,
        },
      }
    ).paths();
  }

  /** Keeps a refused connection for the host and says why. */
  function refuse(r: ConnectionRefusal): void {
    refusal = r;
    announcement = labels.connectionRefused(r.reason);
    notify();
  }
  const made = createGestures(context);
  const gestures: SessionGesture[] = [...made.list];
  const textGesture = made.text;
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
  /** The context menu and double click reports. */
  const reports = createReports({
    store,
    viewport,
    picture: () => picture,
    destroyed: () => destroyed,
    targetAt,
    selectionChange,
    visible: () => context.view.visible(),
    boxOf,
    notify,
  });
  /** Tidying and laying out again. */
  const rearrange = createRearrange({
    store,
    sceneOptions,
    picture: () => picture,
    measurer: () => measurer,
    destroyed: () => destroyed,
    labels: () => labels,
    measureOptions,
    layoutOptions: () => ({
      shapes,
      routeLimit: limit,
      ...(options.worker !== undefined ? { worker: options.worker } : {}),
      ...(options.stackLeavesOver !== undefined
        ? { stackLeavesOver: options.stackLeavesOver }
        : {}),
      ...(given.layouts ? { layouts: given.layouts } : {}),
      ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
      ...(given.kinds ? { kinds: given.kinds } : {}),
      ...(readsRtl() ? { reading: 'rtl' as const } : {}),
    }),
    glideFrom(p) {
      glideFrom = p;
    },
    rerouteNext(ids) {
      rerouteNext = ids;
    },
    writing(fn) {
      writing = true;
      try {
        return fn();
      } finally {
        writing = false;
      }
    },
    adopt,
    say(text) {
      announcement = text;
      notify();
    },
    busyChanged() {
      refreshCursor();
      notify();
    },
  });

  /** What the session says of the steps taken. */
  const said = createSaid({
    store,
    labels: () => labels,
    destroyed: () => destroyed,
    say(text) {
      announcement = text;
      notify();
    },
  });
  /** The rows of a table or a class box, on the canvas. */
  const rows = createRows({
    store,
    picture: () => picture,
    allows: ability => policyAllows(store.getState().policy, ability),
    reveal: box => revealBox(box),
  });
  const placing = made.place.controls;
  placed = () => placing.get();
  const marquee = made.marquee;
  /** The keys on the canvas. */
  const keys = createKeyDispatch({
    store,
    keymap,
    // A kind's handle the keys are on is asked first, so Space presses it
    // before it is the hand that pans; it takes no key otherwise.
    gestures: [made.kindMove, ...gestures.filter(g => g !== made.kindMove)],
    text: textGesture,
    connected,
    destroyed: () => destroyed,
    press: () => press,
    labels: () => labels,
    say(text) {
      announcement = text;
      notify();
    },
    perform,
    isNudge,
    isWalk: type => WALKS[type] !== undefined,
    commitNudge,
    tidyNow,
    ownKinds: context.ownKinds,
    addFirst: () => addFirst(context),
  });
  /** Fingers, read by the session itself. */
  const fingers = createFingers({
    store,
    viewport,
    win,
    reports,
    marquee,
    now,
    destroyed: () => destroyed,
    tool: () => tool,
    pointerType: () => pointerType,
    feel: () => feel,
    press: () => press,
    dropPress() {
      pressAbort?.abort();
      pressAbort = null;
      press = null;
    },
    targetAt,
    selectionChange,
    doubleAt,
    refreshCursor,
    refreshOverlay,
    notify,
  });
  gestures.push(fingers.gesture);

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
      picture &&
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
    reports.dropMenu();
    redraw(true);
  });
  const offSelection = store.onSelectionChange(event => {
    if (destroyed) return;
    announcement = describeSelection(
      store.getState().doc,
      event.selection,
      labels,
      event.entered,
      event.row
    );
    refreshOverlay();
    notify();
  });

  // Drawing from the document.

  async function draw(
    source: DiagramDoc,
    growing = false
  ): Promise<Drawn | string | null> {
    // A document whose own rule seats every node is edited as one region
    // on a free canvas, written in with the places so it is no undo step.
    const edited = asEdited(source, given);
    const doc = edited.doc;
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
    const vis = visibility(doc, given);
    let drawn = 0;
    for (const e of doc.edges) if (vis.edges.has(e.id)) drawn++;
    const regioned = hasSeatingRegions(doc);
    if (regioned) loadRegionLayout();
    if (drawn > limit && allPlaced(doc) && !regioned)
      return {
        measured,
        geometry: unrouted(doc, measured),
        positions: edited.ops,
        notes: measured.notes,
      };
    // With regions whose rules place their members, layout gives the boxes
    // and the lines those regions draw, and the rest are routed from the
    // picture shown: one edit inside a mind map never routes the whole
    // canvas again. So is a picture that grows as text arrives: only new
    // lines and those at boxes that moved are routed. A load is routed
    // afresh.
    const carried = (regioned || growing) && picture !== null && !fresh;
    const movable = growing && mayMove ? drawnSizes(doc, mayMove(doc)) : null;
    // A region whose rule is not the sequence one grows from the picture
    // on screen while text arrives, and is laid out afresh once at the end.
    const grown = regioned && growing && picture ? picture.geometry : null;
    const freshRegions = regrow;
    regrow = false;
    const laid = await layoutDoc(doc, measured.sizes, {
      ...(carried ? { routes: 'none' as const } : {}),
      ...(grown ? { previous: grown } : {}),
      ...(freshRegions ? { freshRegions } : {}),
      ...(movable?.size ? { mayMove: movable } : {}),
      shapes,
      ...(given.layouts ? { layouts: given.layouts } : {}),
      ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
      ...(given.kinds ? { kinds: given.kinds } : {}),
      ...(options.stackLeavesOver !== undefined
        ? { stackLeavesOver: options.stackLeavesOver }
        : {}),
      ...(readsRtl() ? { reading: 'rtl' as const } : {}),
      signal: layoutAbort.signal,
      ...(options.worker !== undefined ? { worker: options.worker } : {}),
    });
    if (destroyed) return null;
    if (!laid.ok) {
      if (laid.reason === 'aborted') return null;
      return laid.notes[0]?.message ?? labels.layoutFailed;
    }
    const positions: Op[] = [...edited.ops];
    const byId = new Map(doc.nodes.map(n => [n.id, n]));
    const editing = editingReader(doc, given);
    for (const b of laid.geometry.nodes) {
      const n = byId.get(b.id);
      // A stack member's place is the stack's, and a region member's its
      // region's, and where a rule sets every place it is the rule's:
      // never written.
      if (isSeated(doc, b.id) || !editing(b.id).byPosition) continue;
      // Whole units, so the document reads cleanly and moving by whole
      // units never leaves a trail of rounding in it; a turned node keeps
      // the hundredths its place may have, so it is never nudged.
      const whole = b.angle ? round2 : Math.round;
      const x = whole(b.x);
      const y = whole(b.y);
      if (n && (n.x !== x || n.y !== y))
        positions.push({ op: 'update', id: b.id, set: { x, y } });
    }
    positions.push(...regionBounds(doc, laid.geometry));
    positions.push(...keeperBends(doc, laid));
    return {
      measured,
      geometry: carried
        ? unrouted(doc, measured, laid.geometry)
        : laid.geometry,
      positions,
      notes: [...measured.notes, ...laid.notes],
    };
  }

  /** The bounds to write on each region whose rule places its members, so
   *  it is drawn where it is on the next drawing too: `x` and `y` where its
   *  rule's own frame starts (for a mind map, its root's centre), `w` and
   *  `h` the size of its box, in whole units, as a stack keeps its corner
   *  and its last size. Its size is only ever read as what it was drawn
   *  at, never as a limit. */
  function regionBounds(doc: DiagramDoc, geometry: Geometry): Op[] {
    const ops: Op[] = [];
    if (!geometry.regions) return ops;
    const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
    for (const r of geometry.regions) {
      const g = groups.get(r.id);
      if (!g) continue;
      const set = {
        x: Math.round(r.origin.x),
        y: Math.round(r.origin.y),
        w: Math.round(r.w),
        h: Math.round(r.h),
      };
      if (g.x !== set.x || g.y !== set.y || g.w !== set.w || g.h !== set.h)
        ops.push({ op: 'update', id: r.id, set });
    }
    return ops;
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
    const locked = new Set(
      doc.edges.filter(e => lockedBy(doc, e.id) !== undefined).map(e => e.id)
    );
    return bendChangeOps(doc, changes, id => now.get(id), {
      isLocked: id => locked.has(id),
      host: given,
    });
  }

  function measureOptions(m: TextMeasurer): MeasureOptions {
    return {
      shapes,
      measurer: m,
      ...(given.icons ? { icons: given.icons } : {}),
      ...(theme ? { theme } : {}),
      nodeSize: options.nodeSize,
      ...(given.defaultLayout ? { defaultLayout: given.defaultLayout } : {}),
      ...(given.kinds ? { kinds: given.kinds } : {}),
    };
  }

  /** One node measured on its own, as it would be in its document: in
   *  the kind of diagram its region draws, or the document's own. */
  function measureNode(
    node: Parameters<MeasureNode>[0]
  ): ReturnType<MeasureNode> {
    if (!measurer) return null;
    const { group, lifeline: _l, ...alone } = node;
    const kind = picture ? kindWithin(picture.doc, group) : undefined;
    // A mind map's topic is measured where it hangs, which sets its look.
    const among =
      picture && kind === 'mindmap'
        ? inPlace(picture.doc, alone)
        : { nodes: [alone], edges: [] };
    // A node of a kind that says how its nodes look, as it looks where it
    // stands in the document.
    const look = picture
      ? kindLookOf(picture.doc, node, given.kinds, theme)
      : undefined;
    const one = measure(
      {
        version: 1,
        ...(kind ? { kind } : {}),
        ...(picture?.doc.icons ? { icons: picture.doc.icons } : {}),
        ...among,
      },
      look
        ? { ...measureOptions(measurer), lookOf: () => look }
        : measureOptions(measurer)
    );
    const size = one.sizes.nodes[0];
    const text = one.nodes[0];
    return size && text ? { size: { w: size.w, h: size.h }, text } : null;
  }

  /** A geometry for a diagram too large to route: boxes where the
   *  document puts them, frames fitted round them, and edges kept as they
   *  were drawn, carried where their ends moved, or straight. Only a
   *  document `allPlaced` takes, so no visible node is a stack member.
   *  With `laid`, a drawing layout gave with only the lines regions draw
   *  themselves, its boxes, frames and those lines are kept, and every
   *  other line is found as here; the editing router then routes again
   *  the ones a change has to change. */
  function unrouted(
    doc: DiagramDoc,
    measured: Measured,
    laid?: Geometry
  ): Geometry {
    const vis = visibility(doc, given);
    if (laid) return withLines(doc, measured, laid, vis);
    const sizes = new Map(measured.sizes.nodes.map(s => [s.id, s]));
    const nodes: NodeBox[] = [];
    const angles = anglesOf(doc, doc.nodes, given);
    const flips = flipsOf(doc, doc.nodes, given, sceneOptions.shapes);
    for (const n of doc.nodes) {
      const s = sizes.get(n.id);
      if (!vis.nodes.has(n.id) || !s || n.x === undefined || n.y === undefined)
        continue;
      const angle = angles.get(n.id);
      nodes.push({
        id: n.id,
        x: n.x,
        y: n.y,
        w: s.w,
        h: s.h,
        ...(angle ? { angle } : {}),
        ...flipFields(flips.get(n.id)),
      });
    }
    const seed = new Picture(
      doc,
      measured,
      { nodes, groups: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } },
      sceneOptions,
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
    return withLines(doc, measured, { nodes, groups, edges: [] }, vis, seed);
  }

  /** `boxes` with every visible line of `doc` it does not draw yet kept as
   *  it was drawn, carried where its ends moved, or straight. `seed` is a
   *  picture of those boxes, when one is made already. */
  function withLines(
    doc: DiagramDoc,
    measured: Measured,
    boxes: Omit<Geometry, 'bounds'>,
    vis: ReturnType<typeof visibility>,
    made?: Picture
  ): Geometry {
    const nodes = boxes.nodes;
    const groups = boxes.groups;
    const drawn = new Map(boxes.edges.map(p => [p.id, p]));
    const seed =
      made ??
      new Picture(
        doc,
        measured,
        { ...boxes, edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } },
        sceneOptions,
        {
          viewBox: { x: 0, y: 0, w: 0, h: 0 },
          title: '',
          description: '',
          items: [],
        }
      );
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
      const own = drawn.get(e.id);
      if (own) {
        edges.push(own);
        continue;
      }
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
      if (drawn.has(path.id)) continue;
      const e = byId.get(path.id);
      if (e?.labelAt !== undefined)
        edges[i] = withSetLabel(path, doc, e, nodes);
      else if (wasSet.has(path.id))
        edges[i] = labeled(path, labels.get(path.id)?.label);
    }
    const g = { nodes, groups, edges };
    const regions = boxes.regions ? { regions: boxes.regions } : {};
    return { ...g, ...regions, bounds: geometryBounds(g) };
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
        // The picture grows while text arrives, and while what waited
        // lands into a writing that ended. While a pointer moves, a growth
        // that cost more than a frame can spare waits until it rests, so a
        // drag never drops frames for it.
        const growing =
          (store.getState().streaming || mayMove !== null) && picture !== null;
        if (growing && press?.moved && growthCost > GROWTH_WHILE_MOVING_MS)
          await rested();
        if (destroyed) return;
        const { doc, version } = store.getState();
        const began = now();
        let drawn: Drawn | string | null;
        try {
          drawn = await draw(doc, growing);
        } catch (e) {
          drawn = e instanceof Error ? e.message : String(e);
        }
        if (destroyed || drawn === null) return;
        const after = store.getState();
        // A picture that grows as text arrives is kept when everything
        // since it began only moved what a person holds: those take their
        // places from the store when it is shown.
        const hold = after.version === version ? null : heldNow();
        if (
          wanted ||
          (hold !== null && !(growing && onlyHeldMoved(doc, after.doc, hold)))
        ) {
          wanted = true;
          continue;
        }
        if (typeof drawn === 'string') {
          status = 'error';
          error = drawn;
          notify();
          continue;
        }
        let shown = after.doc;
        const positions = hold
          ? drawn.positions.filter(op => !('id' in op) || !hold.has(op.id))
          : drawn.positions;
        if (positions.length > 0) {
          writing = true;
          let out: ReturnType<DiagramStore['apply']>;
          try {
            out = store.apply(positions, {
              ifVersion: after.version,
              merge: true,
              source: 'layout',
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
          sceneOptions
        );
        if (positions.length > 0 || hold) {
          // The positions written are whole units, a fraction away from
          // where layout put the nodes, and what is held has moved on since
          // the drawing began: bring the picture to them.
          next.carry(next.move(shown).deltas);
          next.redrawAll();
        }
        if (growing && picture && !glideFrom) {
          // Boxes the layout moved to make room glide, and what is new
          // fades in.
          const moved = new Set<Id>();
          for (const op of positions) if ('id' in op) moved.add(op.id);
          // So do the members of a region its rule placed again.
          for (const n of shown.nodes)
            if (isSeated(shown, n.id)) moved.add(n.id);
          const lines = new Set<Id>();
          for (const e of shown.edges)
            if (moved.has(e.from) || moved.has(e.to)) lines.add(e.id);
          glideFrom = picture;
          glideOnly = { moved, lines };
        }
        adopt(next, keepRoutes(next));
        if (growing) growthCost = now() - began;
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
    if (fresh || !was) return null;
    // With no line to route on a canvas of regions that draw their own,
    // or laid out whole by a layout that draws every line, there is
    // nothing to keep and no router to build.
    const count = routedCount(next.doc, next.geometry, given);
    if (
      count > limit ||
      (count === 0 &&
        (hasSeatingRegions(next.doc) || laidWhole(next.doc, given)))
    )
      return null;
    const shown = memory.recall(next.doc) ?? {
      doc: was.doc,
      geometry: was.geometry,
    };
    const r = createEditRouter(
      routable(next.doc, given),
      next.geometry,
      next.measured.sizes,
      {
        ...drawnWith(),
        drawn: {
          doc: routable(shown.doc, given),
          boxes: shown.geometry,
          paths: shown.geometry.edges,
        },
      }
    );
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
      const g = planGlide(
        glideFrom.geometry,
        next.geometry,
        ++glideCount,
        glideOnly
      );
      if (g) glide = g;
      glideFrom = null;
      glideOnly = undefined;
    }
    picture = next;
    routed = routedCount(next.doc, next.geometry, given) <= limit;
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
   *  it while the diagram changes under it, except that a fitted view
   *  follows what is written while text arrives, until the first press. */
  function setBounds(): void {
    if (!picture) return;
    const bounds = picture.scene.viewBox;
    if (fitNext) {
      fitNext = false;
      letGo = false;
      viewport.setBounds(bounds);
      viewport.fit({ opening: true });
      return;
    }
    const follow = (store.getState().streaming || settled) && !letGo;
    settled = false;
    if (follow && viewport.isFitted()) {
      viewport.setBounds(bounds, { animate: true });
      return;
    }
    // The view stays where it is, and stops being the fitted one only when
    // the picture's bounds changed.
    viewport.setBounds(bounds, { keep: true });
    if (!viewport.isFitted()) letGo = false;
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
    // A canvas of regions whose every line a region draws, or one laid out
    // whole by a layout that draws every line, has nothing to route.
    if (
      (hasSeatingRegions(picture.doc) || laidWhole(picture.doc, given)) &&
      routedCount(picture.doc, picture.geometry, given) === 0
    )
      return null;
    if (router && routerFor === picture) return router;
    // Seeded with the picture's own paths, it keeps every one of them
    // until an edit has to change it.
    router = createEditRouter(
      routable(picture.doc, given),
      picture.geometry,
      picture.measured.sizes,
      {
        ...drawnWith(),
        drawn: {
          doc: routable(picture.doc, given),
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
        ...drawnWith(),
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
      if (t && isOn(t)) return t;
    }
    return null;
  }

  /** Whether the overlay that draws `t` is on: a handle of one that is
   *  off is never under the pointer. */
  function isOn(t: Target): boolean {
    const name = HANDLE_OVERLAY[t.kind];
    return name === undefined || shown[name];
  }

  function diagramAt(p: Point): Target {
    const hit = hitIndex()?.hitTest(p, {
      zoom: viewport.get().zoom,
      tolerance: feel.hover.reach,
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
      const vis = visibility(pic.doc, given);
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
   *  `GestureHits.stackAt`). */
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
      tolerance: feel.hover.reach,
    }) ?? [])
      add(h.id);
    // The frames round the point, innermost first, below what they hold.
    const pic = picture;
    if (pic) {
      frameBodyAt(p);
      const round = (bodies?.frames ?? []).filter(id => {
        const b = pic.box(id);
        return b !== undefined && holds(b, p);
      });
      const depth = bodies?.depth;
      round.sort((a, b) => (depth?.get(b) ?? 0) - (depth?.get(a) ?? 0));
      for (const id of round) add(id);
    }
    return out;
  }

  // Moving: the session's own batches.

  /** Lays out again each region of `regions`, which `doc` spaced, sized
   *  or put in another order since `was`, and draws what changed; without
   *  the region layout loaded yet, draws the whole picture again. */
  function relayRegions(
    p: Picture,
    was: DiagramDoc,
    doc: DiagramDoc,
    regions: ReadonlySet<Id>,
    r: EditRouter | null
  ): void {
    const lay = regionLayout;
    if (!lay) {
      redraw();
      return;
    }
    // A header given another size is measured again at it.
    const before = new Map(was.nodes.map(n => [n.id, n]));
    for (const n of doc.nodes) {
      const o = before.get(n.id);
      if (o && o !== n && (o.w !== n.w || o.h !== n.h) && isSeated(doc, n.id))
        p.remeasure(n, measureNode);
    }
    for (const id of regions) {
      const drawn = lay(doc, id, p.measured.sizes, {
        shapes,
        kinds: store.getState().kinds,
      });
      if (!drawn) {
        redraw();
        return;
      }
      const placed = p.placeRegion(drawn);
      for (const x of placed.ids) dirty.add(x);
      if (r && placed.changes.length > 0) r.move(placed.changes);
    }
    regionStepped = true;
  }

  /** The document moved some nodes, or bent some edges: boxes, frames
   *  and edges follow. */
  function moved(doc: DiagramDoc): void {
    const p = picture as Picture;
    const was = p.doc;
    const m = p.move(doc, measureNode);
    const r = routed ? ensureRouter() : null;
    // A sequence region whose members were spaced, sized or put in another
    // order is laid out again on its own, the rest of the picture kept. A
    // document laid out whole by a layout that sets every place has nothing
    // a person moves by hand: any change to its things is drawn again.
    const spaced =
      laidWhole(doc, given) &&
      (was.nodes !== doc.nodes || was.edges !== doc.edges)
        ? null
        : respaced(was, doc, store.getState().kinds);
    // A drawing already running sees this change when it ends: it is
    // drawn again unless only what is held moved, which the picture then
    // takes from the store.
    if (spaced === null) {
      if (!running) redraw();
    } else if (spaced.size > 0) relayRegions(p, was, doc, spaced, r);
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
    // What a region laid out again just now holds is drawn where that
    // layout put it: its lines are not carried on top of it.
    const deltas =
      spaced && spaced.size > 0
        ? outsideRegions(m.deltas, doc, spaced, store.getState().kinds)
        : m.deltas;
    // Labels and hollow heads over a backdrop that moved take another
    // colour: they are built again.
    for (const id of m.over) dirty.add(id);
    if (r) {
      for (const id of m.ids) dirty.add(id);
      r.move(m.changes);
      // The lines regions draw are never the router's: they go with their
      // ends, which only move together, with their region.
      const own = ownLines(p.doc, given);
      if (own.size > 0) for (const id of p.carry(deltas, own)) dirty.add(id);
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
      for (const id of p.carry(deltas)) dirty.add(id);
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
      if ((end === 'from' ? e.fromPort : e.toPort) === undefined) return null;
      const id = end === 'from' ? e.from : e.to;
      return fixedEndShift(
        shapes,
        doc.nodes.find(n => n.id === id),
        end === 'from' ? a : b,
        e,
        path,
        end
      );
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
    if (!p || routed) return;
    if (!reroute) {
      if (movedSince.size === 0) return;
      const ids: Id[] = [];
      const own = ownLines(p.doc, given);
      for (const e of p.doc.edges)
        if (
          (movedSince.has(e.from) || movedSince.has(e.to)) &&
          p.edge(e.id) &&
          !own.has(e.id)
        )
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
        drawnWith()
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

  function runMine<A>(
    gesture: Gesture,
    command: Command<A>,
    args: A,
    options?: RunOptions
  ): void {
    mine = true;
    try {
      gesture.run(command, args, options);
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
      // Coming onto a handle or off one shows in the overlay.
      const onto = handleOf(t);
      const pointed =
        onto !== null || handleOf(hoverTarget) !== null
          ? JSON.stringify(onto) !== JSON.stringify(handleOf(hoverTarget))
          : false;
      hoverTarget = t;
      // A frame's body shows the frame as what a click there would take.
      const id =
        t.kind === 'element'
          ? t.hit.id
          : t.kind === 'empty'
            ? (t.frame ?? null)
            : null;
      refreshCursor();
      if (id !== hover || hinted || pointed) {
        hover = id;
        if (refreshOverlay()) notify();
      }
    }
  }

  // Live edits.

  function openEdit(): LiveEdit | null {
    if (!picture || current || destroyed) return null;
    ensureRouter();
    const gesture = store.gesture();
    const before = picture.snapshot();
    const edit: OpenEdit = {
      gesture,
      get open() {
        return current === edit && gesture.open;
      },
      run(command, args, options) {
        if (current === edit) runMine(gesture, command, args, options);
      },
      commit() {
        if (current !== edit) return;
        current = null;
        // Frames the gesture fitted round a nesting of its own are fitted
        // again from the document, as layout fits them.
        const regrouped = picture?.regrouped === true;
        const stepped = regionStepped;
        regionStepped = false;
        settleMoves();
        // A commit changes the document only when the store's `canChange`
        // refuses the gesture and takes it back: the picture goes back
        // with it, as on a cancel.
        const was = store.getState();
        gesture.commit();
        const now = store.getState();
        if (now.version !== was.version && now.history === was.history)
          putBack();
        else if (regrouped || stepped) redraw();
      },
      cancel() {
        if (current !== edit) return;
        current = null;
        regionStepped = false;
        restoring = true;
        try {
          gesture.cancel();
        } finally {
          restoring = false;
        }
        putBack();
      },
    };
    /** Shows the picture from before the edit again, the document being
     *  back where it was. */
    function putBack(): void {
      waiting = false;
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
    }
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
    // Cheap below the routing limit, and it gives the background and the
    // view box their new size. Lines a region draws are not routed, so a
    // canvas of regions may be routed and still large: there only what
    // changed is built again, as in a diagram too large to route.
    if (
      routed &&
      (picture.scene.items.length <= SHIFT_ABOVE ||
        !hasSeatingRegions(picture.doc))
    ) {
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
    if (regionStepped && !current) {
      regionStepped = false;
      redraw();
    }
    idleLater();
  }

  /** The nodes among `ids` drawn now where `doc` places them, each with
   *  the size it is drawn at. One whose place changed since, by an undo
   *  or a person, holds still in this layout. */
  function drawnSizes(
    doc: DiagramDoc,
    ids: ReadonlySet<Id>
  ): Map<Id, { w: number; h: number }> {
    const out = new Map<Id, { w: number; h: number }>();
    for (const n of doc.nodes) {
      const b = ids.has(n.id) ? picture?.box(n.id) : undefined;
      if (b && b.x === n.x && b.y === n.y) out.set(n.id, { w: b.w, h: b.h });
    }
    return out;
  }

  /** What a person holds now: see `EditorSession.held`. */
  function heldNow(): ReadonlySet<Id> {
    const out = new Set(store.gestureIds());
    if (press?.on && !press.dead) out.add(press.on);
    if (overlay.field) out.add(overlay.field.id);
    const row = store.getState().row;
    if (row) out.add(row.id);
    return out;
  }

  /** Resolves once the pointer of a press has rested for a frame, or no
   *  press is open. */
  function rested(): Promise<void> {
    return new Promise(resolve => {
      const check = (): void => {
        if (destroyed || !press?.moved || now() - movedAt >= 16) resolve();
        else win.requestAnimationFrame(check);
      };
      win.requestAnimationFrame(check);
    });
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

  function onPointerDown(e: PointerEvent, handed?: HandedPress): boolean {
    if (destroyed) return false;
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
    if (kind === 'touch' && fingers.down(e)) return false;
    if (press || !picture) return false;
    reports.closeMenu();
    connected.cancel();
    if (e.button !== 0 || (!handed && pans(e))) return false;
    commitNudge();
    const at = viewport.toCanvas(e.clientX, e.clientY);
    let input = { ...inputOf(e, at), target: targetAt(at), tool };
    hover = null;
    hoverPending = null;
    const touch = kind === 'touch';
    const st = store.getState();
    // A finger on empty canvas pans rather than drawing the rectangle,
    // which a long press starts instead; so does one on anything else no
    // gesture takes. A press handed in is offered as on each control it
    // may stand for, and is no one else's.
    let gesture: SessionGesture | undefined;
    if (handed) {
      handing = handed.overlay;
      for (const target of handed.targets) {
        const given = { ...input, target };
        gesture = gestures.find(g => g.press?.(given) === true);
        if (gesture) {
          input = given;
          break;
        }
      }
      handing = null;
    } else
      gesture =
        gestures.find(
          g => !(touch && g === marquee) && g.press?.(input) === true
        ) ?? (touch ? fingers.gesture : undefined);
    if (!gesture) return false;
    // A view that followed what was written lets go at the first press,
    // so nothing moves under the pointer: a glide stops where it is. It
    // stays fitted until the picture's bounds change.
    if (store.getState().streaming && viewport.isFitted()) {
      letGo = true;
      viewport.set(viewport.get());
    }
    press = {
      gesture,
      pointerId: e.pointerId,
      on: pressedId(input.target),
      target: input.target,
      start: { x: e.clientX, y: e.clientY },
      moved: false,
      dead: false,
      ...(handed ? { handed: handed.overlay } : {}),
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
    if (touch) fingers.pressed(press);
    pressAbort = new AbortController();
    const signal = pressAbort.signal;
    win.addEventListener('pointermove', onPressMove, { signal });
    win.addEventListener('pointerup', onPressUp, { signal });
    win.addEventListener('pointercancel', onPressCancel, { signal });
    win.addEventListener('keydown', onPressKey, { signal, capture: true });
    refreshCursor();
    if (refreshOverlay()) notify();
    return true;
  }

  function onPressMove(e: PointerEvent): void {
    const pr = press;
    if (!pr || e.pointerId !== pr.pointerId || pr.dead) return;
    movedAt = now();
    if (!pr.moved) {
      const slop = pr.touch ? feel.drag.afterTouch : feel.drag.after;
      if (!pastThreshold(pr.start, { x: e.clientX, y: e.clientY }, slop))
        return;
      fingers.clearHold();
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
    fingers.clearHold();
    if (frameId) {
      win.cancelAnimationFrame(frameId);
      frameId = 0;
    }
    const input = inputOf(e, viewport.toCanvas(e.clientX, e.clientY));
    if (!pr.dead) pr.gesture.end?.(input, pr.moved);
    if (pr.touch) fingers.lifted(pr, input);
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
    fingers.clearHold();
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
    if (fingers.justLifted()) return;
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
    return reports.askDoubleClick(input, source);
  }

  function onContextMenu(e: MouseEvent): void {
    // A finger asks for the menu by a long press of the session's own;
    // the browser's would put its callout over the canvas.
    if (fingers.echo()) {
      e.preventDefault();
      return;
    }
    if (destroyed || press || !reports.wantsMenus()) return;
    e.preventDefault();
    const at = viewport.toCanvas(e.clientX, e.clientY);
    reports.openMenu(inputOf(e, at), 'pointer');
  }

  /** The box round the drawn elements among `ids`, in canvas units: a
   *  turned node by its bounds. */
  function boxOf(ids: readonly Id[]): Rect | null {
    const pic = picture;
    if (!pic) return null;
    const boxes: Rect[] = [];
    for (const id of ids) {
      const b = pic.bounds(id) ?? pointsBox(pic.edge(id)?.points ?? []);
      if (b) boxes.push(b);
    }
    return boxesBox(boxes);
  }

  // The view.

  function zoomLimits(): { min: number; max: number } {
    const r = element.getBoundingClientRect();
    const bounds = picture ? picture.scene.viewBox : null;
    return {
      min: lowestZoom(
        feel.view.minZoom,
        bounds,
        { width: r.width, height: r.height },
        feel.view.fitPadding
      ),
      max: feel.view.maxZoom,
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
      feel.view.revealPadding,
      min,
      max,
      again ? Math.min(max, FIT_AGAIN_ZOOM) : 1
    );
    if (!view) return false;
    lastFit = { selection: key, view: viewport.set(view, { animate: true }) };
    return true;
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

  /** How far one press of an arrow chord goes, in canvas units: what the
   *  command is asked, by a grid cell where it keeps to the grid. */
  function pressAmount(args: unknown): number {
    const a = args as { by: Point; grid?: boolean };
    const grid = a.grid ? editorGrid(store.getState().doc) : null;
    const step = grid && grid.style !== 'none' ? grid.size : 1;
    return Math.abs(a.by.x + a.by.y) * step;
  }

  /** Where an arrow key takes the selection when it is made of members
   *  of one stack, which have no place to move: a turn along the stack or
   *  into the stack beside it (`stackStep`). */
  function stackTurn(args: unknown): Parameters<typeof setGroup>[1] | null {
    const st = store.getState();
    const by = (args as Parameters<typeof moveBy>[1]).by;
    const ids = (args as Parameters<typeof moveBy>[1]).ids;
    if (!st.selection.some(id => stackOf(st.doc, id))) return null;
    const ctx = contextFor(st.doc, {
      selection: st.selection,
      entered: st.entered,
      policy: st.policy,
      layouts: st.layouts,
      defaultLayout: st.defaultLayout,
      kinds: st.kinds,
    });
    return stackStep(ctx, by, ids) ?? null;
  }

  /** Runs `moveBy` or `resizeBy` as one press of a run of nudges, which
   *  ends as one undo step once the keys rest. On members of a stack an
   *  arrow key moves them a turn instead, through `setGroup`, and the
   *  picture is drawn again from the document as after a drop. */
  function nudgeWith(run: Command<never>, args: unknown): boolean {
    if (!picture || press) return false;
    if (store.getState().selection.length === 0) return false;
    // A kind's own move answers the arrows first, where it has keys: a
    // thing whose place is its kind's has no place to move, and an arrow
    // gives it its next turn, one step a press.
    if (run === moveBy) {
      const by = (args as { by: Point }).by;
      if (kindKeyStep(context, 'move', by, pressAmount(args))) {
        commitNudge();
        return true;
      }
    }
    const turn = run === moveBy ? stackTurn(args) : null;
    // What a kind's move makes of the chord that grows a node is part of
    // the run of presses, as growing a node is.
    const sized =
      run === resizeBy
        ? kindKeySteps(
            context,
            'resize',
            (args as { by: Point }).by,
            pressAmount(args)
          )
        : null;
    if (sized === true) return true;
    if (!nudge) {
      if (!turn) ensureRouter();
      nudge = { gesture: store.gesture(), timer: 0 };
    }
    if (turn) nudge.gesture.run(setGroup, turn);
    else if (sized) {
      for (const s of sized.steps)
        runMine(nudge.gesture, s.command, s.args, {
          command: s.name,
          needs: s.needs,
        });
      if (sized.word) context.announce(sized.word);
    } else if (run === resizeBy)
      runMine(nudge.gesture, resizeBy, withLeast(args) as ResizeByArgs);
    else runMine(nudge.gesture, moveBy, args as Parameters<typeof moveBy>[1]);
    if (!turn) settleMoves();
    win.clearTimeout(nudge.timer);
    nudge.timer = win.setTimeout(commitNudge, NUDGE_RUN_MS);
    return true;
  }

  /** Does what `action` asks; `fromKey` when a key asked, so a run of
   *  arrow keys moving the selection is one undo step. */
  /** A text field opened on the topic a key or a control just added,
   *  once it is drawn. */
  function nameAdded(): void {
    const made = store.getState().selection[0];
    if (made !== undefined) connected.name(made);
  }

  /** A frame made with an empty title, as a column added beside the one
   *  selected on a board is, has its title field opened once it is drawn,
   *  as a placed node's label is, so the column is named as it is made. */
  function nameUntitled(): void {
    const st = store.getState();
    const made = st.selection[0];
    if (st.selection.length !== 1 || made === undefined) return;
    const found = lookup(st.doc, made);
    if (found?.kind === 'group' && !found.el.label) connected.name(made);
  }

  /**
   * The commands the session does more for than run them on the store,
   * by command, as `perform` takes them. `first` performs it before the
   * policy is asked or boxes are added; `byKey` performs it from a key,
   * where a run of presses is one undo step; `perform` performs it, or
   * gives undefined to run it as any other command; `changed` follows a
   * run that changed the document.
   */
  const PERFORMERS = new Map<unknown, Performer>([
    [addConnectedNode, { first: addConnectedBy }],
    [moveBy, { byKey: args => nudgeWith(moveBy, args) }],
    [resizeBy, { byKey: args => nudgeWith(resizeBy, args) }],
    [autoLayout, { perform: args => layOutBy(true, args) }],
    [autoLayoutSelection, { perform: args => layOutBy(false, args) }],
    [tidy, { perform: args => rearrange.tidy(tidy, args) }],
    [tidySelection, { perform: args => rearrange.tidy(tidySelection, args) }],
    [addChild, { changed: nameAdded }],
    [frameSelection, { changed: nameUntitled }],
    [addSibling, { changed: nameAdded }],
  ]);

  /** Lays out afresh through the session, which finds the places first;
   *  with places given, the command writes them as it is. */
  function layOutBy(whole: boolean, args: unknown): boolean | undefined {
    const a = args as AutoLayoutArgs;
    return a.places ? undefined : rearrange.autoLayout(whole, a);
  }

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
        // Out of a row of a table or a class box, back to the box.
        if (rows.leave()) return true;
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
        {
          // Out of a region: what is selected in a mind map or a sequence
          // diagram on the canvas gives way to the region itself.
          const ruled = (id: Id) => {
            const g = regionOf(st.doc, id);
            return g?.layout && g.layout.name !== 'stack' ? g.id : undefined;
          };
          const around = ruled(st.selection[0] as Id);
          if (
            around !== undefined &&
            st.selection.every(id => ruled(id) === around)
          ) {
            store.select([around]);
            return true;
          }
        }
        store.clearSelection();
        return true;
      case 'contextMenu':
        return reports.keyMenu();
      case 'nextHandle':
        commitNudge();
        return press ? false : made.kindMove.nextHandle();
      case 'fitSelection':
        return fitSelection();
      case 'fit':
        viewport.fit({ animate: true });
        return true;
      case 'tool':
        return chooseTool(action.tool, action.node);
      case 'command': {
        const entry = commands.get(action.name);
        if (!entry || press) return false;
        const own = PERFORMERS.get(entry.run);
        if (own?.first) {
          commitNudge();
          return own.first(action.args);
        }
        const given = withBoxes(action.args ?? NO_ARGS);
        // An arrow key's move, or a key that sizes, is told to the host's
        // `onMove` or `onResize` as one.
        const args =
          fromKey &&
          (entry.run === moveBy || entry.run === resizeBy) &&
          isRecord(given)
            ? { ...given, source: 'keys' }
            : given;
        // The policy is asked first, so nothing starts that it refuses (a
        // run of nudges, an auto layout), and a connection it refuses says
        // why.
        const ctx = contextFor(st.doc, {
          selection: st.selection,
          entered: st.entered,
          policy: st.policy,
          layouts: st.layouts,
          defaultLayout: st.defaultLayout,
          kinds: st.kinds,
        });
        const no = policyRefusal(ctx, entry.run, args, entry.needs);
        if (no) {
          if (no.by === 'canConnect')
            refuse({ from: no.from, to: no.to, reason: no.reason });
          // A move or resize the host refuses is said, once for a run of
          // presses, and is still the key's: nothing changes, and the view
          // does not pan instead.
          if (no.by === 'onMove' || no.by === 'onResize') {
            const word =
              no.by === 'onMove' ? labels.moveRefused : labels.resizeRefused;
            if (announcement !== word) context.announce(word);
            return true;
          }
          return false;
        }
        if (own?.byKey && fromKey) return own.byKey(args);
        commitNudge();
        const done = own?.perform?.(args);
        if (done !== undefined) return done;
        const out = store.run(entry.run as Command<unknown>, args, {
          command: action.name,
          needs: entry.needs,
        });
        if (!out.ok || !out.changed) {
          // Merge lines and Separate lines say why nothing happened.
          const why =
            entry.run === mergeEnds
              ? mergeRefusal
              : entry.run === separateEnds
                ? separateRefusal
                : undefined;
          const r = why?.(ctx, args as never);
          if (why) {
            announcement = labels.mergeRefused(
              r ? labels.mergeReasons[r] : undefined
            );
            notify();
          }
          return false;
        }
        said.crossing();
        own?.changed?.();
        return true;
      }
      case 'stopStreaming':
        return perform({ type: 'host', name: 'stopStreaming' });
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
      case 'selectFollowing': {
        const next = followingSelection(st.doc, st.selection, st.kinds);
        if (!next) return false;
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
    if (!extend && rows.walk(move)) {
      commitNudge();
      return true;
    }
    const st = store.getState();
    const out = walkSelection(st.doc, p, st, walkAt, move, extend, turns, st);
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
    const m = Math.min(feel.view.revealPadding / z, r.w / 4, r.h / 4);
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
    const p = picture;
    return p ? withDrawnBoxes(args, () => drawnBoxes(p.geometry)) : args;
  }

  /** Listeners for the host's own actions, by name. */
  const hostListeners = new Map<string, Set<() => unknown>>();

  /** Chooses a tool as a key does: only one the policy and the diagram
   *  let a person use, and an armed shape for the place tool. */
  function chooseTool(next: string, node?: NodeSpec): boolean {
    if (press || destroyed) return false;
    const { policy } = store.getState();
    if (next === PLACE_TOOL) {
      if (!node || policy.readOnly) return false;
      placing.arm(node);
      return true;
    }
    if (next === TEXT_TOOL && !policyAllows(policy, 'editText')) return false;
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
    toClient: (x, y) => viewport.toClient(x, y),
    visibleRect: () => viewport.visibleRect(),
    perform,
    geometry: () => picture?.geometry ?? null,
    layoutContext() {
      // The font set's measurer once it is made.
      const measures = fontSet ? (measurer ?? undefined) : options.measurer;
      return {
        shapes,
        ...(measures ? { measurer: measures } : {}),
        ...(given.icons ? { icons: given.icons } : {}),
        ...(theme ? { theme } : {}),
        ...(options.worker !== undefined ? { worker: options.worker } : {}),
        labels: () => labels,
      };
    },
    onPortClick: (listener, opts) => connected.listenClicks(listener, opts),
    onShown(listener) {
      shownListeners.add(listener);
      if (picture && !destroyed) {
        const p = picture;
        listener({ doc: p.doc, geometry: p.geometry });
      }
      return () => {
        shownListeners.delete(listener);
      };
    },
    onView(listener) {
      const stop = viewport.subscribe(listener);
      if (!destroyed) listener(viewport.get());
      return stop;
    },
    addPolicy: layer => store.addPolicy(layer),
  };
  const extensions = extensionHost(element, store, extensionContext);
  /** The extensions the session attaches itself, after the host's: the
   *  clipboard, unless the host turned it off. */
  const ownExtensions: readonly EditorExtension[] =
    options.clipboard === false ? [] : [clipboard(options.onClipboard)];
  extensions.set([...(given.extensions ?? []), ...ownExtensions]);

  /** Measures and draws again in the theme and font set in hand,
   *  keeping the selection, the history and the view. */
  function retheme(): void {
    const next = themeOf();
    theme = next;
    shapes = withCorners(givenShapes, next?.node.radii);
    sceneOptions.shapes = shapes;
    if (next) sceneOptions.theme = next;
    else delete sceneOptions.theme;
    viewport.setOptions({
      readableZoom: readableZoom(options.readableFit, next?.node.fontSize),
    });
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
    getItemShift: itemShift,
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
    field: event => keys.field(event),
    destroy() {
      if (destroyed) return;
      extensions.set([]);
      // A drag still going is taken back; a run of nudges is kept.
      if (current) perform({ type: 'escape' });
      commitNudge();
      connected.cancel();
      destroyed = true;
      endPress();
      fingers.destroy();
      for (const k of TOUCH_STYLE) element.style.removeProperty(k);
      layoutAbort.abort();
      rearrange.cancel();
      abort.abort();
      if (frameId) win.cancelAnimationFrame(frameId);
      frameId = 0;
      if (warmId) win.clearTimeout(warmId);
      if (restTimer) win.clearTimeout(restTimer);
      warmId = 0;
      offView();
      offOps();
      said.destroy();
      offChange();
      offSelection();
      viewport.destroy();
      if (addedTabIndex) element.removeAttribute('tabindex');
      for (const side of addedSize) element.removeAttribute(side);
      element.style.cursor = '';
      listeners.clear();
      router = null;
      index = null;
      picture = null;
      reports.destroy();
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
    held: heldNow,
    onShown(listener) {
      shownListeners.add(listener);
      return () => {
        shownListeners.delete(listener);
      };
    },
    placing(next) {
      mayMove = next;
      return () => {
        if (mayMove === next) mayMove = null;
      };
    },
    regrow() {
      regrow = true;
      glideFrom = picture;
      redraw();
    },
    settle: (ids, write) =>
      rearrange.settle(ids, places => {
        settled = write(places);
        return settled;
      }),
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
      // A default that says what the last did is the last, so one written
      // in place on every render draws nothing again.
      if (sameDefaultLayout(merged.defaultLayout, given.defaultLayout))
        merged.defaultLayout = given.defaultLayout;
      const laidOutAnew =
        merged.layouts !== given.layouts ||
        merged.defaultLayout !== given.defaultLayout ||
        merged.kinds !== given.kinds;
      const redraw =
        merged.shapes !== given.shapes ||
        laidOutAnew ||
        merged.icons !== given.icons;
      const changed =
        redraw ||
        merged.rules !== given.rules ||
        merged.commands !== given.commands;
      const extensionsChanged = merged.extensions !== given.extensions;
      const kindsChanged = merged.kinds !== given.kinds;
      given = merged;
      givenShapes = usable.shapes;
      commands = usable.commands;
      if (kindsChanged) {
        if (ownKeys) ownKeys = ownKeymap();
        labels = withKinds(hostLabels, merged.kinds);
      }
      if (laidOutAnew || merged.shapes !== store.getState().shapes) {
        if (merged.defaultLayout)
          sceneOptions.defaultLayout = merged.defaultLayout;
        else delete sceneOptions.defaultLayout;
        if (merged.kinds) sceneOptions.kinds = merged.kinds;
        else delete sceneOptions.kinds;
        store.setLayouts({
          layouts: merged.layouts,
          defaultLayout: merged.defaultLayout,
          kinds: merged.kinds,
          shapes: merged.shapes,
        });
      }
      if (extensionsChanged)
        extensions.set([...(merged.extensions ?? []), ...ownExtensions]);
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
      if (next === hostLabels) return;
      hostLabels = next;
      labels = withKinds(next, given.kinds);
      // What was said last is said again in the new words.
      if (announcement)
        announcement = describeSelection(
          store.getState().doc,
          store.getState().selection,
          labels,
          store.getState().entered,
          store.getState().row
        );
      // A region's chip says its name in the new words.
      refreshOverlay();
      notify();
    },
    setSnapping(next) {
      snapping = hostSnapping(next);
    },
    getFeel: () => feel,
    setOverlays(next) {
      const now = resolveOverlays(next);
      if (destroyed || sameOverlays(now, shown)) return;
      shown = now;
      connectFrom = null;
      // A handle that is gone is no longer under the pointer.
      if (hoverTarget && !isOn(hoverTarget)) hoverTarget = null;
      refreshCursor();
      if (refreshOverlay()) notify();
    },
    setFeel(next) {
      const was = feel;
      feel = resolveFeel(next);
      if (destroyed || sameFeel(was, feel)) {
        feel = was;
        return;
      }
      viewport.setOptions(viewOf(feel));
      refreshCursor();
      if (refreshOverlay()) notify();
    },
    zoomLimits,
    fitSelection,
    reveal,
    place: placing,
    begin(action, item, event) {
      const st = store.getState();
      const handed = handedPress(action, item, st.doc, st.selection);
      if (!handed || !onPointerDown(event, handed)) return false;
      // No text selection, native drag or focus on the host's element:
      // the keys of the drag are the canvas's.
      event.preventDefault();
      element.focus({ preventScroll: true });
      return true;
    },
    live(command) {
      const entry = commands.get(command);
      const edit = entry && !press ? openEdit() : null;
      return edit && entry ? liveCommand(edit, entry) : null;
    },
    getContextMenu: reports.menu,
    openContextMenu: ask =>
      ask ? reports.elementMenu(ask) : reports.keyMenu(),
    closeContextMenu: reports.closeMenu,
    onContextMenu: reports.onContextMenu,
    onDoubleClick: reports.onDoubleClick,
    getNewNodeRequest: () => connected.get(),
    onNewNodeRequest: listener => connected.listen(listener),
    answerNewNodes: () => connected.answer(),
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
      if (named === 'system')
        return typeof matchMedia === 'function' &&
          matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
      return near?.classList.contains('dark') ? 'dark' : 'light';
    },
    isBusy: () => rearrange.busy(),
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
