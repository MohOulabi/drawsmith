// Every string the editor says, in one dictionary a host can replace. It
// has no framework, because the session reads it as well as the canvas
// and the hooks. Strings that hold a count are functions, so a language
// whose plurals have more forms than English writes each one: Arabic has
// six, which `Intl.PluralRules('ar')` tells apart.

import type { DiagramGroup } from '@drawsmith/core';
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
  readonly status: 'ok' | 'unsupported' | 'too-large' | 'error';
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
  | 'renameGroup'
  | 'reorderElement'
  | 'resize'
  | 'resizeBy'
  | 'rotate'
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
  | 'setMessageY'
  | 'setRow'
  | 'setStack'
  | 'setWaypoints'
  | 'styleSelection'
  | 'tidy'
  | 'tidySelection'
  | 'toggleGrid'
  | 'ungroup';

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

/** The label of a step, from what it recorded. */
export type StepLabel = (step: StepWords) => string;

/** The session's own actions a control can offer: what Undo, Redo,
 *  Select all and Escape do. Delete is the `deleteElements` command. */
export type SessionActionName = 'undo' | 'redo' | 'selectAll' | 'escape';

/** The session's own actions that only keys and `EditorSession.perform` reach:
 *  growing the selection along its edges, selecting what a frame or a
 *  group holds, copying the style of one element and pasting it onto
 *  others, and moving the selection from element to element. */
export type SessionKeyActionName =
  | 'selectConnected'
  | 'selectReachable'
  | 'copyStyle'
  | 'pasteStyle'
  | 'selectContents'
  | 'fitSelection'
  | 'selectNodes'
  | 'selectEdges'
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
  /** Said when a field opens, given its name. */
  fieldOpened(name: string): string;
  /** Said when a field closes with new text. */
  readonly fieldSaved: string;
  /** Said when a field closes with the text it had. */
  readonly fieldUnchanged: string;
  /** Said when a field is cancelled. */
  readonly fieldCanceled: string;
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
   *  else by the words of its name. */
  readonly steps: Readonly<Record<BuiltinCommandName, StepLabel>>;
  /** The label of a step nothing named, such as plain ops a host applied. */
  readonly stepUnnamed: string;
  /** Said when a connection is dropped where `canConnect`
   *  refuses it, with the host's reason when it gave one. */
  connectionRefused(reason: string | undefined): string;
  /** Said when Merge lines or Separate lines changes nothing, with the
   *  reason's clause from `mergeReasons` when one is known. */
  mergeRefused(reason: string | undefined): string;
  /** Said when a message or a lifeline is dragged where something locked
   *  keeps the sequence diagram as it is. */
  readonly sequenceLocked: string;
  /** Said when a key moved one end of a message to another lifeline:
   *  the message's words, the lifeline's, and which end, `to` for the end
   *  with the arrowhead and `from` for the end it starts from. */
  messageEndMoved(
    message: string,
    lifeline: string,
    end: 'from' | 'to'
  ): string;
  /** The words shown near the pointer over a line's end and bend
   *  handles, naming how each is held and how to give it back. */
  readonly hints: HintWords;
  /** Why lines do not merge, or an end cannot be separated: one short
   *  clause for each code, as `hints.samePoint` takes it. */
  readonly mergeReasons: Readonly<Record<MergeRefusal, string>>;
  /** Said once, when a mind map's canvas first takes the keyboard: Tab
   *  is the mind map's, so how to leave the canvas. */
  readonly mindMapKeys: string;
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
  /** A lifeline's tail while its handle is dragged, given its length in
   *  canvas units: "Tail 120". */
  tail(length: number): string;
  /** Where a dragged tail stops, at the last thing on its lifeline,
   *  given that message's words: "Stops at Order placed". */
  stopsAt(name: string): string;
}

/** A part of a dictionary, as `EditorRoot` and `Canvas` take it. */
export type LabelsInput = Partial<
  Omit<Labels, 'tools' | 'commands' | 'actions' | 'steps' | 'hints'>
