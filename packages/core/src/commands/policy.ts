/* What a person may do in an editor, said once and held by the store: a
   switch for each ability, a read-only mode, and the host's answer about connections.
   Every route a person has (a key, a pointer, a hook, a control, a
   command) reads it from there, so each gets the same answer. */

import type { Rect } from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../model/types';
import type { CommandContext } from './types';

/** The things a person can be kept from doing, each a switch. */
export const ABILITIES: readonly [
  'move',
  'resize',
  'rotate',
  'connect',
  'editText',
  'delete',
] = ['move', 'resize', 'rotate', 'connect', 'editText', 'delete'];

/** One of the switches. */
export type Ability = (typeof ABILITIES)[number];

/** The switches: each is on unless given as false. */
export type Abilities = { readonly [K in Ability]?: boolean | undefined };

/** Each switch as it stands, with `readOnly` turning every one off. */
export type AbilitiesInForce = { readonly [K in Ability]: boolean } & {
  /** True when the editor is read-only. */
  readonly readOnly: boolean;
};

/**
 * Which built-in commands each switch turns off: while a switch is off,
 * each command listed under it gives no ops, the way a command on a
 * locked element gives none. `patch`, the field setter, is governed field
 * by field instead (see `PATCH_FIELDS`). Every other built-in command is
 * governed by none of the switches: adding (`addNode`, `addChild`,
 * `addSibling`, `paste`, `duplicate`, `insertTemplate`, and a sequence
 * diagram's `addActivation`, `addNote`, `addFragment` and `addSection`), reordering a
 * tree's branches (`moveSibling`), structure (`group`, `ungroup`, `frameSelection`,
 * `setGroup`), paint order, style, hiding, locking, backdrops (`setBackdrop`),
 * folding a frame and the document's own settings. `readOnly` turns those off too.
 */
export const ABILITY_COMMANDS: {
  readonly [K in Ability]: readonly string[];
} = {
  move: [
    'moveBy',
    'align',
    'distribute',
    'tidy',
    'tidySelection',
    'autoLayout',
    'autoLayoutSelection',
    'moveMessage',
    'moveLifeline',
    'moveLane',
    'addWaypoint',
    'moveWaypoint',
    'removeWaypoint',
    'setWaypoints',
    'clearWaypoints',
    'setLabelAt',
    'moveActivation',
    'moveNote',
    'moveFragment',
    'moveSection',
    'spaceLifelines',
    'alignLifelineTops',
    'tidySequence',
    'keepDrawnSpacing',
  ],
  resize: [
    'resize',
    'resizeSelection',
    'resizeBy',
    'matchSize',
    'resizeActivation',
    'setFragmentRange',
  ],
  rotate: ['rotate', 'flip'],
  connect: [
    'connect',
    'addMessage',
    'reconnect',
    'connectSelected',
    'reverseEdge',
    'mergeEnds',
    'separateEnds',
    'addConnectedNode',
    'moveUnder',
    'indent',
    'outdent',
    'setCreatedBy',
    'setDestroyedBy',
  ],
  editText: [
    'relabel',
    'renameGroup',
    'setRow',
    'addRow',
    'removeRow',
    'moveRow',
    'relabelSection',
  ],
  delete: ['deleteElements', 'removeSection'],
};

/** The built-in commands that may take bends off lines a person bent, as
 *  they move, resize or lay out what the lines end at: their undo step
 *  counts the bends taken off (`StepName.bends`), and the session says
 *  so. @internal */
export const BEND_COMMANDS: ReadonlySet<string> = new Set([
  'moveBy',
  'resize',
  'resizeSelection',
  'resizeBy',
  'matchSize',
  'rotate',
  'flip',
  'align',
  'distribute',
  'tidy',
  'tidySelection',
  'autoLayout',
  'autoLayoutSelection',
  'moveLane',
]);

/** The fields `patch` sets that a switch governs: a patch that sets one
 *  of them gives no ops while its switch is off. */
