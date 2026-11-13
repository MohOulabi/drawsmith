// Every string the editor says, in one dictionary a host can replace. It
// has no framework, because the session reads it as well as the canvas
// and the hooks. Strings that hold a count are functions, so a language
// whose plurals have more forms than English writes each one: Arabic has
// six, which `Intl.PluralRules('ar')` tells apart.

/** How many of each kind of element, for strings that count them. */
export interface ElementCounts {
  readonly nodes: number;
  readonly edges: number;
  readonly groups: number;
}

/** What a copy, cut or paste did, as the clipboard tells it. */
export interface ClipboardSummary extends ElementCounts {
  readonly operation: 'copy' | 'cut' | 'paste';
  readonly status: 'done' | 'unsupported' | 'too-large' | 'failed';
  /** For `unsupported`, the Mermaid keyword; for `failed`, why. */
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

/** The session's own actions a control can offer: what Undo, Redo,
 *  Delete, Select all and Escape do. */
export type SessionActionName =
  | 'undo'
  | 'redo'
  | 'delete'
  | 'select-all'
  | 'escape';

/** The session's own actions that only keys and `EditorSession.perform` reach:
 *  growing the selection along its edges, copying the style of one
 *  element and pasting it onto others, and moving the selection from
 *  element to element. */
export type SessionKeyActionName =
  | 'select-connected'
  | 'select-reachable'
  | 'copy-style'
  | 'paste-style'
  | WalkActionName;

/** The actions that move the selection from element to element. */
export type WalkActionName =
  | 'select-next'
  | 'select-previous'
  | 'extend-next'
  | 'extend-previous'
  | 'select-left'
  | 'select-right'
  | 'select-up'
  | 'select-down'
  | 'select-inside'
  | 'select-outside'
  | 'follow-edge';

/** The tools the session reads a press with. */
export type ToolName = 'select' | 'connect' | 'connect-many' | 'place';

/**
 * Everything the editor says. A host passes a part of it to `Root` (or to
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
  readonly fieldCancelled: string;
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
}

/** A part of a dictionary, as `Root` and `Canvas` take it. */
export type LabelsInput = Partial<
  Omit<Labels, 'tools' | 'commands' | 'actions'>
> & {
  readonly tools?: Partial<Labels['tools']>;
  readonly commands?: Partial<Labels['commands']>;
  readonly actions?: Partial<Labels['actions']>;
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
  fieldCancelled: 'Editing cancelled.',
  clipboard: r => {
    if (r.status === 'too-large') return 'Too much text to paste.';
    if (r.status === 'unsupported')
      return `${r.detail ?? 'This'} diagrams cannot be pasted yet.`;
    if (r.status === 'failed')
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
    'connect-many': 'Connect many',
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
    'select-all': 'Select all',
    escape: 'Clear selection',
    'select-connected': 'Select connected',
    'select-reachable': 'Select all connected',
    'copy-style': 'Copy style',
    'paste-style': 'Paste style',
    'select-next': 'Select next',
    'select-previous': 'Select previous',
    'extend-next': 'Add next to selection',
    'extend-previous': 'Add previous to selection',
    'select-left': 'Select to the left',
    'select-right': 'Select to the right',
    'select-up': 'Select above',
    'select-down': 'Select below',
    'select-inside': 'Select inside',
    'select-outside': 'Select outside',
    'follow-edge': 'Follow edge',
  },
  lineName: (from, to) => `${from} to ${to}`,
  styleCopied: 'Style copied.',
  styleNotCopied: 'Select one element to copy its style.',
  autoLayoutNoRoom: 'No room to lay the selection out here.',
  autoLayoutLocked:
    'No room to lay the diagram out round its locked nodes without one group covering another.',
};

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
