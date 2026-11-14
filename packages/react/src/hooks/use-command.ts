/* Commands by name, the built-ins and those `EditorRoot` was given: what a toolbar
   button, a menu item or a command palette is built on. With a canvas
   under the `EditorRoot`, a command runs through its session, as a key bound to
   it would: the session gives it the boxes it draws, and lays the diagram
   out first for `autoLayout` and `autoLayoutSelection`. */

import type { Geometry, Id, Rect } from '@drawsmith/core';
import {
  type ApplyResult,
  type AutoLayoutSelectionArgs,
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
  BUILTIN_COMMANDS,
  type Command,
  type CommandContext,
  type CommandEntry,
  canTidy,
  contextFor,
  type DiagramStore,
  type Op,
  policyRefusal,
  type RunOptions,
  runUnderPolicy,
  type StoreState,
  type TargetArgs,
  tidy,
  tidySelection,
} from '@drawsmith/core/edit';
import { useMemo } from 'react';
import { DEFAULT_LABELS, type Labels, wordsOf } from '../editor/labels';
import type { EditorSession } from '../editor/session';
import {
  type KeymapValue,
  type Shortcut,
  type ShortcutLookup,
  useRootContext,
  useStoreSelector,
} from './context';
import { useEditorSession, useEditorValue } from './use-editor';

/** A command as a menu lists it. */
export interface CommandInfo {
  /** Its name, such as `group` or `custom:align-to-grid`. */
  readonly name: string;
  /** What a button or menu shows: the title it was given with, else
   *  one made from its name (`deleteElements` reads `Delete elements`). */
  readonly label: string;
  /** Its keyboard shortcut: the keys as bound (`Mod+G`), as a person reads
   *  them (`⌘G` on Apple platforms, `Ctrl+G` elsewhere) and for a
   *  control's `aria-keyshortcuts` (`Meta+G` or `Control+G`). Undefined
   *  when no key runs it (with these arguments, for `useCommand`). */
  readonly shortcut: Shortcut | undefined;
  /** Whether it needs arguments, as it was given; undefined when it
   *  did not say. */
  readonly takesArgs: boolean | undefined;
  /** Every label it may show, `label` first: for the arrange commands
   *  (`sendBackward`, `sendToBack`, `bringForward`, `bringToFront`) also
   *  the words they show when their next run would cross the lines, so a
   *  search finds the command by either. */
  readonly searchLabels: readonly string[];
}

/** What `useCommand` returns. */
export interface CommandValue extends CommandInfo {
  /** True when running the command now, with the arguments the hook was
   *  given, would change the document. `autoLayout` and `autoLayoutSelection`
   *  are enabled when there is something to lay out, a canvas to lay it
   *  out, and no auto layout already being laid out; `tidy` and
   *  `tidySelection` when there is something free to move. */
  readonly enabled: boolean;
  /** Which way running it now would take nodes across the lines: `behind`
   *  when it would make some backdrops, `front` when it would make
   *  backdrops ordinary nodes again, else undefined. When an arrange
   *  command would cross, `label` says so too, in the words of the
   *  dictionary's `crossing`. */
  readonly crossing: Crossing | undefined;
  /** Runs the command on the current state, with `args` or else the
   *  arguments the hook was given, as one undo step: through the canvas's
   *  session when there is one and no run options are given, else on the
   *  store. */
  run(args?: unknown, options?: RunOptions): ApplyResult;
}

/** Which way a run takes nodes across the lines. */
export type Crossing = 'behind' | 'front';

/** What running a command now would do, as a control shows it: nothing,
 *  something, or something that takes nodes across the lines. */
type Outlook = 'off' | 'on' | Crossing;

/** The commands whose label tells when their next run crosses the lines,
 *  and which way they cross. */
const CROSSING: Readonly<Record<string, Crossing>> = {
  sendBackward: 'behind',
  sendToBack: 'behind',
  bringForward: 'front',
  bringToFront: 'front',
};

/** The arguments of a command run with none: it acts on the selection. */
const NO_ARGS: object = Object.freeze({});

/** What a menu calls a command with no title of its own: its title in
 *  `labels` for a built-in, else one made from its name (`custom:`
 *  dropped, words split at capitals and separators, the first word
 *  capitalised). */
