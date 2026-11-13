// Every string the editor says, in one dictionary a host can replace. It
// has no framework, because the session reads it as well as the canvas
// and the hooks. Strings that hold a count are functions, so a language
// whose plurals have more forms than English writes each one: Arabic has
// six, which `Intl.PluralRules('ar')` tells apart.

import type { StepName } from '@drawsmith/core/edit';

/** How many of each kind of element, for strings that count them. */
export interface ElementCounts {
  readonly nodes: number;
  readonly edges: number;
  readonly groups: number;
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
  | 'addNode'
  | 'addRow'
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
  | 'insertTemplate'
  | 'moveBy'
  | 'moveGroup'
  | 'moveLayer'
  | 'moveWaypoint'
  | 'paste'
  | 'patch'
  | 'reconnect'
  | 'relabel'
  | 'removeRow'
  | 'removeWaypoint'
  | 'renameGroup'
  | 'reorderLayer'
  | 'resize'
  | 'sendBackward'
  | 'sendToBack'
  | 'setBackground'
  | 'setCollapsed'
  | 'setDirection'
  | 'setGrid'
  | 'setGridSize'
  | 'setGroup'
  | 'setHidden'
  | 'setLayout'
  | 'setLocked'
  | 'setMessageY'
  | 'setRow'
  | 'setWaypoints'
  | 'styleSelection'
  | 'tidy'
  | 'tidySelection'
  | 'toggleGrid'
  | 'ungroup';

/** What the title of an undo step is made from, as `stepTitle` reads it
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
}

/** The title of a step, from what it recorded. */
export type StepTitle = (step: StepWords) => string;

/** The session's own actions a control can offer: what Undo, Redo,
 *  Delete, Select all and Escape do. */
export type SessionActionName =
  | 'undo'
  | 'redo'
  | 'delete'
  | 'selectAll'
  | 'escape';

/** The session's own actions that only keys and `EditorSession.perform` reach:
 *  growing the selection along its edges, copying the style of one
 *  element and pasting it onto others, and moving the selection from
 *  element to element. */
export type SessionKeyActionName =
  | 'selectConnected'
  | 'selectReachable'
  | 'copyStyle'
  | 'pasteStyle'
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
export type ToolName = 'select' | 'connect' | 'connectMany' | 'place';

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
  /** The title of each built-in command, which `commandLabel` returns. */
  readonly commands: Readonly<Record<BuiltinCommandName, string>>;
  /** The name of each of the session's own actions, which `useAction`
   *  returns for those it offers. */
  readonly actions: Readonly<
    Record<SessionActionName | SessionKeyActionName, string>
  >;
  /** The name of an edge with no label or name of its own, given the
   *  names of its ends, as a layers panel lists it. */
  lineName(from: string, to: string): string;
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
  /** The title of the undo step each built-in command makes, which a
   *  history list shows. The gestures make the steps of the commands they
   *  run: a drag `moveBy`, a resize `resize`, typing `relabel`, a bend
   *  `setWaypoints`, a placed node `addNode`, a drawn line `connect` or
   *  `reconnect`, a run of arrow keys one `moveBy`. A host command's step
   *  is titled by an entry under its own name when the host gives one,
   *  else by the words of its name. */
  readonly steps: Readonly<Record<BuiltinCommandName, StepTitle>>;
  /** The title of a step nothing named, such as plain ops a host applied. */
  readonly stepUnnamed: string;
  /** Said when a connection is dropped where the host's connection rule
   *  refuses it, with the host's reason when it gave one. */
  connectionRefused(reason: string | undefined): string;
}

/** A part of a dictionary, as `EditorRoot` and `Canvas` take it. */
export type LabelsInput = Partial<
  Omit<Labels, 'tools' | 'commands' | 'actions' | 'steps'>
