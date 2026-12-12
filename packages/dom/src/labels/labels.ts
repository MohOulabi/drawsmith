// Every string the editor says, in one dictionary a host can replace. It
// has no framework, because the session reads it as well as the canvas
// and the hooks. Strings that hold a count are functions, so a language
// whose plurals have more forms than English writes each one: Arabic has
// six, which `Intl.PluralRules('ar')` tells apart.

import { type DiagramGroup, type Kind, kindLabel } from '@drawsmith/core';
import type { StepName } from '@drawsmith/core/edit';
import type { MergeRefusal } from '@drawsmith/core/routing/edit';

/** How many of each kind of element, for strings that count them. A
 *  drawn frame counts as a frame and a group that is not drawn as a
 *  group. */
export interface ElementCounts {
  readonly nodes: number;
  readonly edges: number;
  readonly groups: number;
  readonly frames: number;
}

/** What a copy, cut or paste did, as the clipboard tells it. */
export interface ClipboardSummary extends ElementCounts {
  readonly operation: 'copy' | 'cut' | 'paste';
  /** `refused`: the host's `onImport` or `onExport` said no, or the
   *  store's `canChange` refused the paste or the cut. */
  readonly status: 'ok' | 'unsupported' | 'too-large' | 'error' | 'refused';
  /** For `unsupported`, the Mermaid keyword; for `error`, why. */
  readonly detail?: string | undefined;
}

/** The commands registered out of the box, by name. */
export type BuiltinCommandName =
  | 'addChild'
  | 'addConnectedNode'
  | 'addMessage'
  | 'addNode'
  | 'addRow'
  | 'addSibling'
  | 'addWaypoint'
  | 'align'
  | 'autoLayout'
  | 'autoLayoutSelection'
  | 'bringForward'
  | 'bringToFront'
  | 'clearWaypoints'
  | 'connect'
  | 'connectSelected'
  | 'deleteElements'
  | 'distribute'
  | 'duplicate'
  | 'frameSelection'
  | 'group'
  | 'indent'
  | 'insertTemplate'
  | 'matchSize'
  | 'moveBy'
  | 'moveGroup'
  | 'moveLane'
  | 'moveLifeline'
  | 'moveRow'
  | 'moveMessage'
  | 'reorderByOne'
  | 'moveSibling'
  | 'moveUnder'
  | 'moveWaypoint'
  | 'outdent'
  | 'paste'
  | 'patch'
  | 'reconnect'
  | 'relabel'
  | 'removeRow'
  | 'removeWaypoint'
  | 'relabelGroup'
  | 'reorderElement'
  | 'resize'
  | 'resizeBy'
  | 'rotate'
  | 'flip'
  | 'resizeSelection'
  | 'reverseEdge'
  | 'mergeEnds'
  | 'separateEnds'
  | 'sendBackward'
  | 'sendToBack'
  | 'setBackdrop'
  | 'setBackground'
  | 'setCollapsed'
  | 'setDirection'
  | 'setDocIcon'
  | 'setFrame'
  | 'setGrid'
  | 'setGridSize'
  | 'setGroup'
  | 'setHidden'
  | 'setLabelAt'
  | 'setLayout'
  | 'setLocked'
  | 'setRow'
  | 'setStack'
  | 'setWaypoints'
  | 'styleSelection'
  | 'tidy'
  | 'tidySelection'
  | 'toggleGrid'
  | 'ungroup'
  | 'addActivation'
  | 'moveActivation'
  | 'resizeActivation'
  | 'addNote'
  | 'moveNote'
  | 'addFragment'
  | 'setFragmentRange'
  | 'moveFragment'
  | 'addSection'
  | 'moveSection'
  | 'removeSection'
  | 'relabelSection'
  | 'spaceLifelines'
  | 'alignLifelineTops'
  | 'setCreatedBy'
  | 'setDestroyedBy'
  | 'tidySequence'
  | 'keepDrawnSpacing';

/** What the label of an undo step is made from, as `stepLabel` reads it
 *  from the step's name. */
export interface StepWords {
  /** How many elements the step acted on (0 for the diagram itself). */
  readonly count: number;
  /** What the first of them was called, on one line; empty when it had no
   *  name or label, or when there were more than two. */
  readonly name: string;
  /** What the second was called: for a new line, the end it goes to. */
  readonly other: string;
  /** The one plain argument the step recorded: a new label, a direction,
   *  whether something was hidden or locked. */
  readonly value: string | number | boolean | null | undefined;
  /** How many bends the step took off lines, as `StepName.bends` says;
   *  0 when none. */
  readonly bends: number;
  /** How many places along sides and of labels it gave back, as
   *  `StepName.places` says; 0 when none. */
  readonly places: number;
}

/** What text that arrived added and kept on the canvas, as the words
 *  said at its end count it. */
type StreamAdded = Readonly<{ nodes: number; edges: number; groups: number }>;

/** The label of a step, from what it recorded. */
export type StepLabel = (step: StepWords) => string;

/** The session's own actions a control can offer: what Undo, Redo,
 *  Select all and Escape do, and `stopStreaming`, which ends the writing
 *  that text arriving into the editor makes, where it is. Delete is the
 *  `deleteElements` command. */
export type SessionActionName =
  | 'undo'
  | 'redo'
  | 'selectAll'
  | 'escape'
  | 'stopStreaming';

/** The session's own actions that only keys and `EditorSession.perform` reach:
 *  growing the selection along its edges, selecting what a frame or a
 *  group holds, copying the style of one element and pasting it onto
 *  others, and moving the selection from element to element. */