export const PATCH_FIELDS: { readonly [K in Ability]: readonly string[] } = {
  move: ['x', 'y', 'waypoints', 'labelAt', 'labelOffset'],
  resize: ['w', 'h', 'stem'],
  rotate: ['angle', 'flipX', 'flipY'],
  connect: ['from', 'to', 'fromPort', 'toPort', 'fromAt', 'toAt'],
  editText: ['label', 'compartments', 'stereotype'],
  delete: [],
};

/** One end of a connection: a node, and the side or named port offered,
 *  or none for the node's body (routing then chooses). */
export interface ConnectionEnd {
  readonly id: Id;
  readonly port?: string | undefined;
}

/** A connection `canConnect` is asked about. */
export interface CanConnectQuestion {
  /** Where the edge leaves. */
  readonly from: ConnectionEnd;
  /** Where it arrives. */
  readonly to: ConnectionEnd;
  /** The end the person is choosing: `to` for a new edge (and for
   *  `connectSelected`), the end being moved when an edge is
   *  reconnected. */
  readonly dragging: 'from' | 'to';
  /** The edge whose end is being moved, when it is a reconnection. */
  readonly edge?: DiagramEdge | undefined;
  /** The document as it is now; for a line to a node the same step adds
   *  (`addConnectedNode`), with that node in it. */
  readonly doc: DiagramDoc;
}

/** An answer to a yes-or-no question a host is asked: true for yes;
 *  false, or `{ allowed: false, reason }` with a short reason to show,
 *  for no. */
export type Answer =
  | boolean
  | { readonly allowed: boolean; readonly reason?: string | undefined };

/** Decides whether a connection may be made; see `CanConnectQuestion`.
 *  It asks about two ends, so it is a function of its own beside the
 *  switches. */
export type CanConnect = (question: CanConnectQuestion) => Answer;

/**
 * What a person may do, as every consumer that edits takes it under these
 * names: `createDiagramStore`, `createEditor`, `EditorRoot`, `Canvas` and
 * the design system's editor. The store holds it, and `store.run` obeys
 * it unless run with `ignorePolicy`.
 */
export interface EditPolicy {
  /** The switches, each on unless given as false. A command the
   *  switch governs (see `ABILITY_COMMANDS`) gives no ops while it is
   *  off, and the gesture or key that does the same does not start.
   *  Absent: every switch on. */
  abilities?: Abilities | undefined;
  /** Every ability off, and nothing a person does changes the document:
   *  no command run through `store.run` gives ops (a host's commands
   *  included), undo and redo do nothing, and paste, cut, import and drop
   *  change nothing. A program's own edits still work. */
  readOnly?: boolean | undefined;
  /** Which connections may be made: asked while an edge is dragged, on
   *  its drop, and by `connect`, `reconnect`, `connectSelected`,
   *  `addConnectedNode`, and the tree moves that start a line at a new
   *  parent (`moveUnder`, `indent`, `outdent`), run
   *  through the store. A function that throws counts as yes, with one
   *  warning. Absent: every connection, at no cost. */
  canConnect?: CanConnect | undefined;
  /**
   * Asked about every document a person brings in, once it is read and
   * before anything changes: a paste of any form, an import added beside
   * the diagram or put in its place (`addBeside`, `replaceDoc`,
   * `useImportDoc`). It returns the document to bring in, the one it was
   * given or another, or false to bring in nothing, which the clipboard
   * reports as `refused` and says in the status region. A function that
   * throws refuses too. Text that arrives through `createStream` is the
   * host's own and is not asked about. Absent: everything comes in as
   * read.
   */
  onImport?: OnImport | undefined;
  /**
   * Asked about every document that leaves: a copy or a cut, a copy from
   * a control (`useClipboard`), and what an export dialog hands an
   * exporter. It is given a copy and returns the document to let out, or
   * false to let nothing out: a refused cut deletes nothing. A function
   * that throws refuses too. Absent: everything leaves as it is.
   */
  onExport?: OnExport | undefined;
  /**
   * Asked about every move of nodes and groups a person makes, after the
   * editor's own snapping: each frame of a drag, each press of an arrow
   * key, and `moveBy` run through the store (the inspector's place
   * fields among it). It returns the place to use for the corner of the
   * box round what moves, the editor's own (`question.to`) or another,
   * or false to refuse, which leaves a drag where it last was allowed
   * and a key or `moveBy` doing nothing. The place is taken to whole
   * units. A function that throws, or gives anything else, leaves the
   * editor's own place, with one warning. Resizing, turning, aligning,
   * tidying, auto layout and the moves a kind makes of its own things
   * (a sequence diagram's, a mind map's) are not asked. Absent: every
   * move, at no cost.
   */
  onMove?: OnMove | undefined;
  /**
   * Asked about every resize of nodes and frames a person makes, after
   * the editor's own snapping and least sizes: each frame of a drag of a
   * resize handle, each press of a key that sizes (`resizeBy`), and
   * `resize`, `resizeBy`, `matchSize` and `resizeSelection` run through
   * the store (the inspector's width and height among them). It returns
   * the box to use for each element, the editor's own (`question.to`) or
   * another, or false to refuse, which leaves a drag at the last size
   * allowed and a key or a command doing nothing. Boxes are taken to
   * whole units, at least one unit wide and tall; an element it gives no
   * box for takes the editor's own. A function that throws, or gives
   * anything else, leaves the editor's own boxes, with one warning.
   * Layout, a frame fitted round what it holds, and the sizes a kind
   * gives its own things (a sequence diagram's headers and notes, a mind
   * map's topics) are not asked. Absent: every resize, at no cost.
   */
  onResize?: OnResize | undefined;
}

