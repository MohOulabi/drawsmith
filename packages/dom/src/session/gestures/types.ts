// What a pointer gesture is to the session, and what the session offers
// it. The session owns the picture, the store subscription, the viewport,
// the listeners and the dispatch; a gesture owns one way of using the
// pointer (moving, the selection rectangle, panning, resizing) and plugs
// in through this one interface. Every member is optional, so a gesture
// says only what it needs.

import type {
  DiagramDoc,
  EdgePath,
  Geometry,
  Id,
  Kind,
  Point,
  Rect,
  RowRef,
  ShapeRegistry,
  TextMeasurer,
} from '@drawsmith/core';
import type { DiagramIndex, Hit } from '@drawsmith/core/diagram-index';
import type {
  Ability,
  CanConnect,
  Command,
  CommandEntry,
  DiagramStore,
  NodeContent,
  RunOptions,
} from '@drawsmith/core/edit';
import type { Scene } from '@drawsmith/core/svg';
import type { Theme } from '@drawsmith/core/theme';
import type { Labels } from '../../labels';
import type { SnapOptions } from '../../snap';
import type { NewNodeRequest, PortClickRequest } from '../connected';
import type { ConnectionRefusal } from '../connection-refusal';
import type { Feel } from '../feel';
import type { FieldEvent, FieldReply } from '../field';
import type { GestureOverlay, Ghost, HandleTarget } from '../overlay';
import type { OverlayName } from '../overlays';
import type { MeasureNode, Picture } from '../picture';
import type { SelectionChange } from '../selection';
import type { PointerKind } from '../touch';

/** What is under a point, in the order the session asks: something a
 *  gesture draws over the diagram (a resize handle, a port), then the
 *  diagram (an element, by the part of it drawn there), else nothing. */
export type Target =
  /** A node or an edge, or a frame by its border or its title. */
  | { kind: 'element'; hit: Hit }
  /** A handle the session draws. */
  | HandleTarget
  /** Nothing drawn: empty canvas, or with `frame` the body of that
   *  drawn frame, where no member is, which a click selects and a drag
   *  draws the selection rectangle from, or moves the frame by once it
   *  is selected. */
  | { kind: 'empty'; frame?: Id };

/** A pointer as a gesture reads it. */
export interface PointerInput {
  /** Where it is, in canvas units. */
  at: Point;
  /** Where it is on screen, in client pixels. */
  client: Point;
  shift: boolean;
  /** Alt, Option on a Mac. */
  alt: boolean;
  /** Cmd on a Mac, Ctrl elsewhere. */
  mod: boolean;
}

/** A press going down. */
export interface PressInput extends PointerInput {
  /** What it went down on. */
  target: Target;
  /** The tool in force, `select` unless the host chose another. */
  tool: string;
}

/** A change made a frame at a time inside one store gesture: the picture
 *  follows each frame at once, edges are rerouted a frame's worth at a
 *  time, and it ends as one undo step or as if it never happened. */
export interface LiveEdit {
  /** True until it is committed or cancelled. */
  readonly open: boolean;
  /** Runs a command as one frame, under the store's `options` when a
   *  command is run by its name. */
  run<A>(command: Command<A>, args: A, options?: RunOptions): void;
  /** Routes edges exactly, draws the whole scene once and makes every
   *  frame one undo step. */
  commit(): void;
  /** Takes every frame back and puts back the picture from before. */
  cancel(): void;
}

/** The view a gesture works in. */
export interface GestureView {
  /** Screen pixels per canvas unit. */
  zoom(): number;
  /** The part of the canvas on screen, in canvas units. */
  visible(): Rect;
  /** A client point (as on a pointer event) in canvas units. */
  toCanvas(clientX: number, clientY: number): Point;
}

/** What is drawn where, as a gesture asks it. */
export interface GestureHits {
  /** What is under a canvas point. */
  targetAt(at: Point): Target;
  /** What a click could select under a canvas point, topmost first: each
   *  element drawn there as a click on it selects it, then the drawn
   *  frames whose body holds the point, innermost first. */
  stackAt(at: Point): Id[];
  /** The picture's parts by place, for questions about a rectangle. */
  index(): DiagramIndex | null;
}