export type SessionKeyActionName =
  | 'selectConnected'
  | 'selectReachable'
  | 'selectFollowing'
  | 'copyStyle'
  | 'pasteStyle'
  | 'selectContents'
  | 'fitSelection'
  | 'selectNodes'
  | 'selectEdges'
  | 'nextHandle'
  | WalkActionName;

/** The actions that move the selection from element to element. */
export type WalkActionName =
  | 'selectNext'
  | 'selectPrevious'
  | 'extendNext'
  | 'extendPrevious'
  | 'selectLeft'
  | 'selectRight'
  | 'selectUp'
  | 'selectDown'
  | 'selectInside'
  | 'selectOutside'
  | 'followEdge';

/** The tools the session reads a press with. */
export type ToolName =
  | 'select'
  | 'pan'
  | 'text'
  | 'connect'
  | 'connectMany'
  | 'place';

/**
 * Everything the editor says. A host passes a part of it to `EditorRoot` (or to
 * a `Canvas` outside one) and the rest stays English. Every key is
 * required here, so a full dictionary for another language that misses
 * one does not compile.
 */
export interface Labels {
  /** The canvas's accessible name. */
  readonly canvas: string;
  /** What kind of thing the canvas is, for `aria-roledescription`. */
  readonly canvasRole: string;
  /** A number as this language writes it, which a kind's words are
   *  filled with (`KindContext.number`). */
  number(n: number): string;
  /** The selection in words, said whenever it changes. */
  selection(counts: ElementCounts): string;
  /** The selection in words when it is one group that is not drawn,
   *  given how many elements it holds, so it is said as one thing. */
  groupSelected(members: number): string;
  /** The selection in words when it is one region (a mind map or a
   *  sequence diagram on a free canvas), given what it is called: its
   *  name, or the word for its kind below. */
  regionSelected(name: string): string;
  /** The selection in words when everything selected lies in one
   *  region, given what is selected (one element's name, or the words
   *  `selection` gives for several) and what the region is called (its
   *  name, or the word for its kind below): "Topic one, in Mind map". */
  inRegion(selection: string, region: string): string;
  /** The selection in words when it is one row of a table or a class
   *  box: its place among all the box's rows from 1, how many there are,
   *  and its words, the cells a space apart (empty for an empty row). */
  rowSelected(place: number, rows: number, words: string): string;
  /** The word for a mind map region, on its chip in the overlay and in
   *  the selection's words. */
  readonly mindMapRegion: string;
  /** The word for a sequence diagram region. */
  readonly sequenceRegion: string;
  /** The word for a region a host's layout places. */
  readonly layoutRegion: string;
  /** Said when a group that is not drawn is entered, given how many
   *  elements it holds and what is selected inside it. */
  groupEntered(members: number, selection: string): string;
  /** The name of the field over a node's or an edge's label, given the
   *  element's name. */
  editLabel(name: string): string;
  /** The name of the field over an unlabelled edge, given the names of
   *  its ends. */
  editLineLabel(from: string, to: string): string;
  /** The name of the field over a frame's title. */
  editTitle(name: string): string;
  /** The name of the field over a cell of a table or a class box: the
   *  row's place among all the box's rows from 1, the cell's place in the
   *  row from 1 and how many cells the row has (1 for a class member),
   *  and the box's name. */
  editCell(row: number, cell: number, cells: number, name: string): string;
  /** Said when a field opens, given its name. */
  fieldOpened(name: string): string;
  /** Said when the field over a cell opens, given its name. */
  cellOpened(name: string): string;
  /** Said when a key or a double click would open a cell of a box whose
   *  rows cannot be changed: it is locked, or the editor is read only. */
  readonly cellClosed: string;
  /** Said when a field closes with new text. */
  readonly fieldSaved: string;
  /** Said when a field closes with the text it had. */
  readonly fieldUnchanged: string;
  /** Said when a field is cancelled. */
  readonly fieldCanceled: string;
  /** The name of the small field that asks for a link's address over the
   *  text selected in a text field (Mod+K). */
  readonly fieldLink: string;
  /** Said when the address typed there is not one a diagram keeps. */
  readonly fieldLinkRefused: string;
  /** What a copy, cut or paste did, for a host to say. */
  clipboard(result: ClipboardSummary): string;
  /** Why a paste of Mermaid text gave nothing. */
  readonly pasteNoDiagram: string;
  /** Why laying something out gave nothing, when layout says no more. */
  readonly layoutFailed: string;
  /** Said when a node is added, given its shape's name. */
  added(shape: string): string;
  /** The name of each tool. */
  readonly tools: Readonly<Record<ToolName, string>>;
  /** The name of a shape (`rect`, `custom:server`). */
  shape(name: string): string;
  /** The label of each built-in command, which `commandLabel` returns. */
  readonly commands: Readonly<Record<BuiltinCommandName, string>>;
  /** The name of each of the session's own actions, which `useAction`
   *  returns for those it offers. */
  readonly actions: Readonly<
    Record<SessionActionName | SessionKeyActionName, string>
  >;
  /** The name of an edge with no label or name of its own, given the
   *  names of its ends, as the element list shows it. */
  lineName(from: string, to: string): string;
  /** What the arrange commands are called when their next run takes the
   *  selection across the lines: `sendBackward` and `sendToBack` read
   *  `behind`, `bringForward` and `bringToFront` read `front`. */
  readonly crossing: { readonly behind: string; readonly front: string };
  /** Said when a style is copied, and when there is nothing to copy it
   *  from (the selection is not one element). */
  readonly styleCopied: string;
  readonly styleNotCopied: string;
  /** Said when a selection cannot be laid out where it is without
   *  covering groups it is not part of, so nothing changed. */
  readonly autoLayoutNoRoom: string;
  /** Said when the whole diagram cannot be laid out round its locked
   *  nodes without a group covering what it does not hold, so nothing
   *  changed. */
  readonly autoLayoutLocked: string;
  /** Said when a group is turned into a frame (`frame` true) or a frame
   *  into a group that is not drawn, so a person whose container stops
   *  being drawn hears why. */
  frameChanged(frame: boolean): string;
  /** Said once when a move or a resize took `bends` bends off `lines`
   *  lines, because the line would have turned back at them or the moved
   *  box covers them. Undo gives them back. */
  bendsRemoved(bends: number, lines: number): string;
  /** The label of the undo step each built-in command makes, which a
   *  history list shows. The gestures make the steps of the commands they
   *  run: a drag `moveBy`, a resize `resize`, typing `relabel`, a bend
   *  `setWaypoints`, a placed node `addNode`, a drawn line `connect` or
   *  `reconnect`, a run of arrow keys one `moveBy`. A host command's step
   *  is titled by an entry under its own name when the host gives one,
   *  else by the words of its name. `stream` titles the step of text that
   *  arrives while a person edits: with no `value` while it is still
   *  being written, and with the number of elements it added as `value`
   *  once it has ended. */
  readonly steps: Readonly<Record<BuiltinCommandName | 'stream', StepLabel>>;
  /** The label of a step nothing named, such as plain ops a host applied. */
  readonly stepUnnamed: string;
  /** Said when a connection is dropped where `canConnect`
   *  refuses it, with the host's reason when it gave one. */
  connectionRefused(reason: string | undefined): string;
  /** Said when Merge lines or Separate lines changes nothing, with the
   *  reason's clause from `mergeReasons` when one is known. */
  mergeRefused(reason: string | undefined): string;
  /** Said when something locked is dragged by a move of its diagram
   *  kind, which changes nothing, where the kind has no word `locked` of
   *  its own to say. */
  readonly moveLocked: string;
  /** Said once when the host's `onMove` refuses a move: a drag, an
   *  arrow key, or a place typed in the ready-made editor's inspector. */
  readonly moveRefused: string;
  /** Said once when the host's `onResize` refuses a resize: a drag of a
   *  resize handle, a key that sizes, a resize command run from a key or
   *  a menu, or a size typed in the ready-made editor's inspector. */
  readonly resizeRefused: string;
  /** The words shown near the pointer over a line's end and bend
   *  handles, naming how each is held and how to give it back. */
  readonly hints: HintWords;
  /** Why lines do not merge, or an end cannot be separated: one short
   *  clause for each code, as `hints.samePoint` takes it. */
  readonly mergeReasons: Readonly<Record<MergeRefusal, string>>;
  /** Said when text starts to arrive into the editor. */
  readonly streamStarted: string;
  /** Said when the text that arrived is all there, with what it added. */
  streamComplete(added: StreamAdded): string;
  /** Said when the text that was arriving is stopped where it is, with
   *  what it added. */
  streamStopped(added: StreamAdded): string;
  /** The words of kinds, by the kind's name (`custom:timeline` for a
   *  host's, `mindmap` for the library's mind map, whose word `keysHelp`
   *  is said once when a mind map's canvas first takes the keyboard):
   *  its name in words and its own words (`Kind.words`) in the editor's
   *  language, which the menu, the inspector, the tool rail, the history,
   *  the dialogs and the region's chip show. A kind given to the editor
   *  has its own label and words wherever this gives none. */
  readonly kinds: Readonly<Record<string, KindLabels>>;
}

