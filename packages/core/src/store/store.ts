/* The store: one document, its selection and its history, with no framework
   and no side effects. Every change to the document is a batch of ops
   through `applyOps`; the store keeps what it returns and tells its
   listeners. */

import type { CoerceNote } from '../coerce/notes';
import {
  ancestors,
  contextFor,
  lookup,
  SEQUENTIAL_IDS,
  unitOf,
} from '../commands/model';
import {
  type Ability,
  askCanChange,
  BEND_COMMANDS,
  type ChangeSource,
  type EditPolicy,
  layeredPolicy,
  OPEN_POLICY,
  ownPolicy,
  type PolicyLayer,
  policyLayer,
  samePolicy,
} from '../commands/policy';
import type { Command, IdFactory } from '../commands/types';
import type { Kind } from '../kinds/kind';
import { END_FIELDS, ENDS } from '../model/ends';
import { sameDefaultLayout } from '../model/layout-of';
import { type RowRef, readRows } from '../model/rows';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { CreatedId, OpIssue } from '../ops/result';
import type { Op } from '../ops/types';
import { isKindCommand } from '../parts/commands';
import type {
  DefaultLayout,
  HostLayouts,
  HostShapes,
  LayoutEngine,
} from '../parts/layouts';
import type { ShapeDefinition } from '../shapes/types';
import { builtinName, type PolicyRefusal, runUnderPolicy } from './gate';
import type { Open, Packed, WritingRecord } from './history';
import {
  absorb,
  namedIds,
  pack,
  recordWriting,
  undoWriting,
  unpack,
  writingRecord,
} from './history';

/** Where a batch of ops came from. `cancel` is a gesture or transaction
 *  being taken back. `layout` is an editor writing the places it drew
 *  what the document left without one (every node of a document opened
 *  with none, or a node an edit added without one): the document means
 *  the same as before, so a host that saves on a change skips it, and the
 *  next change carries the places. `stream` is text that arrives while a
 *  person edits, written in as one step beneath theirs. */
export type OpSource =
  | 'user'
  | 'host'
  | 'layout'
  | 'undo'
  | 'redo'
  | 'cancel'
  | 'stream';

/** What the store holds. A new object whenever anything in it changes, so a
 *  view can compare by identity; elements no change touched stay the same
 *  objects from one document to the next. */
export interface StoreState {
  /** The document. Never changed in place. */
  readonly doc: DiagramDoc;
  /** Changes with every change to the document (each batch, undo, redo,
   *  load) and never repeats, so async work can tell whether the document
   *  moved on while it ran. */
  readonly version: number;
  /** The selected ids: nodes, edges and groups, in the order selected. */
  readonly selection: readonly Id[];
  /** The group the user has entered, whose members are selected one by one;
   *  null when none is. */
  readonly entered: Id | null;
  /** The selected row of the one selected node, or one cell of it; null
   *  when none is. Kept while the selection is exactly that node and the
   *  node has that row, and put back by undo and redo. A place, never
   *  written into the document. */
  readonly row: RowRef | null;
  /** True when there is a step to undo; false while the policy is
   *  read-only. A writing that is still open is not one, and nothing
   *  beneath it can be undone until it ends: true only when a step lies
   *  above it. */
  readonly canUndo: boolean;
  /** True when there is a step to redo; false while the policy is
   *  read-only. */
  readonly canRedo: boolean;
  /** True while a gesture is open. */
  readonly gesture: boolean;
  /** True while text that arrives is being written in: some writing's
   *  step is open for growth. */
  readonly streaming: boolean;
  /** The steps that can be undone and redone, by name. The same object
   *  until one of its lists changes, and each step the same object for its
   *  whole life, so a view selecting it re-renders only when it changes. */
  readonly history: HistoryList;
  /** What a person may do, as last given (see `EditPolicy`), with what
   *  editor extensions answer beside it (see `PolicyLayer`); the host's
   *  own when none does. The same object until it is set to something
   *  that says otherwise or a layer is added or taken off. */
  readonly policy: EditPolicy;
  /** The host's own layouts, as last given (`setLayouts`): commands read
   *  what each keeps when edited from them. Absent: none. */
  readonly layouts?: readonly LayoutEngine[] | undefined;
  /** The layout of a document that names none, as last given; see
   *  `DefaultLayout`. Absent: the engine's choice by kind. */
  readonly defaultLayout?: DefaultLayout | undefined;
  /** The host's own kinds, as last given (`setLayouts`): commands read
   *  how each is edited, its own commands and what its things need from
   *  them. Absent: none. */
  readonly kinds?: readonly Kind[] | undefined;
  /** The host's own shapes, as last given (`setLayouts`): commands read
   *  a shape's definition from them, with those the kinds bring.
   *  Absent: none. */
  readonly shapes?: readonly ShapeDefinition[] | undefined;
}

/**
 * The name of an undo step, as data that a dictionary turns into words.
 * A step a command made has the command's name and what it acted on; a
 * caller may give its own name instead; a step made by ops with no name is
 * `{}`, unnamed. Plain JSON.
 */
export interface StepName {
  /** The command that made it: a built-in command's name (`moveBy`), or
   *  the name a host command was run under. */
  readonly command?: string;
  /** Words the caller gave for the step, to be shown as they are. */
  readonly label?: string;
  /** What it acted on, as the command was given it: its `ids`, its `id`
   *  (with `under`, for `moveUnder`, and the ids of `others`, for
   *  `moveMessage` and `moveLifeline`; for a `moveLifeline` that names a
   *  `frame`, that frame alone),
   *  the `from` and `to` of a new edge, the nodes and groups it created,
   *  else the selection it ran on. Read only. */
  readonly ids?: readonly Id[];
  /** What each of `ids` was called when the step was made (its name, else
   *  its label, else empty), when there are one or two of them. */
  readonly names?: readonly string[];
  /** The one plain argument that says what was set: the first given of
   *  `label`, `text`, `direction`, `layout`, `grid`, `size`, `color`,
   *  `edge` (an alignment), `axis`, `dir`, `hidden`, `locked`, `backdrop`,
   *  `collapsed` and `stem` (a lifeline's tail resized, null when given
   *  back). For `setHidden`, `setLocked`, `setBackdrop` and
   *  `setCollapsed` called without their flag, what the first element was
   *  left with. For `bringForward`, `sendBackward`, `bringToFront` and
   *  `sendToBack` that took nodes across the lines, `true` when they went
   *  behind them and `false` when they came in front. For `reconnect`
   *  that left the end on the same side of the same element and only
   *  moved it along that side, `'along'`. For `setLabelAt`, the place
   *  set, or `null` when the label was given back. For `setGroup` that
   *  left every element in the group it was in and gave it another turn
   *  there (a card moved within its column), `'reordered'`. For
   *  `moveLifeline` and `moveMessage` that left it (and each of its
   *  `others`) at its turn, moved by room or drop alone, `'kept'`. For a
   *  `moveLifeline` that took its lifeline into a frame, `'joined'`, and
   *  out of one, `'left'`, with the frame's name second in `names`. */
  readonly value?: string | number | boolean | null;
  /** For a step that moves, resizes or lays out nodes (`moveBy`,
   *  `resize`, `resizeBy`, `matchSize`, `rotate`, `align`, `distribute`, `tidy`,
   *  `tidySelection`, `autoLayout`, `autoLayoutSelection`), how many bends
   *  it took off lines that stayed joined to the same ends, when any. Read
   *  only. */
  readonly bends?: number;
  /** How many lines those `bends` were taken off. Read only. */
  readonly lines?: number;
  /** For `autoLayout` and `autoLayoutSelection`, how many places it gave
   *  back to the drawer: ends' places along their sides (`fromAt`, `toAt`)
   *  and middle labels' places (`labelAt`), when any. Read only. */
  readonly places?: number;
}

/** One step in a store's history. The same object while nothing about it
 *  changes; a writing's step is a new object, with the same `id`, when it
 *  ends and takes its name. */
export interface HistoryStep {
  /** Unique within the store, and the same while the step lives, through
   *  undo and redo; `goTo` takes it. */
  readonly id: number;
  /** What made it. A writing's step is named `{ command: 'stream' }`,
   *  with the number of elements it added as `value` once it has ended. */
  readonly name: StepName;
  /** When it was made, by the store's `clock`; absent without one. */
  readonly at?: number;
  /** `open` for the step of a writing that text is still arriving into:
   *  the person's steps go above it, and it cannot be undone until it
   *  ends. Absent for every other step. */
  readonly writing?: 'open';
}