/** Lines as a gesture draws them before the document has them. */
export interface GestureRoutes {
  /** Draws edges along these paths now, without routing them, until the
   *  picture is drawn again; cancelling the live edit puts back the old
   *  ones. Their labels are placed as they will be once the edges are
   *  drawn through those points after the drop (`EditRouter.labelled`),
   *  so nothing moves on release; labels the paths carry are not used
   *  where there is a router, unless `labelsAsGiven` says to draw them
   *  where they are (a label being dragged). */
  drawPaths(paths: readonly EdgePath[], labelsAsGiven?: boolean): void;
  /** The box of edge `id`'s middle label were the document `doc`, as the
   *  picture drawn after such a change gives it, every other label kept:
   *  where a label given back to the placer goes. Null when the edge draws
   *  no middle label. */
  labelAfter(doc: DiagramDoc, id: Id): Rect | null;
  /** The route edge `id` would be drawn with were the document `doc`, as
   *  the picture drawn after such a change gives it: every other route
   *  kept, and that edge routed round them by the editing router. Null
   *  where nothing is routed while editing (above the route limit), or
   *  when `doc` does not draw the edge. For a preview that shows what a
   *  drop will give. */
  routeAfter(doc: DiagramDoc, id: Id): Point[] | null;
  /** Every route that would differ from the picture were the document
   *  `doc`, worked out as `routeAfter` does: for a preview of every line
   *  a drop moves. Empty where nothing is routed while editing. */
  routesAfter(doc: DiagramDoc): { id: Id; points: Point[] }[];
}

/** Connecting, and what is asked or told about it. */
export interface GestureConnecting {
  /** The store's `canConnect`, if it has one. */
  canConnect(): CanConnect | undefined;
  /** An end dropped on another line's end lands on its point (the
   *  session's `mergeOnDrop`). */
  readonly mergeOnDrop: boolean;
  /** Says that a connection was refused at a drop: the session keeps it
   *  for the host and says the reason in its announcement. */
  refuse(refusal: ConnectionRefusal): void;
  /** Tells whoever listens of a click on a connection point (see
   *  `PortClickRequest`), once the press has ended; false, and nothing is
   *  told, when nobody listens. */
  portClicked(ask: Omit<PortClickRequest, 'side' | 'input'>): boolean;
  /** Where a connected copy from point `port` of `from` would go; null
   *  when it would make none, or when no listener asked for the ghost. */
  portGhost(from: Id, port: string): Ghost | null;
  /** Asks a host what node to make where a new line was dropped on empty
   *  canvas: the request raised, or null, with nothing asked, when nobody
   *  listens. `closed` is called once it is answered or let go. */
  requestNode(
    ask: Omit<NewNodeRequest, 'complete' | 'cancel' | 'input'>,
    closed: () => void
  ): NewNodeRequest | null;
}

/** Text edited where it is drawn, as other gestures reach it. */
export interface GestureText {
  /** Whether the text of an element may be edited where it is drawn, as
   *  far as the canvas's own content layer knows: false where it replaced
   *  the label. */
  editable(id: Id): boolean;
  /** Opens the text field of `id`, as Enter does with it selected. */
  openField(id: Id): boolean;
  /** Adds a node with its top-left at `at` and opens its text field once
   *  it is drawn, the add and what is typed one undo step (see the text
   *  gesture); into a group with `stack`, at turn `index` there and with
   *  no place. The new node's id, or null when nothing was added. */
  addWithField(node: NodeContent, at: Point, index?: number): Id | null;
  /** Opens the text field of `id`, just added and selected, once a
   *  picture draws it, as Tab's new topic is named. */
  nameAdded(id: Id): void;
}

/** What the session offers a gesture: the store, the picture and the
 *  session's own controls, with the view, hit tests, drawn lines,
 *  connecting and text each in a part of their own. */