/** A kind's words in one language, as `labels.kinds` holds them. */
export interface KindLabels {
  /** Its name in words (`Kind.label`). */
  readonly label?: string;
  /** Its own words, by the keys of `Kind.words`. */
  readonly words?: Readonly<Record<string, string>>;
}

/** What the hint near the pointer says over a selected line's handles:
 *  how an end is held, how many bends a person set, and the way back to
 *  automatic beside each. */
export interface HintWords {
  /** The name of each side, as the other strings take it. */
  readonly sides: Readonly<Record<'top' | 'right' | 'bottom' | 'left', string>>;
  /** An end the router places. */
  readonly automatic: string;
  /** An end on a side, given the side's name. */
  onSide(side: string): string;
  /** An end fixed at a place along a side, given the place as a whole
   *  percentage and the side's name. */
  fixed(percent: number, side: string): string;
  /** An end at a port its shape names, given the port's name. */
  port(name: string): string;
  /** How an end on a side or at a port goes back to automatic. */
  readonly sideBack: string;
  /** How a fixed end's place goes back to the middle of its side. */
  readonly fixedBack: string;
  /** How many bends a person set on the line. */
  bends(count: number): string;
  /** How bends go back to the router. */
  readonly bendsBack: string;
  /** The angle a node is turned to while its rotate handle is dragged,
   *  in whole degrees from 0 to 359: "45°". */
  angle(degrees: number): string;
  /** Over the end of other lines that a dragged end will merge with,
   *  given how many lines it will run in with: "Merges with 2 lines". */
  mergesWith(count: number): string;
  /** Over the end of other lines that a dragged end lands on without
   *  merging, given the reason's clause when one is known: "Same point.
   *  Not merged: the dash differs." */
  samePoint(reason: string | undefined): string;
}

/** A part of a dictionary, as `EditorRoot` and `Canvas` take it. */
export type LabelsInput = Partial<
  Omit<Labels, 'tools' | 'commands' | 'actions' | 'steps' | 'hints' | 'kinds'>