/** Who a move comes from, as `onMove` is told: `pointer`, a drag;
 *  `keys`, an arrow key; `command`, `moveBy` run through the store. */
export type MoveSource = 'pointer' | 'keys' | 'command';

/** What `onMove` is asked about: one move of nodes and groups. */
export interface MoveQuestion {
  /** Every node and group the move carries: what was asked to move, what
   *  each group holds, and the notes pinned to a moving lifeline. */
  readonly ids: readonly Id[];
  /** The box round what moves, as it is drawn, where the move started:
   *  at the press for a drag, before the press for an arrow key, before
   *  the command for `moveBy`. */
  readonly from: Rect;
  /** The same box where the editor would put it, after its own snapping,
   *  grid and Shift. It has the size of `from`. */
  readonly to: Rect;
  /** Who asks. */
  readonly via: MoveSource;
  /** The document as it was when the move started. */
  readonly doc: DiagramDoc;
}

/** The host's say on where things move; see `EditPolicy.onMove`. It
 *  answers the corner of the box round what moves, or false. */
export type OnMove = (question: MoveQuestion) => Point | false;

/** Who a resize comes from, as `onResize` is told: `pointer`, a drag of a
 *  resize handle; `keys`, a key that sizes; `command`, a resize command
 *  run through the store (the inspector's width and height among them). */
export type ResizeSource = 'pointer' | 'keys' | 'command';

/** Boxes by element id. */
export type BoxesById = Readonly<Record<Id, Rect>>;

/** What `onResize` is asked about: one resize of nodes and frames. Each
 *  box is the element's own, before turning, as the document stores it. */
export interface ResizeQuestion {
  /** The nodes and frames the resize gives a new box, in the order the
   *  command takes them. */
  readonly ids: readonly Id[];
  /** The box each had where the resize started: at the press for a drag,
   *  before the press for a key, before the command otherwise. */
  readonly from: BoxesById;
  /** The box each would have, after the editor's own snapping, grid,
   *  Shift and least sizes. */
  readonly to: BoxesById;
  /** Who asks. */
  readonly via: ResizeSource;
  /** The document as it was when the resize started. */
  readonly doc: DiagramDoc;
}

/** The host's say on how things are sized; see `EditPolicy.onResize`. It
 *  answers a box for each element, or false. */
export type OnResize = (question: ResizeQuestion) => BoxesById | false;

/** Where a document that comes in was read from: `drawsmith`, our own
 *  copy or a document as it is; `json`, a document or a copy as JSON
 *  text; `mermaid`, `drawio`, `plantuml`; or `kind`, text a kind of the
 *  host's read with its own `read`, the kind named in the document's
 *  `kind`. May grow. */