> & {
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
  selection: c => {
    const text = counted(c);
    return text ? `${text} selected` : 'Nothing selected';
  },
  groupSelected: n => `Group of ${many(n, 'element', 'elements')} selected`,
  regionSelected: name => `${name} selected`,
  inRegion: (selection, region) => `${selection}, in ${region}`,
  mindMapRegion: 'Mind map',
  sequenceRegion: 'Sequence',
  layoutRegion: 'Layout',
  groupEntered: (n, selection) =>
    `Inside a group of ${many(n, 'element', 'elements')}: ${selection}`,
  editLabel: name => `Edit label of ${name}`,
  editLineLabel: (from, to) => `Edit label of the line from ${from} to ${to}`,
  editTitle: name => `Edit title of ${name}`,
  fieldOpened: name =>
    `${name}: Enter saves, Shift+Enter adds a line, Escape cancels.`,
  fieldSaved: 'Saved.',
  fieldUnchanged: 'Nothing changed.',
  fieldCanceled: 'Editing cancelled.',
  clipboard: r => {
    if (r.status === 'too-large') return 'Too much text to paste.';
    if (r.status === 'unsupported')
      return `${r.detail ?? 'This'} diagrams cannot be pasted yet.`;
    if (r.status === 'error')
      return `Nothing was pasted${r.detail ? `: ${r.detail}` : '.'}`;
    const what = counted(r) || 'nothing';
    const done = { copy: 'copied', cut: 'cut', paste: 'pasted' }[r.operation];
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
    moveSibling: 'Move among siblings',
    moveUnder: 'Move under another node',
    moveWaypoint: 'Move bend',
    outdent: 'Move up a level',
    paste: 'Paste',
    patch: 'Change',
    reconnect: 'Reconnect',
    relabel: 'Rename',
    removeRow: 'Remove row',
    removeWaypoint: 'Remove bend',
    renameGroup: 'Rename group',
    reorderElement: 'Reorder element',
    resize: 'Resize',
    resizeBy: 'Grow or shrink',
    rotate: 'Rotate',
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
    setMessageY: 'Move message',
    setRow: 'Edit row',
    setStack: 'Stack or stop stacking',
    setWaypoints: 'Set bends',
    styleSelection: 'Style',
    tidy: 'Tidy up',
    tidySelection: 'Tidy up selection',
    toggleGrid: 'Show or hide grid',
    ungroup: 'Ungroup',
  },
  actions: {
    undo: 'Undo',
    redo: 'Redo',
    selectAll: 'Select all',
    escape: 'Clear selection',
    selectConnected: 'Select connected',
    selectReachable: 'Select all connected',
    copyStyle: 'Copy style',
    pasteStyle: 'Paste style',
    selectContents: 'Select contents',
    fitSelection: 'Zoom to selection',
    selectNodes: 'Select only nodes',
    selectEdges: 'Select only lines',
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
    moveLifeline: w => `Moved ${or(w.name, 'a lifeline')} to another place`,
    moveMessage: w =>
      `Moved ${or(w.name, 'a message')} to another place in time`,
    reorderByOne: w => `Moved ${els(w)} ${w.value === 'up' ? 'up' : 'down'}`,
    moveWaypoint: () => 'Moved a bend',
    paste: w => `Pasted ${els(w)}`,
    patch: w => `Changed ${els(w)}`,
    reconnect: w =>
      w.value === 'along'
        ? `Moved an end of ${or(w.name, 'a line')} along its side`
        : `Reconnected ${or(w.name, 'a line')}`,
    relabel: w => (w.value ? `Renamed ${w.value}` : `Cleared ${els(w)}`),
    removeRow: w => `Removed a row from ${or(w.name, 'a box')}`,
    removeWaypoint: () => 'Removed a bend',
    renameGroup: w =>
      w.value ? `Renamed ${w.value}` : `Cleared the title of ${els(w)}`,
    reorderElement: w => `Reordered ${els(w)}`,
    resize: w =>
      w.value === undefined
        ? `Resized ${els(w)}`
        : `Resized ${or(w.name, 'a lifeline')}'s tail`,
    resizeBy: w => `Resized ${els(w)}`,
    rotate: w => `Rotated ${els(w)}`,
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
    setMessageY: () => 'Moved a message',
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
  },
  stepUnnamed: 'Edited',
  sequenceLocked: 'Locked, so the sequence diagram did not change.',
  messageEndMoved: (message, lifeline, end) =>
    `${message || 'The message'} now ${end === 'to' ? 'goes to' : 'comes from'} ${lifeline || 'another lifeline'}`,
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
    tail: length => `Tail ${length}`,
    stopsAt: name => (name ? `Stops at ${name}` : 'Stops here'),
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
  mindMapKeys:
    'Mind map. Tab adds a child, Enter a sibling, Space folds a branch. To leave the map, press Escape, then Tab.',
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
  if (!label) return wordsOf(command);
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
  } as Labels;
}

/** Counts of each kind of element among `ids`, by `kindOf`. */
export function countKinds(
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
 *  what its rule draws, `labels.mindMapRegion`, `sequenceRegion` or
 *  `layoutRegion` ("Mind map", "Sequence diagram", "Layout"). */
export function regionWords(
  group: Pick<DiagramGroup, 'name' | 'label' | 'layout'>,
  labels: Labels = DEFAULT_LABELS
): string {
  const own = group.name ?? group.label;
  if (own) return own;
  const rule = group.layout?.name;
  return rule === 'radial'
    ? labels.mindMapRegion
    : rule === 'sequence'
      ? labels.sequenceRegion
      : labels.layoutRegion;
}