> & {
  /** The words of a host's kinds, by the kind's name; each kind's words
   *  are merged key by key over those already there. */
  readonly kinds?: Readonly<Record<string, KindLabels>>;
  readonly hints?: Partial<Labels['hints']>;
  readonly tools?: Partial<Labels['tools']>;
  readonly commands?: Partial<Labels['commands']>;
  readonly actions?: Partial<Labels['actions']>;
  /** Step labels by command name: built-in ones, and a host's own. */
  readonly steps?: Readonly<Record<string, StepLabel>>;
};

function many(n: number, one: string, more: string): string {
  return `${n} ${n === 1 ? one : more}`;
}

/** "14 elements added: 9 shapes and 5 lines.", with the parts only
 *  when `parts` is not false. */
function added(a: StreamAdded, parts = true): string {
  const n = a.nodes + a.edges + a.groups;
  if (n === 0) return 'Nothing was added.';
  const out: string[] = [];
  if (a.nodes) out.push(many(a.nodes, 'shape', 'shapes'));
  if (a.edges) out.push(many(a.edges, 'line', 'lines'));
  if (a.groups) out.push(many(a.groups, 'group', 'groups'));
  const last = out.pop() ?? '';
  const list = out.length ? `${out.join(', ')} and ${last}` : last;
  const head = `${many(n, 'element', 'elements')} added`;
  return parts ? `${head}: ${list}.` : `${head}.`;
}

/** "2 nodes and 1 edge", or empty for nothing. */
function counted(c: ElementCounts): string {
  const parts: string[] = [];
  if (c.nodes) parts.push(many(c.nodes, 'node', 'nodes'));
  if (c.edges) parts.push(many(c.edges, 'edge', 'edges'));
  if (c.groups) parts.push(many(c.groups, 'group', 'groups'));
  if (c.frames) parts.push(many(c.frames, 'frame', 'frames'));
  const last = parts.pop() ?? '';
  return parts.length ? `${parts.join(', ')} and ${last}` : last;
}

/** Words from a name: `custom:` dropped, split at capitals and marks,
 *  the first capitalised (`deleteElements` reads `Delete elements`). */