/** The steps in a store's history, both ways from the document now. */
export interface HistoryList {
  /** Steps that can be undone, newest first. */
  readonly undo: readonly HistoryStep[];
  /** Steps that can be redone, the next one first. */
  readonly redo: readonly HistoryStep[];
  /** Older steps forgotten under the history limit since the last load,
   *  so a list can say that it does not reach the start. A writing that is
   *  still open is never forgotten and not counted against the limit, so
   *  a step dropped while one was open may have lain above it. */
  readonly dropped: number;
}

/** One applied batch. Applying every event's `ops` in order to a copy of
 *  the document keeps the copy equal to the store's, byte for byte. */
export interface OpsEvent {
  /** The ops, as applied. */
  readonly ops: readonly Op[];
  /** Ops that undo them. */
  readonly inverse: readonly Op[];
  /** Where they came from. */
  readonly source: OpSource;
  /** The version they produced. */
  readonly version: number;
  /** The document they produced. */
  readonly doc: DiagramDoc;
  /** True for a frame of an open gesture: more may follow, or a `cancel`.
   *  A listener that only wants finished changes waits for an event that is
   *  not transient, or for `gesture` to turn false in the state. A batch
   *  of text that arrives is never one, during a drag too. */
  readonly transient: boolean;
}

/** The document changed. */
export interface ChangeEvent {
  /** The new document. */
  readonly doc: DiagramDoc;
  /** The document before. */
  readonly previous: DiagramDoc;
  /** The new version. */
  readonly version: number;
  /** What changed it: a batch from one of the sources, or a load. A host
   *  that saves on a change skips `layout`, an editor's own placing. */
  readonly source: OpSource | 'load';
}

/** The selection changed. */
export interface SelectionEvent {
  /** The new selection. */
  readonly selection: readonly Id[];
  /** The selection before. */
  readonly previous: readonly Id[];
  /** The entered group. */
  readonly entered: Id | null;
  /** The selected row. */
  readonly row: RowRef | null;
}

/** How a batch is applied. */
export interface ApplyOptions {
  /** Who made the change. Absent: `host` for `apply`, `user` for `run` and
   *  for a gesture's frames. `layout` is for an editor writing the places
   *  it drew what the document left unplaced. */
  source?: 'user' | 'host' | 'layout';
  /** Apply only if the document is still at this version; otherwise the
   *  batch is dropped with reason `stale`. For work computed against an
   *  earlier document, such as layout in a worker. */
  ifVersion?: number;
  /** The selection afterwards. Absent: unchanged. Either way, ids the batch
   *  removed leave it. */
  select?: readonly Id[];
  /**
   * This batch finishes the action that produced the current version: it
   * joins the newest undo step that is not a writing's instead of making
   * its own (a re-layout after a direction change undoes with it), when
   * that step is on top and nothing but a writing changed the document
   * since. After a load, it becomes part of the load. Otherwise it is a
   * step of its own. Use with `ifVersion`, so it can only join the action
   * it was computed for. An editor's `layout` write while a writing can
   * still grow goes into the writing's step where a batch of the writing
   * caused it.
   */
  merge?: boolean;
  /** The name the undo step gets, in place of the one the store would give
   *  it: a command's, or none for ops. Inside an open gesture or
   *  transaction it names the whole step when nothing has named it yet. A
   *  batch that joins a step with `merge` keeps that step's name. */
  step?: StepName;
}

/** How a command is run. */
export interface RunOptions extends ApplyOptions {
  /** Step round the editor's policy. `store.run` obeys the editor's
   *  policy (`locked`, `abilities`, `readOnly`, and whatever it later
   *  includes); a program's own edits use `applyOps`, or `store.run` with
   *  `ignorePolicy`. */
  ignorePolicy?: boolean;
  /** The name the command was run under, for its step's name. Absent: its
   *  built-in name, when it is a built-in command. */
  command?: string;
  /** The switches this run needs on, for a command the policy does not
   *  know: with one of them off it gives no ops, as a built-in command
   *  its switch governs gives none. `runCommand` and the editor pass a
   *  host command's own `needs` (see `CommandEntry`). Absent: none. */
  needs?: readonly Ability[] | undefined;
}

/** How a gesture or a transaction is opened. */
export interface StepOptions {
  /** The name of the step it makes. Absent: the name of the first command
   *  run in it, with the arguments of the last run of that command, so a
   *  drag reads as its move and typing as the text it ends with. */
  step?: StepName;
}

/** What applying a batch did. */
export type ApplyResult =
  | {
      readonly ok: true;
      /** False when there was nothing to apply. */
      readonly changed: boolean;
      /** The version afterwards. */
      readonly version: number;
      /** The elements the batch created, with their ids. */
      readonly created: readonly CreatedId[];
      /** What was repaired in the ops' content. */
      readonly notes: readonly CoerceNote[];
      /** Why the editor's policy kept a command run through the store,
       *  or a batch a person made, from landing, when it did: nothing
       *  changed. Absent otherwise. */
      readonly refusal?: PolicyRefusal | undefined;
    }
  | {
      readonly ok: false;
      /** `applyOps` refused the batch; nothing changed. */
      readonly reason: 'refused';
      readonly issue: OpIssue;
      readonly notes: readonly CoerceNote[];
    }
  | {
      readonly ok: false;
      /** The document is no longer at `ifVersion`; nothing changed. */
      readonly reason: 'stale';
      /** The current version. */
      readonly version: number;
    }
  | {
      readonly ok: false;
      /** The gesture has ended; nothing changed. */
      readonly reason: 'closed';
    };

/**
 * A gesture: one user action made of many frames, such as a drag or typing
 * in a label. Each frame is a batch applied at once, against the document as
 * the last frame left it, so the view follows; the whole gesture is one undo
 * step when it is committed, and nothing when it is cancelled. Batches the
 * host applies to the store while a gesture is open join it, so they undo,
 * and cancel, with it. Starting another gesture, undo, redo or a load
 * commits an open gesture first, so one that is never ended does no harm.
 * A batch of text that arrives never joins it: it goes into its writing's
 * step, and never changes an element the gesture has recorded (see
 * `DiagramStore.gestureIds`), so committing or cancelling the gesture
 * leaves what was written meanwhile as it is.
 */
export interface Gesture {
  /** True until the gesture is committed or cancelled. */
  readonly open: boolean;
  /** Applies one frame: ops against the current document. */
  apply(ops: readonly Op[], options?: ApplyOptions): ApplyResult;
  /** Runs a command as one frame. */
  run<A>(command: Command<A>, args: A, options?: RunOptions): ApplyResult;
  /** Ends the gesture as one undo step (none if it changed nothing), or
   *  takes back every frame, as `cancel` does, when the policy's
   *  `canChange` refuses what the gesture did as a whole. False when it
   *  had already ended. */
  commit(): boolean;
  /** Ends the gesture and takes back every frame. False when it had already
   *  ended. */
  cancel(): boolean;
}

/** Options of `createDiagramStore`, with what a person may do (see
 *  `EditPolicy`), which `setPolicy` changes later, and what the host says
 *  about layout (`layouts`, `defaultLayout`, `kinds`), which `setLayouts`
 *  changes later. An editor given either writes it here, so a host that makes an
 *  editor gives them to the editor alone. */
export interface StoreOptions extends EditPolicy, HostLayouts, HostShapes {
  /** The first document; it must be valid, as `coerceDoc` returns. Absent:
   *  an empty document. */
  doc?: DiagramDoc;
  /** Most undo steps kept; older ones are forgotten. Absent: 100. */
  historyLimit?: number;
  /** Where commands get ids for new elements. Absent: `n1`, `e1`, `g1` and
   *  on, the first free. */
  idFactory?: IdFactory;
  /** Gives the time each undo step is made, as `HistoryStep.at` (any
   *  number the host can read back, such as `Date.now`). Absent: steps
   *  carry no time, and the store never reads a clock. */
  clock?: () => number;
}