export type ImportFormat =
  | 'drawsmith'
  | 'json'
  | 'mermaid'
  | 'drawio'
  | 'plantuml'
  | 'kind';

/** What `onImport` is asked about. */
export interface ImportEvent {
  /** What came in, as it was read. */
  readonly doc: DiagramDoc;
  /** What it was read from. */
  readonly format: ImportFormat;
  /** What the reader said of it. */
  readonly warnings: readonly {
    readonly code: string;
    readonly message: string;
  }[];
}

/** The host's say on what comes in; see `EditPolicy.onImport`. */
export type OnImport = (event: ImportEvent) => DiagramDoc | false;

/** What `onExport` is asked about. */
export interface ExportEvent {
  /** A copy of what leaves: the copied elements, or what an exporter is
   *  given. */
  readonly doc: DiagramDoc;
  /** Where it goes: `clipboard` for a copy or a cut, else the id of the
   *  exporter it is handed to (`svg`, `mermaid`, a host's own). */
  readonly format: string;
}

/** The host's say on what leaves; see `EditPolicy.onExport`. */
export type OnExport = (event: ExportEvent) => DiagramDoc | false;

/** The policy of a context or a store given none: everything allowed.
 *  @internal */
export const OPEN_POLICY: EditPolicy = Object.freeze({});

/** Each switch of `policy` as it stands. */
export function abilitiesOf(policy: EditPolicy): AbilitiesInForce {
  const ro = policy.readOnly === true;
  const on = (a: Ability) => !ro && policy.abilities?.[a] !== false;
  return {
    move: on('move'),
    resize: on('resize'),
    rotate: on('rotate'),
    connect: on('connect'),
    editText: on('editText'),
    delete: on('delete'),
    readOnly: ro,
  };
}

/** Whether `policy` lets a person do what `ability` names. */
export function policyAllows(policy: EditPolicy, ability: Ability): boolean {
  return policy.readOnly !== true && policy.abilities?.[ability] !== false;
}

/** Whether a command running in `ctx` may do what `ability` names: always
 *  when the context ignores the policy. */
export function allows(ctx: CommandContext, ability: Ability): boolean {
  return ctx.ignorePolicy || policyAllows(ctx.policy, ability);
}

/** Whether two policies say the same. @internal */
export function samePolicy(a: EditPolicy, b: EditPolicy): boolean {
  if ((a.readOnly === true) !== (b.readOnly === true)) return false;
  if (a.canConnect !== b.canConnect) return false;
  if (a.onImport !== b.onImport || a.onExport !== b.onExport) return false;
  if (a.onMove !== b.onMove || a.onResize !== b.onResize) return false;
  return ABILITIES.every(
    k => (a.abilities?.[k] !== false) === (b.abilities?.[k] !== false)
  );
}

const WARNED = new WeakSet<CanConnect>();

/**
 * Asks `canConnect` about `question`: true for yes, else the reason
 * (empty when none was given). A function that throws is taken as yes,
 * with one warning on the console for that function.
 * @internal
 */
export function askCanConnect(
  canConnect: CanConnect,
  question: CanConnectQuestion
): true | string {
  let answer: Answer;
  try {
    answer = canConnect(question);
  } catch (error) {
    if (!WARNED.has(canConnect)) {
      WARNED.add(canConnect);
      (
        globalThis as {
          console?: { warn?: (text: string, error: unknown) => void };
        }
      ).console?.warn?.('drawsmith: canConnect threw; taken as yes.', error);
    }
    return true;
  }
  if (answer === true || (typeof answer === 'object' && answer?.allowed))
    return true;
  return (typeof answer === 'object' && answer?.reason) || '';
}

const WARNED_MOVE = new WeakSet<OnMove>();

/** One warning on the console for each `onMove` that misbehaves. */
function warnMove(onMove: OnMove, text: string, error?: unknown): void {
  if (WARNED_MOVE.has(onMove)) return;
  WARNED_MOVE.add(onMove);
  (
    globalThis as {
      console?: { warn?: (...args: unknown[]) => void };
    }
  ).console?.warn?.(
    `drawsmith: ${text}; the editor's own place is used.`,
    ...(error === undefined ? [] : [error])
  );
}