export function wordsOf(name: string): string {
  const text = name
    .replace(/^custom:/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s\-_.:/]+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One element by its name, else a count of them. */
function els(w: StepWords): string {
  return w.count === 1 && w.name
    ? w.name
    : many(w.count, 'element', 'elements');
}

/** An Auto layout step's words, with what it gave back when anything:
 *  "Laid out the diagram: 3 bends and 1 place given back". */
function givenBack(done: string, w: StepWords): string {
  const parts: string[] = [];
  if (w.bends) parts.push(many(w.bends, 'bend', 'bends'));
  if (w.places) parts.push(many(w.places, 'place', 'places'));
  return parts.length ? `${done}: ${parts.join(' and ')} given back` : done;
}

/** A name, else words for a thing of that kind. */
function or(name: string, fallback: string): string {
  return name || fallback;
}

const DIRECTIONS: Readonly<Record<string, string>> = {
  TB: 'top to bottom',
  BT: 'bottom to top',
  LR: 'left to right',
  RL: 'right to left',
};

const SHAPE_NAMES: Readonly<Record<string, string>> = {
  rect: 'Rectangle',
  round: 'Rounded rectangle',
  multiDoc: 'Documents',
  arrowBi: 'Double arrow',
  or: 'Or junction',
};

/** The editor's own English. */
export const DEFAULT_LABELS: Labels = {
  canvas: 'Diagram editor',
  canvasRole: 'diagram editor',
  number: n => String(n),
  selection: c => {
    const text = counted(c);
    return text ? `${text} selected` : 'Nothing selected';
  },
  groupSelected: n => `Group of ${many(n, 'element', 'elements')} selected`,
  regionSelected: name => `${name} selected`,
  inRegion: (selection, region) => `${selection}, in ${region}`,
  rowSelected: (place, rows, words) =>
    `Row ${place} of ${rows} selected${words ? `: ${words}` : ', empty'}`,
  mindMapRegion: 'Mind map',
  sequenceRegion: 'Sequence',
  layoutRegion: 'Layout',
  groupEntered: (n, selection) =>
    `Inside a group of ${many(n, 'element', 'elements')}: ${selection}`,
  editLabel: name => `Edit label of ${name}`,
  editLineLabel: (from, to) => `Edit label of the line from ${from} to ${to}`,
  editTitle: name => `Edit title of ${name}`,
  editCell: (row, cell, cells, name) =>
    cells > 1
      ? `Edit cell ${cell} of row ${row} of ${name}`
      : `Edit row ${row} of ${name}`,
  fieldOpened: name =>
    `${name}: Enter saves, Shift+Enter adds a line, Escape cancels.`,
  cellOpened: name =>
    `${name}: Enter saves, Tab goes to the next cell, Escape cancels.`,
  cellClosed: 'Locked or read only, so its rows cannot be typed in.',
  fieldSaved: 'Saved.',
  fieldUnchanged: 'Nothing changed.',
  fieldCanceled: 'Editing cancelled.',
  fieldLink: 'Link address',
  fieldLinkRefused:
    'Not a link a diagram keeps: use http, https or mailto, or a path.',
  clipboard: r => {
    if (r.status === 'too-large') return 'Too much text to paste.';
    if (r.status === 'unsupported')
      return `${r.detail ?? 'This'} diagrams cannot be pasted yet.`;
    if (r.status === 'error')
      return `Nothing was pasted${r.detail ? `: ${r.detail}` : '.'}`;
    const done = { copy: 'copied', cut: 'cut', paste: 'pasted' }[r.operation];
    if (r.status === 'refused') return `Nothing was ${done}.`;
    const what = counted(r) || 'nothing';
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} ${done}.`;
  },
  pasteNoDiagram: 'No diagram.',
  layoutFailed: 'The diagram could not be laid out.',
  added: shape => `${shape} added.`,
  tools: {
    select: 'Select',
    pan: 'Pan',
    text: 'Text',
    connect: 'Connect',
    connectMany: 'Connect many',
    place: 'Add',
  },
  shape: name => SHAPE_NAMES[name] ?? wordsOf(name),
  commands: {
    addChild: 'Add child',
    addConnectedNode: 'Add connected node',
    addMessage: 'Add message',
    addNode: 'Add node',
    addRow: 'Add row',
    addSibling: 'Add sibling',
    addWaypoint: 'Add bend',
    align: 'Align',
    autoLayout: 'Auto layout',
    autoLayoutSelection: 'Auto layout selection',
    bringForward: 'Bring forward one step',
    bringToFront: 'Bring all the way to front',
    clearWaypoints: 'Clear bends',
    connect: 'Connect',
    connectSelected: 'Connect selected',
    deleteElements: 'Delete',
    distribute: 'Distribute',
    duplicate: 'Duplicate',
    frameSelection: 'Frame selection',
    group: 'Group',
    indent: 'Move under the one before',
    insertTemplate: 'Insert template',
    matchSize: 'Match size',
    moveBy: 'Move',
    moveGroup: 'Move to group',
    moveLane: 'Move lane',
    moveLifeline: 'Move lifeline',
    moveMessage: 'Move message in time',
    reorderByOne: 'Reorder by one place',
    moveRow: 'Move row',
    moveSibling: 'Move among siblings',
    moveUnder: 'Move under another node',
    moveWaypoint: 'Move bend',
    outdent: 'Move up a level',
    paste: 'Paste',
    patch: 'Change',
    reconnect: 'Reconnect',
    relabel: 'Rename',
    removeRow: 'Delete row',
    removeWaypoint: 'Remove bend',
    relabelGroup: 'Rename group',
    reorderElement: 'Reorder element',
    resize: 'Resize',
    resizeBy: 'Grow or shrink',
    rotate: 'Rotate',
    flip: 'Flip',
    resizeSelection: 'Resize together',
    reverseEdge: 'Reverse line',
    mergeEnds: 'Merge lines',
    separateEnds: 'Separate lines',
    sendBackward: 'Send backward one step',
    sendToBack: 'Send all the way to back',
    setBackdrop: 'Send behind lines or bring in front',
    setBackground: 'Set background',
    setCollapsed: 'Collapse or expand',
    setDirection: 'Set direction',
    setDocIcon: 'Set icon',
    setFrame: 'Draw as a frame or not',
    setGrid: 'Set grid',
    setGridSize: 'Set grid size',
    setGroup: 'Set group',
    setHidden: 'Hide or show',
    setLabelAt: 'Place label',
    setLayout: 'Set layout',
    setLocked: 'Lock or unlock',
    setRow: 'Edit row',
    setStack: 'Stack or stop stacking',
    setWaypoints: 'Set bends',
    styleSelection: 'Style',
    tidy: 'Tidy up',
    tidySelection: 'Tidy up selection',
    toggleGrid: 'Show or hide grid',
    ungroup: 'Ungroup',
    addActivation: 'Add activation bar',
    addFragment: 'Wrap in a fragment',
    addNote: 'Add note',
    addSection: 'Add section',
    alignLifelineTops: 'Align lifeline tops',
    moveActivation: 'Move activation bar',
    moveFragment: 'Move fragment',
    moveNote: 'Move note',
    moveSection: 'Move section',
    relabelSection: 'Rename section',
    removeSection: 'Remove section',
    resizeActivation: 'Resize activation bar',
    setCreatedBy: 'Set where a lifeline starts',
    setDestroyedBy: 'Set where a lifeline ends',
    setFragmentRange: 'Change what a fragment holds',
    spaceLifelines: 'Space lifelines evenly',
    tidySequence: 'Tidy up sequence diagram',
    keepDrawnSpacing: 'Keep the spacing as drawn',
  },
  actions: {
    undo: 'Undo',
    redo: 'Redo',
    selectAll: 'Select all',
    escape: 'Clear selection',
    stopStreaming: 'Stop writing',
    selectConnected: 'Select connected',
    selectReachable: 'Select all connected',
    selectFollowing: 'Select this and what follows',
    copyStyle: 'Copy style',
    pasteStyle: 'Paste style',
    selectContents: 'Select contents',
    fitSelection: 'Zoom to selection',
    selectNodes: 'Select only nodes',
    selectEdges: 'Select only lines',
    nextHandle: 'Go to the next handle',
    selectNext: 'Select next',
    selectPrevious: 'Select previous',
    extendNext: 'Add next to selection',
    extendPrevious: 'Add previous to selection',
    selectLeft: 'Select to the left',
    selectRight: 'Select to the right',
    selectUp: 'Select above',
    selectDown: 'Select below',
    selectInside: 'Select inside',
    selectOutside: 'Select outside',
    followEdge: 'Follow edge',
  },
  lineName: (from, to) => `${from} to ${to}`,
  crossing: {
    behind: 'Send behind lines',
    front: 'Bring in front of lines',
  },
  styleCopied: 'Style copied.',
  styleNotCopied: 'Select one element to copy its style.',
  autoLayoutNoRoom: 'No room to lay the selection out here.',
  autoLayoutLocked:
    'No room to lay the diagram out round its locked nodes without one group covering another.',
  frameChanged: frame =>
    frame ? 'Now a frame' : 'Now a group: nothing is drawn round it',
  bendsRemoved: (bends, lines) =>
    `${many(bends, 'bend', 'bends')} removed from ${lines === 1 ? 'a line' : `${lines} lines`}`,
  steps: {
    stream: w =>
      typeof w.value === 'number'
        ? `Wrote ${many(w.value, 'element', 'elements')}`
        : 'Writing…',
    addChild: w =>
      w.count ? `Added a child to ${or(w.name, 'a node')}` : 'Added a node',
    addSibling: w => `Added a node after ${or(w.name, 'a node')}`,
    indent: w => `Moved ${els(w)} under the one before`,
    moveSibling: w =>
      `Moved ${els(w)} ${w.value === 'before' ? 'earlier' : 'later'} among its siblings`,
    moveUnder: w =>
      `Moved ${or(w.name, 'a node')} under ${or(w.other, 'a node')}`,
    outdent: w => `Moved ${els(w)} up a level`,
    addConnectedNode: w => `Added a node connected to ${or(w.name, 'a node')}`,
    addMessage: w =>
      `Added a message from ${or(w.name, 'a lifeline')} to ${or(w.other, 'a lifeline')}`,
    addNode: w => `Added ${or(w.name, 'a node')}`,
    addRow: w => `Added a row to ${or(w.name, 'a box')}`,
    addWaypoint: () => 'Added a bend',
    align: w => `Aligned ${els(w)}`,
    autoLayout: w => givenBack('Laid out the diagram', w),
    autoLayoutSelection: w => givenBack(`Laid out ${els(w)}`, w),
    bringForward: w =>
      w.value === false
        ? `Brought ${els(w)} in front of the lines`
        : `Brought ${els(w)} forward`,
    bringToFront: w =>
      w.value === false
        ? `Brought ${els(w)} in front of the lines`
        : `Brought ${els(w)} to the front`,
    clearWaypoints: w => `Cleared the bends of ${els(w)}`,
    connect: w =>
      `Connected ${or(w.name, 'a node')} to ${or(w.other, 'a node')}`,
    connectSelected: w =>
      `Connected ${or(w.name, 'a node')} to ${or(w.other, 'a node')}`,
    deleteElements: w => `Deleted ${els(w)}`,
    distribute: w => `Spaced ${els(w)} evenly`,
    duplicate: w => `Duplicated ${els(w)}`,
    frameSelection: w => (w.count > 1 ? `Framed ${els(w)}` : 'Added a frame'),
    group: w => (w.count > 1 ? `Grouped ${els(w)}` : 'Made a group'),
    insertTemplate: () => 'Inserted a template',
    matchSize: w => `Matched the size of ${els(w)}`,
    moveBy: w => `Moved ${els(w)}`,
    moveGroup: w => `Moved ${els(w)} in the list`,
    moveLane: w =>
      `Moved ${or(w.name, 'a lane')} to another place among the lanes`,
    moveLifeline: w =>
      w.value === 'joined'
        ? `Moved ${or(w.name, 'a lifeline')} into ${or(w.other, 'a frame')}`
        : w.value === 'left'
          ? `Moved ${or(w.name, 'a lifeline')} out of ${or(w.other, 'a frame')}`
          : w.count > 1
            ? `Moved ${els(w)}`
            : w.value === 'kept'
              ? `Moved ${or(w.name, 'a lifeline')}`
              : `Moved ${or(w.name, 'a lifeline')} to another place`,
    moveRow: w =>
      w.value === 'before'
        ? `Moved a row of ${or(w.name, 'a box')} up`
        : w.value === 'after'
          ? `Moved a row of ${or(w.name, 'a box')} down`
          : `Moved a row of ${or(w.name, 'a box')}`,
    moveMessage: w =>
      w.count > 1
        ? `Moved ${els(w)}`
        : w.value === 'kept'
          ? `Moved ${or(w.name, 'a message')}`
          : `Moved ${or(w.name, 'a message')} to another place in time`,
    reorderByOne: w => `Moved ${els(w)} ${w.value === 'up' ? 'up' : 'down'}`,
    moveWaypoint: () => 'Moved a bend',
    paste: w => `Pasted ${els(w)}`,
    patch: w => `Changed ${els(w)}`,
    reconnect: w =>
      w.value === 'along'
        ? `Moved an end of ${or(w.name, 'a line')} along its side`
        : `Reconnected ${or(w.name, 'a line')}`,
    relabel: w => (w.value ? `Renamed ${w.value}` : `Cleared ${els(w)}`),
    removeRow: w => `Deleted a row from ${or(w.name, 'a box')}`,
    removeWaypoint: () => 'Removed a bend',
    relabelGroup: w =>
      w.value ? `Renamed ${w.value}` : `Cleared the title of ${els(w)}`,
    reorderElement: w => `Reordered ${els(w)}`,
    resize: w =>
      w.value === undefined
        ? `Resized ${els(w)}`
        : `Resized ${or(w.name, 'a lifeline')}'s tail`,
    resizeBy: w => `Resized ${els(w)}`,
    rotate: w => `Rotated ${els(w)}`,
    flip: w => `Flipped ${els(w)}`,
    resizeSelection: w => `Resized ${els(w)}`,
    reverseEdge: w => `Reversed ${els(w)}`,
    mergeEnds: w => `Merged ${many(w.count, 'line', 'lines')} into one`,
    separateEnds: w => `Separated ${many(w.count, 'line', 'lines')}`,
    sendBackward: w =>
      w.value === true
        ? `Sent ${els(w)} behind the lines`
        : `Sent ${els(w)} backward`,
    sendToBack: w =>
      w.value === true
        ? `Sent ${els(w)} behind the lines`
        : `Sent ${els(w)} to the back`,
    setBackdrop: w =>
      w.value
        ? `Sent ${els(w)} behind the lines`
        : `Brought ${els(w)} in front of the lines`,
    setBackground: () => 'Changed the background',
    setCollapsed: w => `${w.value ? 'Collapsed' : 'Expanded'} ${els(w)}`,
    setDirection: w =>
      `Set the direction to ${DIRECTIONS[String(w.value)] ?? w.value}`,
    setDocIcon: w => `Changed the icon of ${els(w)}`,
    setFrame: w =>
      w.value
        ? `Drew ${els(w)} as a frame`
        : `Made ${els(w)} a group that is not drawn`,
    setGrid: w => (w.value === 'none' ? 'Hid the grid' : 'Showed the grid'),
    setGridSize: w => `Set the grid to ${w.value}`,
    setGroup: w =>
      w.value === 'reordered'
        ? `Reordered ${els(w)}`
        : `Changed the frame of ${els(w)}`,
    setHidden: w => `${w.value ? 'Hid' : 'Showed'} ${els(w)}`,
    setLabelAt: w =>
      w.value === null
        ? `Gave the label of ${or(w.name, 'a line')} back`
        : `Placed the label of ${or(w.name, 'a line')}`,
    setLayout: () => 'Changed the layout',
    setLocked: w => `${w.value ? 'Locked' : 'Unlocked'} ${els(w)}`,
    setRow: w => `Edited a row of ${or(w.name, 'a box')}`,
    setStack: w =>
      w.value === null
        ? `Stopped ${els(w)} stacking`
        : w.value === 'across'
          ? `Stacked ${els(w)} across`
          : w.value === 'down'
            ? `Stacked ${els(w)} down`
            : `Changed the gap in ${els(w)}`,
    setWaypoints: w => `Bent ${or(w.name, 'a line')}`,
    styleSelection: w => `Restyled ${els(w)}`,
    tidy: () => 'Tidied up the diagram',
    tidySelection: w => `Tidied up ${els(w)}`,
    toggleGrid: () => 'Turned the grid on or off',
    ungroup: w => `Ungrouped ${els(w)}, keeping what it held`,
    addActivation: () => 'Added an activation bar',
    moveActivation: () => 'Moved an activation bar',
    resizeActivation: () => 'Resized an activation bar',
    addNote: () => 'Added a note',
    moveNote: w => `Moved ${or(w.name, 'a note')}`,
    addFragment: w => `Wrapped ${els(w)} in a fragment`,
    setFragmentRange: w => `Changed what ${or(w.name, 'a fragment')} holds`,
    moveFragment: w => `Moved ${or(w.name, 'a fragment')}`,
    addSection: w => `Added a section to ${or(w.name, 'a fragment')}`,
    moveSection: w => `Moved a section of ${or(w.name, 'a fragment')}`,
    removeSection: w => `Removed a section from ${or(w.name, 'a fragment')}`,
    relabelSection: w => `Renamed a section of ${or(w.name, 'a fragment')}`,
    spaceLifelines: w => `Spaced ${els(w)} evenly`,
    alignLifelineTops: w => `Aligned the tops of ${els(w)}`,
    setCreatedBy: w => `Changed where ${or(w.name, 'a lifeline')} starts`,
    setDestroyedBy: w => `Changed where ${or(w.name, 'a lifeline')} ends`,
    tidySequence: () => 'Tidied up the sequence diagram',
    keepDrawnSpacing: () => 'Kept the sequence diagram spaced as drawn',
  },
  stepUnnamed: 'Edited',
  streamStarted: 'The diagram is being written.',
  streamComplete: a => `Diagram complete. ${added(a)}`,
  streamStopped: a => `Writing stopped. ${added(a, false)}`,
  moveLocked: 'Locked, so nothing moved.',
  moveRefused: 'That place is not allowed here.',
  resizeRefused: 'That size is not allowed here.',
  connectionRefused: reason =>
    reason ? `Not connected: ${reason}` : 'Not connected.',
  mergeRefused: reason => (reason ? `Not merged: ${reason}.` : 'Not merged.'),
  hints: {
    sides: { top: 'top', right: 'right', bottom: 'bottom', left: 'left' },
    automatic: 'Automatic',
    onSide: side => `On the ${side} side`,
    fixed: (percent, side) => `Fixed at ${percent}% of the ${side} side`,
    port: name => `At the port ${name}`,
    sideBack: 'drop on the node to make it automatic',
    fixedBack: 'drag to the middle mark to give the place back',
    bends: n => `${many(n, 'bend', 'bends')} set by hand`,
    bendsBack: 'Clear bends gives them back',
    angle: degrees => `${degrees}°`,
    mergesWith: n => `Merges with ${many(n, 'line', 'lines')}`,
    samePoint: reason =>
      reason ? `Same point. Not merged: ${reason}.` : 'Same point. Not merged.',
  },
  mergeReasons: {
    off: 'connecting is off',
    'one-line': 'only one line is given',
    'no-shared-node': 'the lines share no box',
    locked: 'the line is locked',
    'no-side': 'there is no side to merge on',
    mark: 'the arrowheads differ',
    dash: 'the dash differs',
    width: 'the width differs',
    routing: 'the lines are drawn differently',
    'end-label': 'the end has a label',
    layout: 'the layout draws these lines itself',
    'not-merged': 'the end is not merged',
    'named-port': 'the end is on a named point of its shape',
    'by-itself': 'these lines merge by themselves',
  },
  kinds: {},
};