export interface GestureContext {
  readonly store: DiagramStore;
  /** The element the session listens on. */
  readonly element: SVGSVGElement;
  /** The picture on screen, or null before the first is ready. */
  picture(): Picture | null;
  readonly view: GestureView;
  readonly hits: GestureHits;
  readonly routes: GestureRoutes;
  readonly connecting: GestureConnecting;
  readonly text: GestureText;
  /** Whether the overlay `name` is on (the session's `overlays`). One
   *  that is off is not worked out and takes no press. */
  shows(name: OverlayName): boolean;
  /** Measures one node as its document would, at the size it gives. */
  measureNode: MeasureNode;
  /** The measurer labels are measured with; null until it is loaded. */
  measurer(): TextMeasurer | null;
  /** Whether the store's policy lets a person do what `ability` names.
   *  Asked when a press starts or a handle is drawn, never per frame per
   *  element. */
  allows(ability: Ability): boolean;
  /** The shapes nodes are drawn with. */
  readonly shapes: ShapeRegistry;
  /** The theme text is measured with. Absent: the default one. */
  readonly theme?: Theme | undefined;
  /** Opens a live edit; null when the picture's positions are layout's
   *  (a sequence diagram, a mind map) or there is no picture. Only one is
   *  open at a time. */
  edit(): LiveEdit | null;
  /** Opens what the frames of a kind's live move in the unit `region` are
   *  run in: a live edit where the session lays that unit out at once
   *  itself, so the picture follows each frame, and otherwise a store
   *  gesture, each frame drawn again from the document. */
  frames(region: Id | null): LiveEdit;
  /** Changes the selection as a press does. */
  select(change: SelectionChange): void;
  /** Asks for a frame: the running gesture's `frame` is called in it. */
  schedule(): void;
  /** Says that what the gesture draws or its cursor has changed. */
  changed(): void;
  /** The tool in force. */
  tool(): string;
  /** What the last press was made with: handles stand further out for a
   *  finger. */
  pointerType(): PointerKind;
  /** Chooses the tool, as the host's `setTool` does. */
  setTool(tool: string): void;
  /** Draws what a live edit changed now, rather than in the next frame. */
  drawNow(): void;
  /** Draws the picture again from the document, as after a change the
   *  session did not make: for a live edit that added elements, which a
   *  frame's update does not draw. The new picture comes a little later
   *  (`picture()` then holds the store's document). */
  drawFromDocument(): void;
  /** The command run under `name`: a built-in one, a host's, or one a
   *  kind brings (`custom:timeline/moveEvent`). */
  command(name: string): CommandEntry | undefined;
  /** Kinds of the library's own, each found by the built-in name of the
   *  diagram its things are edited as. */
  ownKinds(): readonly Kind[];
  /** Does what the session does after the command `name` changed the
   *  document when a key ran it: the text field of a topic just added
   *  opens. */
  followed(name: string): void;
  /** One unit of `kind` laid out at once where it stands: `doc` is the
   *  unit's own document, changed or not, and `region` the group that is
   *  the unit (null for the whole document). Undefined when the kind's
   *  layout cannot be run at once. */
  layoutUnit(
    kind: Kind,
    region: Id | null,
    doc: DiagramDoc
  ): Geometry | undefined;
  /** Says something in the session's polite announcement. */
  announce(text: string): void;
  /** Whether the keymap does something with a key, so a gesture leaves
   *  it alone. */
  bound(event: KeyboardEvent): boolean;
  /** The row of table or class node `id` drawn at canvas point `at`, or
   *  null: none where its rows may not be selected. */
  rowAt(id: Id, at: Point): RowRef | null;
  /** What the editor says, in the host's words. */
  labels(): Labels;
  /** What the host chose about snapping, as the options to give each
   *  call of the snap module (see `hostSnapping`); a gesture adds the
   *  zoom, and may turn a kind off for itself. */
  snapping(): SnapOptions;
  /** How the editor feels in the hand: every distance, size and timing
   *  a gesture works by, read when it is needed, so a change reaches the
   *  next press. */
  feel(): Feel;
  /** Asks for a context menu at a pointer, as a right click does: what is
   *  under it is selected first unless it is selected already, empty
   *  canvas clears the selection. False, and nothing changes, when nobody
   *  listens for one. */
  openContextMenu(input: PointerInput, source: 'pointer' | 'touch'): boolean;
}

/**
 * One way of using the pointer. The session asks every gesture, in order,
 * whether it wants a press; the first that does runs it until the press
 * ends: `move` for each pointer move once the pointer has gone past the
 * drag threshold, `frame` once an animation frame while it asks for them,
 * then `end` on release, or `cancel` on Escape, a lost pointer or teardown.
 */
export interface SessionGesture {
  /** Leaves a press to the viewport, which pans with it. */
  pans?(event: PointerEvent): boolean;
  /** What this gesture draws that can be pressed (a handle, a port) under
   *  a canvas point, before the diagram is asked. */
  hit?(at: Point): Target | null;
  /** Takes the press, or returns false to leave it to the next gesture. */
  press?(input: PressInput): boolean;
  move?(input: PointerInput): void;
  frame?(): void;
  /** The press let go; `moved` is false for a click. */
  end?(input: PointerInput, moved: boolean): void;
  cancel?(): void;
  /** A double click; true when this gesture used it. */
  doubleClick?(input: PressInput): boolean;
  /** A key going down or up. Asked before the keymap, and while the
   *  gesture runs it is asked first; true when it took the key. */
  key?(event: KeyboardEvent, down: boolean): boolean;
  /** The element lost focus: let go of held keys. */
  blur?(): void;
  /** What it draws over the diagram now. */
  overlay?(): GestureOverlay | null;
  /** The cursor over `target` while nothing is pressed, or while this
   *  gesture runs; null to leave it to the next gesture. */
  cursor?(target: Target | null): string | null;
  /** The pointer moved over the canvas with nothing pressed: where it is
   *  and what is under it, or nulls when it left. */
  hover?(at: Point | null, target: Target | null): void;
  /** The scene to draw, given the picture's: the same object when this
   *  gesture changes nothing in it, and the same answer for the same
   *  scene. Used to leave out text a field is showing instead. */
  scene?(scene: Scene): Scene;
  /** Something happened in the text field this gesture shows; null when
   *  it shows none. */
  field?(event: FieldEvent): FieldReply | null;
  /** A new picture is shown, drawn again from the document. */
  shown?(): void;
}

/** Makes one gesture for one session. */
export type GestureFactory = (ctx: GestureContext) => SessionGesture;