export function commandLabel(
  name: string,
  labels: Labels = DEFAULT_LABELS
): string {
  return Object.hasOwn(labels.commands, name)
    ? ((labels.commands as Record<string, string>)[name] as string)
    : wordsOf(name);
}

/** The context a command would run in on `state`, with the store's
 *  policy. */
function contextOf(state: StoreState): CommandContext {
  return contextFor(state.doc, {
    selection: state.selection,
    entered: state.entered,
    policy: state.policy,
  });
}

/** Whether a command would change the document if run on `state` with
 *  `args`. Commands read only their context, so this runs it as the store
 *  would, under the store's policy, and looks at the ops; a command that
 *  throws on these arguments is not enabled. */
export function commandEnabled(
  entry: CommandEntry,
  state: StoreState,
  args: unknown
): boolean {
  return commandOutlook(entry, state, args) !== 'off';
}

/** What a command would do if run on `state` with `args`: nothing, a
 *  change, or a change that takes nodes across the lines, which way. */
function commandOutlook(
  entry: CommandEntry,
  state: StoreState,
  args: unknown
): Outlook {
  let ops: readonly Op[];
  try {
    ops = runUnderPolicy(
      contextOf(state),
      entry.run as Command<unknown>,
      args
    ).ops;
  } catch {
    return 'off';
  }
  if (ops.length === 0) return 'off';
  for (const op of ops) {
    if (op.op !== 'update') continue;
    if (op.set?.backdrop === true) return 'behind';
    if (op.unset?.includes('backdrop')) return 'front';
  }
  return 'on';
}

/** The boxes of everything drawn, built once for each geometry. */
const DRAWN = new WeakMap<Geometry, Record<Id, Rect>>();