/**
 * Asks `onMove` about `question`: the place to use for the corner of the
 * box round what moves, or false when it refuses. A function that throws,
 * or answers anything but false or a place of two finite numbers, gives
 * the editor's own place, with one warning on the console for that
 * function.
 * @internal
 */
export function askOnMove(
  onMove: OnMove,
  question: MoveQuestion
): Point | false {
  const own = { x: question.to.x, y: question.to.y };
  let answer: unknown;
  try {
    answer = onMove(question);
  } catch (error) {
    warnMove(onMove, 'onMove threw', error);
    return own;
  }
  if (answer === false) return false;
  const p = answer as { x?: unknown; y?: unknown } | null;
  if (
    typeof p === 'object' &&
    p !== null &&
    typeof p.x === 'number' &&
    typeof p.y === 'number' &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y)
  )
    return { x: p.x, y: p.y };
  warnMove(onMove, 'onMove gave neither a place nor false');
  return own;
}

const WARNED_RESIZE = new WeakSet<OnResize>();

/** One warning on the console for each `onResize` that misbehaves. */
function warnResize(onResize: OnResize, text: string, error?: unknown): void {
  if (WARNED_RESIZE.has(onResize)) return;
  WARNED_RESIZE.add(onResize);
  (
    globalThis as {
      console?: { warn?: (...args: unknown[]) => void };
    }
  ).console?.warn?.(
    `drawsmith: ${text}; the editor's own sizes are used.`,
    ...(error === undefined ? [] : [error])
  );
}

/** `v` as a box in whole units, at least one unit wide and tall, or
 *  undefined when it is no box of four finite numbers. */
function wholeRect(v: unknown): Rect | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { x, y, w, h } = v as Record<string, unknown>;
  const n = [x, y, w, h];
  if (!n.every(k => typeof k === 'number' && Number.isFinite(k)))
    return undefined;
  return {
    x: Math.round(x as number),
    y: Math.round(y as number),
    w: Math.max(1, Math.round(w as number)),
    h: Math.max(1, Math.round(h as number)),
  };
}

/** Whether boxes `a` and `b` are the same. */
function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * Asks `onResize` about `question`: the box to use for each element whose
 * box the answer changes, empty when it takes the editor's own for every
 * one, or false when it refuses. A box answered is taken to whole units,
 * at least one unit wide and tall; an element it gives no box for, or a
 * box it gives that is the editor's own, is left out. A function that
 * throws, or answers anything but false or an object, gives the editor's
 * own, with one warning on the console for that function; so does a box
 * that is not four finite numbers, for that element.
 * @internal
 */
export function askOnResize(
  onResize: OnResize,
  question: ResizeQuestion
): Record<Id, Rect> | false {
  let answer: unknown;
  try {
    answer = onResize(question);
  } catch (error) {
    warnResize(onResize, 'onResize threw', error);
    return {};
  }
  if (answer === false) return false;
  if (typeof answer !== 'object' || answer === null) {
    warnResize(onResize, 'onResize gave neither boxes nor false');
    return {};
  }
  const given = answer as Record<string, unknown>;
  const out: Record<Id, Rect> = {};
  for (const id of question.ids) {
    const own = question.to[id];
    if (!own || !Object.hasOwn(given, id)) continue;
    const raw = given[id] as Partial<Rect> | null;
    // The editor's own box, as given back, is kept as it is, even where
    // a turned node's place is off whole units.
    if (
      typeof raw === 'object' &&
      raw !== null &&
      raw.x === own.x &&
      raw.y === own.y &&
      raw.w === own.w &&
      raw.h === own.h
    )
      continue;
    const box = wholeRect(raw);
    if (!box) {
      warnResize(onResize, `onResize gave no box for ${id}`);
      continue;
    }
    if (!sameRect(box, own)) out[id] = box;
  }
  return out;
}