/** The document an editor changes, with its selection, its history and what a person may do, made by `createDiagramStore`. */
export interface DiagramStore {
  /** The current state. */
  getState(): StoreState;
  /** Calls `listener` after every change, once per change. Returns a
   *  function that stops it. Fits `useSyncExternalStore`. */
  subscribe(listener: () => void): () => void;
  /** Calls `listener` with every batch applied, whatever its source. */
  onOps(listener: (event: OpsEvent) => void): () => void;
  /** Calls `listener` whenever the document changes, by ops or a load. */
  onChange(listener: (event: ChangeEvent) => void): () => void;
  /** Calls `listener` whenever the selection or the entered group
   *  changes. */
  onSelectionChange(listener: (event: SelectionEvent) => void): () => void;
  /** Applies ops as one batch, and one undo step. A refused batch changes
   *  nothing and says why. */
  apply(ops: readonly Op[], options?: ApplyOptions): ApplyResult;
  /** Runs a command on the current state and applies its batch. It obeys
   *  the policy: a command the policy refuses gives no ops (see
   *  `RunOptions.ignorePolicy`). */
  run<A>(command: Command<A>, args: A, options?: RunOptions): ApplyResult;
  /** Replaces what a person may do, in place: every view of the store
   *  hears of it as of any change. A policy that says the same as the one
   *  held changes nothing. It is the host's: what editor extensions add
   *  (`addPolicy`) stays, and a question read back from `getState().policy`
   *  and given again is taken as the host's own. */
  setPolicy(policy: EditPolicy): void;
  /**
   * Adds what an editor extension answers beside the host's policy (see
   * `PolicyLayer`), asked before the host's; returns what takes it off
   * again. Extensions add one through `ExtensionContext.addPolicy`, which
   * takes it off with the extension.
   * @internal
   */
  addPolicy(layer: PolicyLayer): () => void;
  /** Replaces what the host says about layout, in place: its own
   *  layouts, the layout of a document that names none, and its own
   *  kinds. Commands then answer for the layout the document is drawn
   *  with (`editingOf`, `setLayout`, the tree commands) and for the kind
   *  it names. The same lists and a default that says the same change
   *  nothing. */
  setLayouts(host: HostLayouts & HostShapes): void;
  /** Replaces the document with a valid one. A history boundary: both
   *  stacks are emptied, the selection is cleared. False when `ifVersion`
   *  is given and stale. Never asked of `canChange`. */
  load(doc: DiagramDoc, options?: { ifVersion?: number }): boolean;
  /** Undoes the last step and restores the selection before it. Does
   *  nothing, giving false, while the policy is read-only or when its
   *  `canChange` refuses the step taken back. */
  undo(): boolean;
  /** Redoes the last undone step and restores the selection after it.
   *  Does nothing, giving false, while the policy is read-only or when its
   *  `canChange` refuses the step made again. */
  redo(): boolean;
  /**
   * Undoes or redoes as many steps as it takes to stand just after the
   * step `id` (in `history.undo` or `history.redo`), or, given null, before
   * every step kept. The document changes once: listeners hear one batch,
   * from `undo` or `redo`, whose ops are every step's in order, and the
   * selection is the one the last step left. False, changing nothing, when
   * no step has that id or the policy is read-only; true when it is the
   * step now. Going to an open writing's own step undoes the steps above
   * it and the writing goes on; going beneath it ends the writing first.
   */
  goTo(id: number | null): boolean;
  /**
   * Runs `fn` so that every batch it applies is one undo step, and its
   * events are delivered when it returns. Transactions nest. If `fn`
   * throws, everything it applied is taken back and the error goes on;
   * when the policy's `canChange` refuses what the outermost one did as a
   * whole, everything it applied is taken back and nothing is heard.
   */
  transact<T>(fn: () => T, options?: StepOptions): T;
  /** Opens a gesture. One that is still open is committed first. */
  gesture(options?: StepOptions): Gesture;
  /** Selects exactly `ids` (unknown ids are left out) and leaves any
   *  entered group, unless `entered` says which group is entered. `row`
   *  selects a row of the one node selected, kept only when `ids` is
   *  exactly its node and the node has that row; any other select leaves
   *  no row selected. */
  select(
    ids: readonly Id[],
    options?: { entered?: Id | null; row?: RowRef | null }
  ): void;
  /** Selects what a click on `id` selects (see `unitOf`): the outermost
   *  group round it short of a drawn frame, or within the entered group the
   *  child holding it. With `toggle`, adds that to the selection or takes
   *  it out. */
  selectUnit(id: Id, options?: { toggle?: boolean }): void;
  /** Enters one level deeper towards `id` (a double click): the group a
   *  click on `id` selects becomes the entered group, and the child of it
   *  that holds `id` is selected. Frames are never entered: their members
   *  are selected by a click. */
  enter(id: Id): void;
  /** Selects every top-level node and group and every edge. */
  selectAll(): void;
  /** Empties the selection and leaves the entered group. */
  clearSelection(): void;
  /**
   * Opens the step of a writing: text that arrives while a person edits,
   * written in batch by batch as one step beneath every step the person
   * makes while it is open. Any number may be open at once.
   * @internal
   */
  stream(): OpenStep;
  /**
   * The ids of the elements the open gesture has recorded so far: those
   * its frames changed, and everything they took along (the members of a
   * dragged frame, the lines between moved things). Empty when no gesture
   * is open.
   * @internal
   */
  gestureIds(): ReadonlySet<Id>;
}

/**
 * The step of one writing, as `DiagramStore.stream` opens it. Its batches
 * keep the step the person made last on top and do not clear the redo
 * list; its undo, once it has ended, takes away what it wrote as the
 * document has it then.
 * @internal
 */
export interface OpenStep {
  /** The step's id in the history. */
  readonly id: number;
  /** True until `end` or `stop`, or the step is gone. */
  readonly open: boolean;
  /** True while batches can still go into the step: from its opening
   *  until it is undone, falls off the history or the document is
   *  loaded. After `end` a batch still lands in it, so what waited for a
   *  person lands as part of the writing. */
  readonly live: boolean;
  /** Applies one batch into the step. `closed` once it is not `live`. */
  apply(ops: readonly Op[]): ApplyResult;
  /** Closes the step for growth: it takes its name and can be undone
   *  once nothing of the person's lies above it. A step that wrote
   *  nothing is taken off the history. */
  end(): void;
  /** Closes the step as `end` does, for a writing stopped before its
   *  end. */
  stop(): void;
  /** The ids that the steps above this one name, on the undo list and
   *  the redo list: their elements and, unless `refs` is false, what those
   *  refer to (the ends of a line they put back). */
  named(refs?: boolean): ReadonlySet<Id>;
}

interface Step {
  ops: Packed;
  before: readonly Id[];
  after: readonly Id[];
  /** The selected row before and after the step. */
  rowBefore: RowRef | null;
  rowAfter: RowRef | null;
  /** The version the step's action left the document at. */
  version: number;
  /** What the history list shows of it. */
  entry: HistoryStep;
  /** A writing's step while it is kept as a record. */
  w?: Writing;
  /** True for a writing's step: undoing and redoing it leaves the
   *  selection and the row as they are. */
  still?: boolean;
}

/** A writing's step while it is kept as a record. */
interface Writing {
  record: WritingRecord;
  /** Open for growth. */
  open: boolean;
}

/** What names the step an action is making. */
interface Naming {
  /** A name given outright. */
  step?: StepName | undefined;
  /** The first command run, with its last run's arguments, the selection
   *  it ran on and what it created. */
  command?: string | undefined;
  args?: unknown;
  sel: readonly Id[];
  created: readonly CreatedId[];
  /** The document before the action, for the names of what it removed. */
  before: DiagramDoc;
}

type Rec = Record<string, unknown>;

/** Arguments that can say what a step set, in order of preference. */
const VALUE_KEYS: readonly string[] =
  'label text direction layout grid size color edge axis dir hidden locked backdrop collapsed frame stem'.split(
    ' '
  );

/** Commands that turn a flag over when not told which way. */
const TOGGLED: Readonly<Record<string, string>> = {
  setHidden: 'hidden',
  setLocked: 'locked',
  setBackdrop: 'backdrop',
  setCollapsed: 'collapsed',
};