function drawnBoxes(g: Geometry): Record<Id, Rect> {
  let out = DRAWN.get(g);
  if (!out) {
    out = {};
    for (const b of [...g.nodes, ...g.groups])
      out[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
    for (const e of g.edges) {
      const b = pathBox(e.points);
      if (b) out[e.id] = b;
    }
    DRAWN.set(g, out);
  }
  return out;
}

/** The box round a drawn line, which a step in paint order compares
 *  lines by. */
function pathBox(points: readonly { x: number; y: number }[]): Rect | null {
  if (points.length === 0) return null;
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** `args` as the session gives them to a command: a plain record without
 *  boxes gets the boxes of everything drawn, which `align` and
 *  `distribute` need for nodes whose size layout decides. */
function asSessionGives(args: unknown, editor: EditorSession | null): unknown {
  const g = editor?.getGeometry();
  if (
    !g ||
    typeof args !== 'object' ||
    args === null ||
    Array.isArray(args) ||
    'boxes' in args
  )
    return args;
  return { ...args, boxes: drawnBoxes(g) };
}

/** True for `autoLayout`, false for `autoLayoutSelection`, null for any other command:
 *  those two only lay out through a session, which finds the places
 *  first. */
function layoutScope(entry: CommandEntry, args: unknown): boolean | null {
  if (entry.run !== autoLayout && entry.run !== autoLayoutSelection)
    return null;
  // Places given: the command writes them as it is.
  if (typeof args === 'object' && args !== null && 'places' in args)
    return null;
  return entry.run === autoLayout;
}

/** What running `entry` with `args` now, through `editor` when there is
 *  one, would do. */
function outlookNow(
  entry: CommandEntry,
  state: StoreState,
  args: unknown,
  editor: EditorSession | null
): Outlook {
  const whole = layoutScope(entry, args);
  if (whole !== null || entry.run === tidy || entry.run === tidySelection)
    return enabledNow(entry, state, args, editor) ? 'on' : 'off';
  return commandOutlook(entry, state, asSessionGives(args, editor));
}

/** Whether running `entry` with `args` now, through `editor` when there
 *  is one, would do anything. */
function enabledNow(
  entry: CommandEntry,
  state: StoreState,
  args: unknown,
  editor: EditorSession | null
): boolean {
  // Working out a tidy is cheap but not free: whether it has anything it
  // may move is enough for a control, which asks on every change.
  if (entry.run === tidy || entry.run === tidySelection) {
    const ctx = contextOf(state);
    if (policyRefusal(ctx, entry.run, args)) return false;
    const ids =
      typeof args === 'object' && args !== null
        ? (args as TargetArgs).ids
        : undefined;
    return canTidy(ctx, entry.run === tidy, ids);
  }
  const whole = layoutScope(entry, args);
  if (whole === null)
    return commandEnabled(entry, state, asSessionGives(args, editor));
  if (!editor || editor.isBusy()) return false;
  try {
    const ctx = contextOf(state);
    if (policyRefusal(ctx, entry.run, args)) return false;
    return (
      autoLayoutRequest(ctx, whole, args as AutoLayoutSelectionArgs) !== null
    );
  } catch {
    return false;
  }
}

/** What the session's state means for whether commands are enabled: 0
 *  before anything is drawn, 1 once it is, 2 while an auto layout is laid out. A
 *  hook re-renders on a change of this, not on every change of the
 *  session. */
function sessionPhase(editor: EditorSession): number {
  return editor.isBusy() ? 2 : editor.getGeometry() ? 1 : 0;
}

/**
 * Runs `entry` with `args`. With a canvas under the `EditorRoot` and no
 * `options`, it goes through the session as a key bound to the command
 * would (a run of nudges is ended first, the drawn boxes are added, an auto
 * layout is laid out before its places are written), and the outcome says
 * only whether the document changed: `created` and `notes` are empty, and
 * an auto layout, laid out in the background, reports no change and lands as its
 * own undo step a moment later. With no canvas, or with `options`, which
 * the session does not take, it runs on the store.
 */
function runVia(
  store: DiagramStore,
  editor: EditorSession | null,
  entry: CommandEntry,
  args: unknown,
  options: RunOptions | undefined
): ApplyResult {
  if (!editor || options !== undefined)
    return store.run(entry.run as Command<unknown>, args, {
      command: entry.name,
      ...options,
    });
  const before = store.getState().version;
  editor.perform({ type: 'command', name: entry.name, args });
  const version = store.getState().version;
  return {
    ok: true,
    changed: version !== before,
    version,
    created: [],
    notes: [],
  };
}

function infoOf(
  entry: CommandEntry,
  shortcut: ShortcutLookup,
  labels: Labels,
  args?: unknown
): CommandInfo {
  const keys = shortcut(entry.name, args);
  const label = entry.label ?? commandLabel(entry.name, labels);
  const side = builtinCrossing(entry);
  return {
    name: entry.name,
    label,
    shortcut: keys,
    takesArgs: entry.takesArgs,
    searchLabels: side ? [label, labels.crossing[side]] : [label],
  };
}

/** The way a built-in arrange command crosses the lines, when `entry` is
 *  one. */
function builtinCrossing(entry: CommandEntry): Crossing | undefined {
  return Object.hasOwn(CROSSING, entry.name) &&
    BUILTIN_COMMANDS[entry.name] === entry.run
    ? CROSSING[entry.name]
    : undefined;
}

/** `info` with what the command would do now: whether it is enabled,
 *  which way it would cross, and for an arrange command that would cross,
 *  the label that says so. */
function withOutlook(
  info: CommandInfo,
  entry: CommandEntry,
  outlook: Outlook,
  labels: Labels
): Omit<CommandValue, 'run'> {
  const crossing =
    outlook === 'behind' || outlook === 'front' ? outlook : undefined;
  const label =
    crossing && builtinCrossing(entry) === crossing
      ? labels.crossing[crossing]
      : info.label;
  return { ...info, label, enabled: outlook !== 'off', crossing };
}

/**
 * One command by name: its label, its shortcut (the binding for it with
 * `args`), whether it is enabled now,
 * and `run`. `args` are what `enabled` is worked out with and what `run`
 * uses when called with none (absent: `{}`, so commands that act on the
 * selection act on it). Re-renders only when `enabled` changes. Throws when
 * no command has the name.
 */
export function useCommand(name: string, args?: unknown): CommandValue {
  const { store, commands, shortcut, labels, editors } =
    useRootContext('useCommand');
  const editor = useEditorSession();
  const phase = useEditorValue(editor, sessionPhase, 0);
  const entry = commands.get(name);
  if (!entry) throw new Error(`useCommand: no command is named ${name}`);
  const given = args ?? NO_ARGS;
  const outlook = useStoreSelector(
    store,
    s => outlookNow(entry, s, given, editor),
    [entry, given, editor, phase]
  );
  const info = useMemo(
    () => infoOf(entry, shortcut, labels, given),
    [entry, shortcut, labels, given]
  );
  return useMemo(
    () => ({
      ...withOutlook(info, entry, outlook, labels),
      run: (runArgs?: unknown, options?: RunOptions) =>
        runVia(store, editors.get(), entry, runArgs ?? given, options),
    }),
    [info, outlook, labels, entry, given, store, editors]
  );
}

/** A command by name with the arguments to run it with, as
 *  `useCommands` takes it. */
export interface CommandCall {
  readonly name: string;
  /** Absent: `{}`, so it acts on the selection. */
  readonly args?: unknown;
}

function sameFlags(a: readonly Outlook[], b: readonly Outlook[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * What `useCommand` gives, for many commands at once, as a command palette
 * or a bar of buttons lists them: one value for each call whose command
 * exists, in order (the others are left out), or with no calls every
 * command, built-ins first and then the `EditorRoot`'s own `commands`,
 * each with no arguments. Re-renders only when one of them becomes enabled
 * or disabled, or another list of commands is given. Pass a stable list.
 */
export function useCommands(
  calls?: readonly CommandCall[]
): readonly CommandValue[] {
  const { store, commands, shortcut, labels, editors } =
    useRootContext('useCommands');
  const editor = useEditorSession();
  const phase = useEditorValue(editor, sessionPhase, 0);
  const found = useMemo(
    () =>
      calls
        ? calls.flatMap(r => {
            const entry = commands.get(r.name);
            return entry ? [{ entry, args: r.args ?? NO_ARGS }] : [];
          })
        : commands.list().map(entry => ({ entry, args: NO_ARGS })),
    [calls, commands]
  );
  const flags = useStoreSelector(
    store,
    s => found.map(f => outlookNow(f.entry, s, f.args, editor)),
    [found, editor, phase],
    sameFlags
  );
  return useMemo(
    () =>
      found.map(({ entry, args }, i) => ({
        ...withOutlook(
          infoOf(entry, shortcut, labels, calls ? args : undefined),
          entry,
          flags[i] ?? 'off',
          labels
        ),
        run: (runArgs?: unknown, options?: RunOptions) =>
          runVia(store, editors.get(), entry, runArgs ?? args, options),
      })),
    [found, flags, shortcut, labels, store, editors, calls]
  );
}

/** The keys in force under the `EditorRoot`: its bindings, the platform they are
 *  read for, and the function from a key event to what to do, which the
 *  editing session takes. */
export function useKeymap(): KeymapValue {
  return useRootContext('useKeymap').keys;
}

/** What `useRunCommand` returns. */
export interface RunCommandValue {
  /** Runs the command named `name` from the registry in force with `args`
   *  (absent: `{}`, so it acts on the selection), as one undo step, or as
   *  `options` say; through the canvas's session when there is one, as
   *  `useCommand` does. Throws when no command has the name. */
  run(name: string, args?: unknown, options?: RunOptions): ApplyResult;
  /** The keys bound to the command with these arguments in the keymap in
   *  force, or undefined when none are. */
  shortcut(name: string, args?: unknown): Shortcut | undefined;
}

/**
 * Commands by name at the moment of an event, from the registry and the
 * keymap given to `EditorRoot`: for a control that decides what to run as it is
 * used (a key on a row, a menu built on the fly) rather than when it
 * renders. Never re-renders on its own.
 */
export function useRunCommand(): RunCommandValue {
  const { store, commands, shortcut, editors } =
    useRootContext('useRunCommand');
  return useMemo(
    () => ({
      run: (name, args, options) => {
        const entry = commands.get(name);
        if (!entry)
          throw new Error(`useRunCommand: no command is named ${name}`);
        return runVia(store, editors.get(), entry, args ?? NO_ARGS, options);
      },
      shortcut,
    }),
    [store, commands, shortcut, editors]
  );
}