> & {
  readonly tools?: Partial<Labels['tools']>;
  readonly commands?: Partial<Labels['commands']>;
  readonly actions?: Partial<Labels['actions']>;
  /** Step titles by command name: built-in ones, and a host's own. */
  readonly steps?: Readonly<Record<string, StepTitle>>;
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
    connect: 'Connect',
    connectMany: 'Connect many',
    place: 'Add',
  },
  shape: name => SHAPE_NAMES[name] ?? wordsOf(name),
  commands: {
    addNode: 'Add node',
    addRow: 'Add row',
    addWaypoint: 'Add bend',
    align: 'Align',
    autoLayout: 'Auto layout',
    autoLayoutSelection: 'Auto layout selection',
    bringForward: 'Bring forward',
    bringToFront: 'Bring to front',
    clearWaypoints: 'Reset route',
    connect: 'Connect',
    connectSelected: 'Connect selected',
    deleteElements: 'Delete',
    distribute: 'Distribute',
    duplicate: 'Duplicate',
    frameSelection: 'Frame selection',
    group: 'Group',
    insertTemplate: 'Insert template',
    moveBy: 'Move',
    moveGroup: 'Move to group',
    moveLayer: 'Move layer',
    moveWaypoint: 'Move bend',
    paste: 'Paste',
    patch: 'Change',
    reconnect: 'Reconnect',
    relabel: 'Rename',
    removeRow: 'Remove row',
    removeWaypoint: 'Remove bend',
    renameGroup: 'Rename group',
    reorderLayer: 'Reorder layer',
    resize: 'Resize',
    sendBackward: 'Send backward',
    sendToBack: 'Send to back',
    setBackground: 'Set background',
    setCollapsed: 'Collapse or expand',
    setDirection: 'Set direction',
    setGrid: 'Set grid',
    setGridSize: 'Set grid size',
    setGroup: 'Set group',
    setHidden: 'Hide or show',
    setLayout: 'Set layout',
    setLocked: 'Lock or unlock',
    setMessageY: 'Move message',
    setRow: 'Edit row',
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
    delete: 'Delete',
    selectAll: 'Select all',
    escape: 'Clear selection',
    selectConnected: 'Select connected',
    selectReachable: 'Select all connected',
    copyStyle: 'Copy style',
    pasteStyle: 'Paste style',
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
  styleCopied: 'Style copied.',
  styleNotCopied: 'Select one element to copy its style.',
  autoLayoutNoRoom: 'No room to lay the selection out here.',
  autoLayoutLocked:
    'No room to lay the diagram out round its locked nodes without one group covering another.',
  steps: {
    addNode: w => `Added ${or(w.name, 'a node')}`,
    addRow: w => `Added a row to ${or(w.name, 'a box')}`,
    addWaypoint: () => 'Added a bend',
    align: w => `Aligned ${els(w)}`,
    autoLayout: () => 'Laid out the diagram',
    autoLayoutSelection: w => `Laid out ${els(w)}`,
    bringForward: w => `Brought ${els(w)} forward`,
    bringToFront: w => `Brought ${els(w)} to the front`,
    clearWaypoints: w => `Reset the route of ${els(w)}`,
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
    moveBy: w => `Moved ${els(w)}`,
    moveGroup: w => `Moved ${els(w)} in the list`,
    moveLayer: w => `Moved ${els(w)} ${w.value === 'up' ? 'up' : 'down'}`,
    moveWaypoint: () => 'Moved a bend',
    paste: w => `Pasted ${els(w)}`,
    patch: w => `Changed ${els(w)}`,
    reconnect: w => `Reconnected ${or(w.name, 'a line')}`,
    relabel: w => (w.value ? `Renamed ${w.value}` : `Cleared ${els(w)}`),
    removeRow: w => `Removed a row from ${or(w.name, 'a box')}`,
    removeWaypoint: () => 'Removed a bend',
    renameGroup: w =>
      w.value ? `Renamed ${w.value}` : `Cleared the title of ${els(w)}`,
    reorderLayer: w => `Reordered ${els(w)}`,
    resize: w => `Resized ${els(w)}`,
    sendBackward: w => `Sent ${els(w)} backward`,
    sendToBack: w => `Sent ${els(w)} to the back`,
    setBackground: () => 'Changed the background',
    setCollapsed: w => `${w.value ? 'Collapsed' : 'Expanded'} ${els(w)}`,
    setDirection: w =>
      `Set the direction to ${DIRECTIONS[String(w.value)] ?? w.value}`,
    setGrid: w => (w.value === 'none' ? 'Hid the grid' : 'Showed the grid'),
    setGridSize: w => `Set the grid to ${w.value}`,
    setGroup: w => `Changed the frame of ${els(w)}`,
    setHidden: w => `${w.value ? 'Hid' : 'Showed'} ${els(w)}`,
    setLayout: () => 'Changed the layout',
    setLocked: w => `${w.value ? 'Locked' : 'Unlocked'} ${els(w)}`,
    setMessageY: () => 'Moved a message',
    setRow: w => `Edited a row of ${or(w.name, 'a box')}`,
    setWaypoints: w => `Bent ${or(w.name, 'a line')}`,
    styleSelection: w => `Restyled ${els(w)}`,
    tidy: () => 'Tidied up the diagram',
    tidySelection: w => `Tidied up ${els(w)}`,
    toggleGrid: () => 'Turned the grid on or off',
    ungroup: w => `Ungrouped ${els(w)}`,
  },
  stepUnnamed: 'Edited',
  connectionRefused: reason =>
    reason ? `Not connected: ${reason}` : 'Not connected.',
};

/**
 * The title a person reads for an undo step: the words the caller gave
 * it, else the dictionary's title for its command, else the words of the
 * command's name, else `stepUnnamed`.
 */
export function stepTitle(
  step: StepName,
  labels: Labels = DEFAULT_LABELS
): string {
  if (step.label) return step.label;
  const command = step.command;
  if (!command) return labels.stepUnnamed;
  const title = (labels.steps as Readonly<Record<string, StepTitle>>)[command];
  if (!title) return wordsOf(command);
  const names = step.names ?? [];
  const line = (n: string | undefined) => (n ?? '').replace(/\s+/g, ' ').trim();
  return title({
    count: step.ids?.length ?? 0,
    name: line(names[0]),
    other: line(names[1]),
    value: step.value,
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
  } as Labels;
}

/** Counts of each kind of element among `ids`, by `kindOf`. */
export function countKinds(
  ids: readonly string[],
  kindOf: (id: string) => 'node' | 'edge' | 'group' | undefined
): ElementCounts {
  const c = { nodes: 0, edges: 0, groups: 0 };
  for (const id of ids) {
    const k = kindOf(id);
    if (k) c[`${k}s`]++;
  }
  return c;
}