/** The arrange commands, which may take nodes across the lines. */
const ARRANGE: ReadonlySet<string> = new Set([
  'bringForward',
  'sendBackward',
  'bringToFront',
  'sendToBack',
]);

/** How many bends, and places along sides and of labels, the change from
 *  `was` to `doc` took off lines that stayed joined to the same ends. */
function givenBack(
  was: DiagramDoc,
  doc: DiagramDoc
): { bends: number; lines: number; places: number } {
  let bends = 0;
  let lines = 0;
  let places = 0;
  if (was.edges === doc.edges) return { bends, lines, places };
  const before = new Map(was.edges.map(e => [e.id, e]));
  for (const e of doc.edges) {
    const o = before.get(e.id);
    if (!o || o === e || o.from !== e.from || o.to !== e.to) continue;
    const lost = (o.waypoints?.length ?? 0) - (e.waypoints?.length ?? 0);
    if (lost > 0) {
      bends += lost;
      lines++;
    }
    for (const which of ENDS) {
      const at = END_FIELDS[which].at;
      if (o[at] !== undefined && e[at] === undefined) places++;
    }
    if (o.labelAt !== undefined && e.labelAt === undefined) places++;
  }
  return { bends, lines, places };
}

/** A step's name, from what named it; `doc` is the document after it. */
function describe(n: Naming, doc: DiagramDoc): StepName {
  if (n.step) return n.step;
  const command = n.command;
  if (!command) return {};
  const a = (n.args && typeof n.args === 'object' ? n.args : {}) as Rec;
  const str = (v: unknown): v is string => typeof v === 'string';
  const el = (id: Id | undefined) =>
    (id === undefined
      ? undefined
      : (lookup(doc, id) ?? lookup(n.before, id))?.el) as Rec | undefined;
  const ids = (
    Array.isArray(a.ids)
      ? a.ids
      : command === 'moveLifeline' && str(a.frame)
        ? [a.frame]
        : str(a.id) && Array.isArray(a.others) && a.others.length > 0
          ? [...new Set([a.id, ...a.others.map((o: Rec) => o.id)])]
          : str(a.id) && str(a.under)
            ? [a.id, a.under]
            : str(a.id)
              ? [a.id]
              : str(a.from) && str(a.to)
                ? [a.from, a.to]
                : n.created.some(c => lookup(doc, c.id)?.kind !== 'edge')
                  ? n.created.map(c => c.id)
                  : n.sel
  ) as readonly Id[];
  const out: {
    command: string;
    ids: readonly Id[];
    names?: string[];
    value?: StepName['value'];
    bends?: number;
    lines?: number;
    places?: number;
  } = { command, ids };
  if (ids.length > 0 && ids.length <= 2)
    out.names = ids.map(id => {
      const e = el(id);
      return String(e?.name ?? e?.label ?? '');
    });
  if (BEND_COMMANDS.has(command)) {
    const given = givenBack(n.before, doc);
    if (given.bends > 0) {
      out.bends = given.bends;
      out.lines = given.lines;
    }
    if (given.places > 0 && command.startsWith('autoLayout'))
      out.places = given.places;
  }
  // An arrange command that took nodes across the lines says which way.
  if (ARRANGE.has(command)) {
    const crossed = ids.find(
      id =>
        el(id)?.backdrop !==
        (lookup(n.before, id)?.el as Rec | undefined)?.backdrop
    );
    if (crossed !== undefined) {
      out.value = el(crossed)?.backdrop === true;
      return out;
    }
  }
  // A reconnect that kept the end on its side and only moved it along
  // that side says so.
  if (command === 'reconnect' && (a.end === 'from' || a.end === 'to')) {
    const now = el(ids[0]);
    const was = lookup(n.before, ids[0] as Id)?.el as Rec | undefined;
    const { port, at } = END_FIELDS[a.end];
    if (
      now &&
      was &&
      now[a.end] === was[a.end] &&
      now[port] === was[port] &&
      now[at] !== was[at]
    ) {
      out.value = 'along';
      return out;
    }
  }
  // A lifeline that went into a frame or out of one says so, with the
  // frame's name after its own.
  if (command === 'moveLifeline' && str(a.id) && a.into !== undefined) {
    const now = el(a.id)?.group;
    const was = (lookup(n.before, a.id)?.el as Rec | undefined)?.group;
    if (now !== was) {
      const joined = typeof now === 'string' && now === a.into;
      const frame = joined ? now : was;
      const named = (d: DiagramDoc, id: unknown) => {
        const e =
          typeof id === 'string'
            ? (lookup(d, id)?.el as Rec | undefined)
            : undefined;
        return String(e?.name ?? e?.label ?? '');
      };
      out.names = [named(doc, a.id), named(joined ? doc : n.before, frame)];
      out.value = joined ? 'joined' : 'left';
      return out;
    }
  }
  // Lifelines or messages moved by their room alone, each keeping its
  // turn, say so.
  if (
    (command === 'moveLifeline' || command === 'moveMessage') &&
    ids.length > 0
  ) {
    const list = (d: DiagramDoc): readonly { id: Id }[] =>
      command === 'moveLifeline' ? d.nodes : d.edges;
    const at = (d: DiagramDoc, id: Id) => list(d).findIndex(e => e.id === id);
    if (ids.every(id => at(doc, id) === at(n.before, id))) {
      out.value = 'kept';
      return out;
    }
  }
  if (command === 'setLabelAt') {
    out.value = typeof a.at === 'number' ? a.at : null;
    return out;
  }
  // A card moved within its column keeps its group and takes another turn.
  if (
    command === 'setGroup' &&
    ids.length > 0 &&
    ids.every(id => {
      const was = lookup(n.before, id)?.el;
      return (
        was !== undefined && el(id)?.group === (was as unknown as Rec).group
      );
    })
  ) {
    out.value = 'reordered';
    return out;
  }
  for (const k of VALUE_KEYS) {
    let v = a[k];
    if (v === undefined && TOGGLED[command] === k) v = el(ids[0])?.[k] ?? false;
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) {
      out.value = v as StepName['value'];
      break;
    }
  }
  return out;
}

function sameSteps(
  a: readonly HistoryStep[],
  b: readonly HistoryStep[]
): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}

const HISTORIES = new WeakMap<DiagramStore, () => readonly unknown[]>();

/** What a store's history holds (its undo and redo steps), for measuring
 *  it. Not part of the public entry. */
export function historyOf(store: DiagramStore): readonly unknown[] {
  return HISTORIES.get(store)?.() ?? [];
}

interface Notice {
  ops?: OpsEvent;
  change?: ChangeEvent;
  selection?: SelectionEvent;
}

type Listener<E> = (event: E) => void;

const EMPTY_DOC: DiagramDoc = { version: 1, nodes: [], edges: [] };

/** The policy in `options`, as a record of its own. */
function policyFrom(options: EditPolicy): EditPolicy {
  const {
    abilities,
    readOnly,
    canConnect,
    onImport,
    onExport,
    onMove,
    onResize,
    canChange,
  } = options;
  if (
    abilities === undefined &&
    readOnly === undefined &&
    !canConnect &&
    !onImport &&
    !onExport &&
    !onMove &&
    !onResize &&
    !canChange
  )
    return OPEN_POLICY;
  return {
    ...(abilities !== undefined ? { abilities: { ...abilities } } : {}),
    ...(readOnly !== undefined ? { readOnly } : {}),
    ...(canConnect ? { canConnect } : {}),
    ...(onImport ? { onImport } : {}),
    ...(onExport ? { onExport } : {}),
    ...(onMove ? { onMove } : {}),
    ...(onResize ? { onResize } : {}),
    ...(canChange ? { canChange } : {}),
  };
}

function same(a: readonly Id[], b: readonly Id[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function sameRow(a: RowRef | null, b: RowRef | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.id === b.id &&
      a.compartment === b.compartment &&
      a.row === b.row &&
      a.column === b.column)
  );
}

/** `row` when it is still a row of the one selected node, without a
 *  column the row's compartment does not have; else null. */