/**
 * The label a person reads for an undo step: the words the caller gave
 * it, else the dictionary's title for its command, else the words of the
 * command's name, else `stepUnnamed`.
 */
export function stepLabel(
  step: StepName,
  labels: Labels = DEFAULT_LABELS
): string {
  if (step.label) return step.label;
  const command = step.command;
  if (!command) return labels.stepUnnamed;
  const label = (labels.steps as Readonly<Record<string, StepLabel>>)[command];
  if (!label) return kindCommandWord(labels, command) ?? wordsOf(command);
  const names = step.names ?? [];
  const line = (n: string | undefined) => (n ?? '').replace(/\s+/g, ' ').trim();
  return label({
    count: step.ids?.length ?? 0,
    name: line(names[0]),
    other: line(names[1]),
    value: step.value,
    bends: step.bends ?? 0,
    places: step.places ?? 0,
  });
}

/** A part of a dictionary over another, the defaults unless given. */
export function mergeLabels(
  input: LabelsInput | undefined,
  base: Labels = DEFAULT_LABELS
): Labels {
  if (!input) return base;
  return {
    ...base,
    ...input,
    tools: { ...base.tools, ...input.tools },
    commands: { ...base.commands, ...input.commands },
    actions: { ...base.actions, ...input.actions },
    steps: { ...base.steps, ...input.steps },
    hints: { ...base.hints, ...input.hints },
    kinds: input.kinds ? laidOver(base.kinds, input.kinds) : base.kinds,
  } as Labels;
}