function keptRow(
  doc: DiagramDoc,
  selection: readonly Id[],
  row: RowRef | null
): RowRef | null {
  if (row === null || selection.length !== 1 || selection[0] !== row.id)
    return null;
  const found = lookup(doc, row.id);
  const rows = found?.kind === 'node' ? found.el.compartments : undefined;
  const rs = rows?.[row.compartment];
  if (!rs || !Number.isInteger(row.row) || rs[row.row] === undefined)
    return null;
  const { column } = row;
  if (column === undefined) return row;
  const n = readRows(rs, doc.kind).columns.length;
  if (Number.isInteger(column) && column >= 0 && column < n) return row;
  return { id: row.id, compartment: row.compartment, row: row.row };
}

function unique(ids: readonly Id[], doc: DiagramDoc): Id[] {
  const out: Id[] = [];
  for (const id of ids) if (!out.includes(id) && lookup(doc, id)) out.push(id);
  return out;
}

/**
 * Creates a store for one document.
 *
 * Events: each change to the state is delivered as one notice, in the order
 * the changes happened: first `onOps` (when ops were applied), then
 * `onChange` (when the document changed), then `onSelectionChange` (when the
 * selection changed), then `subscribe`. Each event carries the state it
 * describes; `getState()` is always the latest. A listener may change the
 * store, run commands or undo: the change happens at once, and its events
 * are delivered after the current ones, so every listener sees every change
 * in order. Inside a transaction, events wait until it ends. A listener that
 * throws does not stop the others; the first error is thrown again after
 * all were called.
 */
export function createDiagramStore(options: StoreOptions = {}): DiagramStore {
  const limit = Math.max(0, options.historyLimit ?? 100);
  /** The host's policy, and what extensions answer beside it. */
  let base = policyFrom(options);
  let layers: readonly PolicyLayer[] = [];
  const ids = options.idFactory ?? SEQUENTIAL_IDS;
  let counter = 0;
  let state: StoreState = {
    doc: options.doc ?? EMPTY_DOC,
    version: 0,
    selection: [],
    entered: null,
    row: null,
    canUndo: false,
    canRedo: false,
    gesture: false,
    streaming: false,
    history: { undo: [], redo: [], dropped: 0 },
    policy: base,
    layouts: options.layouts,
    defaultLayout: options.defaultLayout,
    kinds: options.kinds,
    shapes: options.shapes,
  };
  let undoStack: Step[] = [];
  let dropped = 0;
  let stepIds = 0;
  let naming: Naming | null = null;
  let redoStack: Step[] = [];
  let loadVersion = 0;
  let open: Open | null = null;
  let openBefore: readonly Id[] = [];
  let openRowBefore: RowRef | null = null;
  let gesture: object | null = null;
  let gestureRedo: Step[] = [];
  /** Whether a person's batch went into the open action, so that
   *  `canChange` is asked about it as it closes. */
  let openAsked = false;
  /** How many writings are open for growth. */
  let writings = 0;
  /** The writing whose batch was the last that was not a `layout` batch,
   *  if it was a writing's. */
  let lastWriter: Step | null = null;
  /** The ids writings' batches added or changed since the last `layout`
   *  batch, with the writing. */
  const touched = new Map<Id, Step>();
  let depth = 0;
  const queue: Notice[] = [];
  let flushing = false;
  const listeners = {
    all: [] as (() => void)[],
    ops: [] as Listener<OpsEvent>[],
    change: [] as Listener<ChangeEvent>[],
    selection: [] as Listener<SelectionEvent>[],
  };

  function listen<L>(list: L[], listener: L): () => void {
    list.push(listener);
    return () => {
      const at = list.indexOf(listener);
      if (at >= 0) list.splice(at, 1);
    };
  }

  function flush(): void {
    if (flushing || depth > 0) return;
    flushing = true;
    let failure: { error: unknown } | undefined;
    const call = <E>(list: Listener<E>[], event: E) => {
      for (const listener of list.slice())
        try {
          listener(event);
        } catch (error) {
          failure ??= { error };
        }
    };
    try {
      for (let notice = queue.shift(); notice; notice = queue.shift()) {
        if (notice.ops) call(listeners.ops, notice.ops);
        if (notice.change) call(listeners.change, notice.change);
        if (notice.selection) call(listeners.selection, notice.selection);
        call(listeners.all, undefined);
      }
    } finally {
      flushing = false;
    }
    if (failure) throw failure.error;
  }

  /** Runs a public operation, then delivers its events. */
  function act<T>(fn: () => T): T {
    try {
      return fn();
    } finally {
      flush();
    }
  }

  /** Sets the next state and queues its notice. */
  function commit(
    next: Partial<StoreState>,
    notice: Notice = {},
    source?: ChangeEvent['source']
  ): void {
    const prev = state;
    const doc = next.doc ?? prev.doc;
    let selection = next.selection ?? prev.selection;
    let entered = next.entered === undefined ? prev.entered : next.entered;
    if (doc !== prev.doc) {
      // Removed elements leave the selection; a removed group is left.
      if (selection.some(id => !lookup(doc, id)))
        selection = selection.filter(id => lookup(doc, id));
      if (entered !== null && lookup(doc, entered)?.kind !== 'group')
        entered = null;
    }
    if (same(selection, prev.selection)) selection = prev.selection;
    let row = keptRow(
      doc,
      selection,
      next.row === undefined ? prev.row : next.row
    );
    if (sameRow(row, prev.row)) row = prev.row;
    const was = prev.history;
    const undo = undoStack.map(s => s.entry).reverse();
    const redo = redoStack.map(s => s.entry).reverse();
    const history =
      sameSteps(undo, was.undo) &&
      sameSteps(redo, was.redo) &&
      dropped === was.dropped
        ? was
        : { undo, redo, dropped };
    const policy = next.policy ?? prev.policy;
    // Read-only: no step can be taken back or again.
    const locked = policy.readOnly === true;
    state = {
      doc,
      version: next.version ?? prev.version,
      selection,
      entered,
      row,
      canUndo:
        undoStack.length > 0 && undoStack.at(-1)?.w?.open !== true && !locked,
      canRedo: redoStack.length > 0 && !locked,
      gesture: gesture !== null,
      streaming: writings > 0,
      history,
      policy,
      layouts: 'layouts' in next ? next.layouts : prev.layouts,
      defaultLayout:
        'defaultLayout' in next ? next.defaultLayout : prev.defaultLayout,
      kinds: 'kinds' in next ? next.kinds : prev.kinds,
      shapes: 'shapes' in next ? next.shapes : prev.shapes,
    };
    if (doc !== prev.doc && source)
      notice.change = {
        doc,
        previous: prev.doc,
        version: state.version,
        source,
      };
    if (
      selection !== prev.selection ||
      entered !== prev.entered ||
      row !== prev.row
    )
      notice.selection = { selection, previous: prev.selection, entered, row };
    const quiet =
      !notice.ops &&
      !notice.change &&
      !notice.selection &&
      state.version === prev.version &&
      state.canUndo === prev.canUndo &&
      state.canRedo === prev.canRedo &&
      state.gesture === prev.gesture &&
      state.streaming === prev.streaming &&
      state.policy === prev.policy &&
      state.layouts === prev.layouts &&
      state.defaultLayout === prev.defaultLayout &&
      state.kinds === prev.kinds &&
      state.shapes === prev.shapes &&
      history === was;
    if (quiet) state = prev;
    else queue.push(notice);
  }

  function push(stack: Step[], step: Step): void {
    stack.push(step);
    trim(stack);
  }

  /** Drops the oldest steps past the limit. A writing still open for
   *  growth is never dropped and not counted. */
  function trim(stack: Step[]): void {
    let over = stack.length - writings - limit;
    if (stack !== undoStack) over = stack.length - limit;
    for (let i = 0; over > 0 && i < stack.length; ) {
      const step = stack[i] as Step;
      if (step.w?.open) {
        i++;
        continue;
      }
      stack.splice(i, 1);
      if (step.w) forget(step);
      over--;
      if (stack === undoStack) dropped++;
    }
  }

  /** A writing's step leaves its record: it was undone, dropped or
   *  loaded over. */
  function forget(step: Step): void {
    const { w } = step;
    if (!w) return;
    if (w.open) writings--;
    delete step.w;
    if (lastWriter === step) lastWriter = null;
    for (const [id, s] of touched) if (s === step) touched.delete(id);
  }

  /** The history entry of a new step. */
  function entry(name: StepName, writing?: 'open'): HistoryStep {
    const at = options.clock?.();
    const id = ++stepIds;
    const e: HistoryStep = at === undefined ? { id, name } : { id, name, at };
    return writing ? { ...e, writing } : e;
  }

  /** Starts naming an action. */
  function startNaming(step?: StepName): void {
    naming = { step, sel: state.selection, created: [], before: state.doc };
  }

  /** Closes the open action into one undo step. */
  function close(): void {
    const o = open;
    const n = naming;
    open = null;
    naming = null;
    if (o && o.ops.length > 0)
      push(undoStack, {
        ops: pack(o.ops, state.doc, undoStack.at(-1)?.ops),
        before: openBefore,
        after: state.selection,
        rowBefore: openRowBefore,
        rowAfter: state.row,
        version: state.version,
        entry: entry(n ? describe(n, state.doc) : {}),
      });
  }

  function apply(
    ops: readonly Op[],
    source: OpSource,
    opts: ApplyOptions,
    command?: string,
    args?: unknown,
    row?: RowRef | null,
    asked = false
  ): ApplyResult {
    if (opts.ifVersion !== undefined && opts.ifVersion !== state.version)
      return { ok: false, reason: 'stale', version: state.version };
    if (ops.length === 0)
      return {
        ok: true,
        changed: false,
        version: state.version,
        created: [],
        notes: [],
      };
    if (source === 'layout' && opts.merge && ops.length > 0) {
      const split = splitLayout(ops, opts);
      if (split) return split;
    }
    const before = state.doc;
    const r = applyOps(before, ops);
    if (!r.ok)
      return { ok: false, reason: 'refused', issue: r.issue, notes: r.notes };
    // A person's batch is asked about now, or with the action it is part
    // of as that closes.
    if (asked && open) openAsked = true;
    else if (asked) {
      const refusal = refused(ops, before, r.doc, 'user');
      if (refusal)
        return {
          ok: true,
          changed: false,
          version: state.version,
          created: [],
          notes: [],
          refusal,
        };
    }
    if (source !== 'layout') lastWriter = null;
    else touched.clear();
    const version = ++counter;
    const selection = opts.select ? unique(opts.select, r.doc) : undefined;
    const rowAfter = keptRow(
      r.doc,
      selection ?? state.selection,
      row === undefined ? state.row : row
    );
    if (open) {
      absorb(open, r.inverse, r.doc);
      const n = naming;
      if (n && !n.step) {
        if (!n.command) {
          if (opts.step) n.step = opts.step;
          else if (command) n.sel = state.selection;
          n.command = command;
        }
        if (command && command === n.command) {
          n.args = args;
          n.created = r.created;
        }
      }
    } else {
      const top = undoStack[undoStack.length - 1];
      if (opts.merge && top && !top.w && top.version === state.version) {
        const joined = r.inverse.concat(unpack(top.ops, before));
        undoStack[undoStack.length - 1] = {
          ops: pack(joined, r.doc, undoStack.at(-2)?.ops),
          before: top.before,
          after: selection ?? state.selection,
          rowBefore: top.rowBefore,
          rowAfter,
          version,
          entry: top.entry,
        };
      } else if (opts.merge && loadVersion === state.version)
        loadVersion = version;
      else
        push(undoStack, {
          ops: pack(r.inverse, r.doc, undoStack.at(-1)?.ops),
          before: state.selection,
          after: selection ?? state.selection,
          rowBefore: state.row,
          rowAfter,
          version,
          entry: entry(
            describe(
              {
                step: opts.step,
                command,
                args,
                sel: state.selection,
                created: r.created,
                before,
              },
              r.doc
            )
          ),
        });
    }
    if (source !== 'cancel') redoStack = [];
    const event: OpsEvent = {
      ops,
      inverse: r.inverse,
      source,
      version,
      doc: r.doc,
      transient: gesture !== null,
    };
    commit(
      { doc: r.doc, version, selection, row: rowAfter },
      { ops: event },
      source
    );
    return {
      ok: true,
      changed: true,
      version,
      created: r.created,
      notes: r.notes,
    };
  }

  /** Why the policy's `canChange` refuses the change `ops` makes from
   *  `doc` to `after`, or undefined when it lets it land. */
  function refused(
    ops: readonly Op[],
    doc: DiagramDoc,
    after: DiagramDoc,
    via: ChangeSource
  ): PolicyRefusal | undefined {
    const can = state.policy.canChange;
    if (!can) return undefined;
    const said = askCanChange(can, { ops, doc, after, via });
    return said === true
      ? undefined
      : { by: 'canChange', reason: said || undefined };
  }

  /** Whether `canChange` refuses what the open action did as a whole,
   *  when a person's batch went into it. */
  function openRefused(): boolean {
    const o = open;
    if (!o || !openAsked || o.ops.length === 0 || !state.policy.canChange)
      return false;
    // Its frames' inverse leads back to where it began, and that batch's
    // own inverse is the whole change.
    const r = applyOps(state.doc, o.ops);
    return r.ok && refused(r.inverse, r.doc, state.doc, 'user') !== undefined;
  }

  /**
   * A `layout` write while a writing can still grow, split by what caused
   * it: the places of what a writing's batch added or changed since the
   * last such write go into that writing's step, and so does the rest when
   * the last batch that was not a `layout` batch was a writing's. What is
   * left joins the person's step as any `layout` write does. Undefined
   * when nothing goes into a writing. Both parts are applied in one turn,
   * and the result carries the last version.
   */
  function splitLayout(
    ops: readonly Op[],
    opts: ApplyOptions
  ): ApplyResult | undefined {
    const live = (s: Step | null | undefined) =>
      s?.w !== undefined && undoStack.includes(s) ? s : undefined;
    const all = live(lastWriter);
    const parts = new Map<Step, Op[]>();
    const rest: Op[] = [];
    /** The writing that added `id`, while `id` has no place: a box the
     *  writing wrote unplaced that a person deleted and an undo put back
     *  is placed for the writing, though the writing has not touched it
     *  since. */
    const writer = (id: Id): Step | undefined => {
      const node = state.doc.nodes.find(n => n.id === id);
      if (!node || node.x !== undefined) return undefined;
      return undoStack.find(s => s.w?.record.added.has(id));
    };
    for (const op of ops) {
      const ids = namedIds([op], new Set(), false);
      let into = all;
      if (!into) for (const id of ids) into ??= live(touched.get(id));
      if (!into) for (const id of ids) into ??= live(writer(id));
      if (into) parts.set(into, [...(parts.get(into) ?? []), op]);
      else rest.push(op);
    }
    if (parts.size === 0) return undefined;
    const whole = applyOps(state.doc, ops);
    if (!whole.ok)
      return {
        ok: false,
        reason: 'refused',
        issue: whole.issue,
        notes: whole.notes,
      };
    let out: ApplyResult | undefined;
    for (const [step, part] of parts) out = written(step, part, false);
    touched.clear();
    if (rest.length > 0)
      out = apply(rest, 'layout', { ...opts, ifVersion: undefined });
    return out;
  }

  /** Applies a batch into a writing's step: it is recorded there, never
   *  joins a gesture, keeps the person's top step and the load the
   *  newest, and leaves the redo list alone. */
  function written(step: Step, ops: readonly Op[], batch = true): ApplyResult {
    const w = step.w;
    if (!w) return { ok: false, reason: 'closed' };
    if (ops.length === 0)
      return {
        ok: true,
        changed: false,
        version: state.version,
        created: [],
        notes: [],
      };
    const before = state.doc;
    const r = applyOps(before, ops);
    if (!r.ok)
      return { ok: false, reason: 'refused', issue: r.issue, notes: r.notes };
    const was = state.version;
    const version = ++counter;
    for (const id of recordWriting(w.record, r.inverse, before, r.doc))
      touched.set(id, step);
    // A layout write that went into the step is still a layout batch.
    if (batch) lastWriter = step;
    const top = undoStack.at(-1);
    if (top && !top.w && top.version === was) top.version = version;
    if (loadVersion === was) loadVersion = version;
    step.version = version;
    if (!w.open) renamed(step, r.doc);
    const event: OpsEvent = {
      ops,
      inverse: r.inverse,
      source: 'stream',
      version,
      doc: r.doc,
      transient: false,
    };
    commit({ doc: r.doc, version }, { ops: event }, 'stream');
    return {
      ok: true,
      changed: true,
      version,
      created: r.created,
      notes: r.notes,
    };
  }

  /** How many elements a writing added that are still there. */
  function wroteCount(w: Writing, doc: DiagramDoc): number {
    let n = 0;
    for (const id of w.record.added) if (lookup(doc, id)) n++;
    return n;
  }

  /** Gives an ended writing's step its name, as a new entry when the name
   *  changes. */
  function renamed(step: Step, doc: DiagramDoc = state.doc): void {
    if (!step.w) return;
    const value = wroteCount(step.w, doc);
    const e = step.entry;
    if (!e.writing && e.name.value === value) return;
    const name: StepName = { command: 'stream', value };
    step.entry =
      e.at === undefined ? { id: e.id, name } : { id: e.id, name, at: e.at };
  }

  /** Closes a writing for growth. */
  function endWriting(step: Step): void {
    const w = step.w;
    if (!w?.open) return;
    w.open = false;
    writings--;
    const r = w.record;
    if (r.added.size === 0 && r.first.size === 0 && r.doc.size === 0) {
      const at = undoStack.indexOf(step);
      if (at >= 0) undoStack.splice(at, 1);
      forget(step);
    } else {
      renamed(step);
      trim(undoStack);
    }
  }

  function run<A>(
    command: Command<A>,
    args: A,
    opts: RunOptions,
    source: OpSource
  ): ApplyResult {
    if (opts.ifVersion !== undefined && opts.ifVersion !== state.version)
      return { ok: false, reason: 'stale', version: state.version };
    const ctx = contextFor(state.doc, {
      selection: state.selection,
      entered: state.entered,
      row: state.row,
      newId: ids(state.doc),
      policy: state.policy,
      ignorePolicy: opts.ignorePolicy ?? false,
      layouts: state.layouts,
      defaultLayout: state.defaultLayout,
      kinds: state.kinds,
      shapes: state.shapes,
    });
    const result = runUnderPolicy(ctx, command, args, opts.needs);
    const select = opts.select ?? result.select;
    // A kind's command that gives a selection and no ops only selects: no
    // step is stored, and the group entered stays entered.
    if (result.ops.length === 0 && result.select && isKindCommand(command))
      setSelection(result.select, state.entered);
    const out = apply(
      result.ops,
      source,
      select ? { ...opts, select } : opts,
      opts.command ?? builtinName(command),
      args,
      result.row,
      source === 'user' && !opts.ignorePolicy
    );
    return result.refusal && out.ok ? { ...out, refusal: result.refusal } : out;
  }

  /** Applies `count` stored steps, moving each to the other stack, as one
   *  change. */
  function travel(
    from: Step[],
    to: Step[],
    source: 'undo' | 'redo',
    count = 1
  ): boolean {
    if (depth > 0) throw new Error(`Cannot ${source} inside a transaction.`);
    if (readOnly()) return false;
    endGesture();
    const version = counter + 1;
    let doc = state.doc;
    let ops: Op[] = [];
    // Each step's change is worked out before either list moves, so a
    // travel `canChange` refuses leaves both as they were.
    const moving: { step: Step; r: { doc: DiagramDoc; inverse: Op[] } }[] = [];
    let failed: Step | undefined;
    while (moving.length < count) {
      const step = from.at(-1 - moving.length);
      // A writing still open for growth is the floor.
      if (!step || step.w?.open) break;
      const { forward, r } = forwardOf(step, doc);
      if (!r.ok) {
        // Only possible if the document was changed outside the store's ops.
        // That step alone is dropped; the travel stops before it.
        const { path, code, message } = r.issue;
        const which = forward[Number(/^\[(\d+)\]/.exec(path)?.[1])]?.op;
        (
          globalThis as { console?: { warn?: (text: string) => void } }
        ).console?.warn?.(
          `drawsmith: ${source} step ${step.entry.id} could not be applied and was dropped: op ${path}${which ? ` (${which})` : ''} was refused with ${code}. ${message}`
        );
        failed = step;
        break;
      }
      moving.push({ step, r });
      ops = ops.concat(forward);
      doc = r.doc;
    }
    if (ops.length > 0 && refused(ops, state.doc, doc, source)) {
      commit({});
      return false;
    }
    let inverse: Op[] = [];
    let last: Step | undefined;
    for (const { step, r } of moving) {
      const still = step.w !== undefined;
      from.pop();
      forget(step);
      push(to, {
        ...step,
        ops: pack(r.inverse, r.doc, to.at(-1)?.ops),
        version,
        ...(still ? { still: true } : {}),
      });
      inverse = r.inverse.concat(inverse);
      last = step;
    }
    if (failed) {
      from.pop();
      forget(failed);
    }
    if (!last) {
      commit({});
      return false;
    }
    counter = version;
    lastWriter = null;
    const event: OpsEvent = {
      ops,
      inverse,
      source,
      version,
      doc,
      transient: false,
    };
    const undo = source === 'undo';
    // A writing's step leaves the selection as it is.
    commit(
      last.still
        ? { doc, version }
        : {
            doc,
            version,
            selection: undo ? last.before : last.after,
            row: undo ? last.rowBefore : last.rowAfter,
          },
      { ops: event },
      source
    );
    return !failed;
  }

  /** The ops that take `step` back, or make it again, from `doc`, with
   *  what applying them gives. */
  function forwardOf(
    step: Step,
    doc: DiagramDoc
  ): { forward: Op[]; r: ReturnType<typeof applyOps> } {
    // A writing is undone as the document has it now.
    const record = step.w?.record;
    let forward = record ? undoWriting(record, doc) : unpack(step.ops, doc);
    let r = applyOps(doc, forward);
    // An element put back past the end of its list, which has grown
    // shorter since, goes at the end instead.
    while (!r.ok && r.issue.code === 'out-of-range') {
      const n = Number(/^\[(\d+)\]\.at$/.exec(r.issue.path)?.[1] ?? -1);
      const op = forward[n];
      if (op?.op !== 'add') break;
      const { at: _, ...rest } = op;
      forward = forward.with(n, rest);
      r = applyOps(doc, forward);
    }
    return { forward, r };
  }

  /** Commits an open gesture; the next action has begun. One whose whole
   *  change `canChange` refuses is taken back instead. */
  function endGesture(): void {
    if (!gesture) return;
    gesture = null;
    if (openRefused()) {
      takeBack();
      return;
    }
    close();
    commit({});
  }

  /** Takes back every frame of the gesture just ended, and puts the
   *  selection and the redo list back as they were when it opened. */
  function takeBack(): void {
    const o = open as Open;
    open = null;
    naming = null;
    if (o.ops.length === 0) {
      commit({});
      return;
    }
    const r = applyOps(state.doc, o.ops);
    if (!r.ok) {
      // Cannot happen for an inverse; keep the frames as a step.
      open = o;
      close();
      commit({});
      return;
    }
    redoStack = gestureRedo;
    lastWriter = null;
    const version = ++counter;
    const event: OpsEvent = {
      ops: o.ops,
      inverse: r.inverse,
      source: 'cancel',
      version,
      doc: r.doc,
      transient: false,
    };
    commit(
      {
        doc: r.doc,
        version,
        selection: openBefore,
        row: openRowBefore,
      },
      { ops: event },
      'cancel'
    );
  }

  function readOnly(): boolean {
    return state.policy.readOnly === true;
  }

  function setSelection(
    selection: readonly Id[],
    entered: Id | null,
    row: RowRef | null = null
  ): void {
    const next = unique(selection, state.doc);
    const keep =
      entered !== null && lookup(state.doc, entered)?.kind === 'group';
    if (
      same(next, state.selection) &&
      (keep ? entered : null) === state.entered &&
      sameRow(keptRow(state.doc, next, row), state.row)
    )
      return;
    commit({ selection: next, entered: keep ? entered : null, row });
  }

  const store: DiagramStore = {
    getState: () => state,
    subscribe: listener => listen(listeners.all, listener),
    onOps: listener => listen(listeners.ops, listener),
    onChange: listener => listen(listeners.change, listener),
    onSelectionChange: listener => listen(listeners.selection, listener),

    apply: (ops, opts = {}) =>
      act(() => {
        const source = opts.source ?? 'host';
        return apply(
          ops,
          source,
          opts,
          undefined,
          undefined,
          undefined,
          source === 'user'
        );
      }),

    run: (command, args, opts = {}) =>
      act(() => run(command, args, opts, opts.source ?? 'user')),

    setPolicy: policy =>
      act(() => {
        const next = policyFrom(ownPolicy(policy, state.policy, base));
        if (samePolicy(next, base)) return;
        base = next;
        commit({ policy: layeredPolicy(base, layers) });
      }),

    addPolicy: given =>
      act(() => {
        const layer = policyLayer(given);
        if (!layer) return () => {};
        layers = [...layers, layer];
        commit({ policy: layeredPolicy(base, layers) });
        let on = true;
        return () =>
          act(() => {
            if (!on) return;
            on = false;
            layers = layers.filter(l => l !== layer);
            commit({ policy: layeredPolicy(base, layers) });
          });
      }),

    setLayouts: host =>
      act(() => {
        const same = sameDefaultLayout(host.defaultLayout, state.defaultLayout);
        if (
          host.layouts !== state.layouts ||
          host.kinds !== state.kinds ||
          host.shapes !== state.shapes ||
          !same
        )
          commit({
            layouts: host.layouts,
            defaultLayout: same ? state.defaultLayout : host.defaultLayout,
            kinds: host.kinds,
            shapes: host.shapes,
          });
      }),

    load: (doc, opts = {}) =>
      act(() => {
        if (depth > 0) throw new Error('Cannot load inside a transaction.');
        if (opts.ifVersion !== undefined && opts.ifVersion !== state.version)
          return false;
        gesture = null;
        open = null;
        naming = null;
        for (const step of undoStack) forget(step);
        undoStack = [];
        redoStack = [];
        dropped = 0;
        lastWriter = null;
        touched.clear();
        loadVersion = ++counter;
        commit(
          {
            doc,
            version: loadVersion,
            selection: [],
            entered: null,
            row: null,
          },
          {},
          'load'
        );
        return true;
      }),

    undo: () => act(() => travel(undoStack, redoStack, 'undo')),
    redo: () => act(() => travel(redoStack, undoStack, 'redo')),

    goTo: id =>
      act(() => {
        if (readOnly()) return false;
        // Inside a transaction, travel refuses.
        if (depth === 0) endGesture();
        const at = (stack: Step[]) => stack.findIndex(s => s.entry.id === id);
        let u = id === null ? -1 : at(undoStack);
        const r = u < 0 && id !== null ? at(redoStack) : -1;
        if (u < 0 && r < 0 && id !== null) return false;
        if (r < 0) {
          // Going beneath an open writing ends it first; going to its own
          // step leaves it open.
          for (const s of undoStack.slice(u + 1)) endWriting(s);
          u = id === null ? -1 : at(undoStack);
          if (u < 0 && id !== null) {
            commit({});
            return false;
          }
        }
        if (r >= 0)
          return travel(redoStack, undoStack, 'redo', redoStack.length - r);
        const count = undoStack.length - 1 - u;
        return count === 0 || travel(undoStack, redoStack, 'undo', count);
      }),

    transact: (fn, topts = {}) =>
      act(() => {
        const askedBefore = openAsked;
        const saved = {
          state,
          undo: undoStack.slice(),
          redo: redoStack,
          open: open && { ...open, ids: new Set(open.ids) },
          naming: naming && { ...naming },
          queued: queue.length,
          loadVersion,
          dropped,
        };
        const owns = open === null;
        if (owns) {
          open = { ops: [], plain: true, ids: new Set() };
          openBefore = state.selection;
          openRowBefore = state.row;
          openAsked = false;
          startNaming(topts.step);
        }
        /** Puts the state back as it was: nothing the transaction did was
         *  delivered yet. */
        const restore = () => {
          queue.length = saved.queued;
          undoStack = saved.undo;
          redoStack = saved.redo;
          open = saved.open;
          naming = saved.naming;
          loadVersion = saved.loadVersion;
          dropped = saved.dropped;
          openAsked = askedBefore;
          state = saved.state;
        };
        depth++;
        try {
          const value = fn();
          depth--;
          if (owns && !gesture) {
            if (openRefused()) {
              restore();
              return value;
            }
            close();
          }
          commit({});
          return value;
        } catch (error) {
          depth--;
          // Back as it was, under a new version.
          restore();
          commit({ version: ++counter });
          throw error;
        }
      }),

    gesture: (gopts = {}) =>
      act(() => {
        if (depth > 0)
          throw new Error('Cannot open a gesture inside a transaction.');
        endGesture();
        const token = {};
        gesture = token;
        gestureRedo = redoStack;
        open = { ops: [], plain: true, ids: new Set() };
        openBefore = state.selection;
        openRowBefore = state.row;
        openAsked = false;
        startNaming(gopts.step);
        commit({});
        const live = () => gesture === token;
        const handle: Gesture = {
          get open() {
            return live();
          },
          apply: (ops, opts = {}) =>
            live()
              ? store.apply(ops, { source: 'user', ...opts })
              : { ok: false, reason: 'closed' },
          run: (command, args, opts = {}) =>
            live()
              ? store.run(command, args, opts)
              : { ok: false, reason: 'closed' },
          commit: () =>
            act(() => {
              if (!live()) return false;
              endGesture();
              return true;
            }),
          cancel: () =>
            act(() => {
              if (!live()) return false;
              gesture = null;
              takeBack();
              return true;
            }),
        };
        return handle;
      }),

    select: (ids, opts = {}) =>
      act(() => setSelection(ids, opts.entered ?? null, opts.row ?? null)),

    selectUnit: (id, opts = {}) =>
      act(() => {
        const { doc, entered, selection } = state;
        if (!lookup(doc, id)) return;
        const unit = unitOf(doc, id, entered);
        if (opts.toggle)
          setSelection(
            selection.includes(unit)
              ? selection.filter(s => s !== unit)
              : [...selection, unit],
            entered
          );
        else {
          // A click outside the entered group leaves it.
          const inside =
            entered !== null && ancestors(doc, id).includes(entered);
          setSelection([unit], inside ? entered : null);
        }
      }),

    enter: id =>
      act(() => {
        const { doc, entered } = state;
        if (!lookup(doc, id)) return;
        // The group a click selects is the one to go into; a click that
        // selects the element itself leaves nothing to enter.
        const unit = unitOf(doc, id, entered);
        if (unit !== id) setSelection([unitOf(doc, id, unit)], unit);
        else {
          const inside =
            entered !== null && ancestors(doc, id).includes(entered);
          setSelection([id], inside ? entered : null);
        }
      }),

    selectAll: () =>
      act(() => {
        const { doc } = state;
        setSelection(
          [
            ...(doc.groups ?? []).filter(g => g.group === undefined),
            ...doc.nodes.filter(n => n.group === undefined),
            ...doc.edges,
          ].map(el => el.id),
          null
        );
      }),

    clearSelection: () => act(() => setSelection([], null)),

    stream: () =>
      act(() => {
        const step: Step = {
          ops: [],
          before: state.selection,
          after: state.selection,
          rowBefore: null,
          rowAfter: null,
          version: state.version,
          entry: entry({ command: 'stream' }, 'open'),
          w: { record: writingRecord(), open: true },
          still: true,
        };
        writings++;
        push(undoStack, step);
        commit({});
        const handle: OpenStep = {
          id: step.entry.id,
          get open() {
            return step.w?.open === true;
          },
          get live() {
            return step.w !== undefined;
          },
          apply: ops => act(() => written(step, ops)),
          end: () =>
            act(() => {
              endWriting(step);
              commit({});
            }),
          stop: () => handle.end(),
          named: (refs = true) => {
            const ids = new Set<Id>();
            const at = undoStack.indexOf(step);
            for (const s of undoStack.slice(at + 1)) namedIds(s.ops, ids, refs);
            for (const s of redoStack) namedIds(s.ops, ids, refs);
            return ids;
          },
        };
        return handle;
      }),

    gestureIds: () =>
      gesture && open ? namedIds(open.ops, new Set(), false) : new Set(),
  };
  HISTORIES.set(store, () => [undoStack, redoStack]);
  return store;
}