/** The words of `over` laid on `base`, kind by kind and word by word. */
function laidOver(
  base: Labels['kinds'],
  over: Labels['kinds']
): Labels['kinds'] {
  const out: Record<string, KindLabels> = { ...base };
  for (const [name, given] of Object.entries(over)) {
    const was = out[name];
    out[name] = {
      ...was,
      ...given,
      ...(was?.words || given?.words
        ? { words: { ...was?.words, ...given?.words } }
        : {}),
    };
  }
  return out;
}

/** The dictionaries already given their kinds' own words, by kinds list. */
const WITH_KINDS = new WeakMap<Labels, WeakMap<object, Labels>>();

/**
 * `labels` with the label and the words each of `kinds` brings, under
 * those `labels` already holds for it: the words the editor shows of a
 * kind, the host's translation first. A host's own shape a kind offers as
 * one of its nodes is named by the kind's word for that node, so the
 * element list, the inspector and what is said when one is added call a
 * step by its type. The same dictionary for the same two arguments.
 */
export function withKinds(
  labels: Labels,
  kinds: readonly Kind[] | undefined
): Labels {
  if (!Array.isArray(kinds) || kinds.length === 0) return labels;
  let byKinds = WITH_KINDS.get(labels);
  if (!byKinds) {
    byKinds = new WeakMap();
    WITH_KINDS.set(labels, byKinds);
  }
  const known = byKinds.get(kinds);
  if (known) return known;
  const own: Record<string, KindLabels> = {};
  for (const kind of kinds)
    if (typeof kind?.name === 'string')
      own[kind.name] = {
        label: kindLabel(kind),
        ...(kind.words ? { words: kind.words } : {}),
      };
  // Each host shape a kind offers as a node, with the kind and the type.
  const nodes = new Map<string, readonly [string, string]>();
  for (const kind of kinds)
    for (const [type, node] of Object.entries(
      (kind?.nodes ?? {}) as Readonly<Record<string, { shape?: unknown }>>
    )) {
      const shape = node?.shape;
      if (
        typeof kind.name === 'string' &&
        typeof shape === 'string' &&
        shape.startsWith('custom:') &&
        !nodes.has(shape)
      )
        nodes.set(shape, [kind.name, type]);
    }
  const out: Labels = { ...labels, kinds: laidOver(own, labels.kinds) };
  if (nodes.size > 0)
    out.shape = name => {
      const node = nodes.get(name);
      return (node && kindWord(out, node[0], node[1])) ?? labels.shape(name);
    };
  byKinds.set(kinds, out);
  return out;
}

/** The word of the kind named `kind` under `key` in `labels`, or
 *  undefined when it has none. */
export function kindWord(
  labels: Labels,
  kind: string,
  key: string
): string | undefined {
  const words = labels.kinds[kind]?.words;
  return words && Object.hasOwn(words, key) ? words[key] : undefined;
}

/** The kind's word for a kind's command by its full name
 *  (`custom:timeline/addAfter`, or `mindmap/setDecided` for a kind that
 *  takes the place of one of the library's own), or undefined. */
export function kindCommandWord(
  labels: Labels,
  command: string
): string | undefined {
  const slash = command.indexOf('/');
  if (!/^(custom:|mindmap\/|sequence\/)/.test(command) || slash < 0)
    return undefined;
  return kindWord(labels, command.slice(0, slash), command.slice(slash + 1));
}

/** Counts of each kind of element among `ids`, by `kindOf`. */
export function countElements(
  ids: readonly string[],
  kindOf: (id: string) => 'node' | 'edge' | 'group' | 'frame' | undefined
): ElementCounts {
  const c = { nodes: 0, edges: 0, groups: 0, frames: 0 };
  for (const id of ids) {
    const k = kindOf(id);
    if (k) c[`${k}s`]++;
  }
  return c;
}

/** What a region (a group with a `layout`) is called in lists, headings
 *  and the selection's words: its `name` or its title, else the word for
 *  what its rule draws, `labels.mindMapRegion`, `sequenceRegion`, the
 *  label of the kind its rule names (`labels.kinds`) or `layoutRegion`
 *  ("Mind map", "Sequence diagram", "Timeline", "Layout"). */
export function regionWords(
  group: Pick<DiagramGroup, 'name' | 'label' | 'layout'>,
  labels: Labels = DEFAULT_LABELS
): string {
  const own = group.name ?? group.label;
  if (own) return own;
  const rule = group.layout?.name;
  const kind = rule ? labels.kinds[rule]?.label : undefined;
  if (kind) return kind;
  return rule === 'radial'
    ? labels.mindMapRegion
    : rule === 'sequence'
      ? labels.sequenceRegion
      : labels.layoutRegion;
}
