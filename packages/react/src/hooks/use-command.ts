/* Commands by name, from the registry `Root` was given: what a toolbar
   button, a menu item or a command palette is built on. With a canvas
   under the `Root`, a command runs through its session, as a key bound to
   it would: the session gives it the boxes it draws, and lays the diagram
   out first for `autoLayout` and `autoLayoutSelection`. */

import type { Geometry, Id, Rect } from '@drawsmith/core';
import {
  type ApplyOutcome,
  type AutoLayoutSelectionArgs,
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
  type Command,
  type CommandEntry,
  canTidy,
  contextFor,
  type DiagramState,
  type DiagramStore,
  type RunOptions,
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
import { useEditor, useEditorValue } from './use-editor';

/** A command as a menu lists it. */
export interface CommandInfo {
  /** Its registered name, such as `group` or `custom:align-to-grid`. */
  readonly name: string;
  /** What a button or menu shows: the title it was registered with, else
   *  one made from its name (`deleteElements` reads `Delete elements`). */
  readonly label: string;
  /** Its keyboard shortcut as bound, such as `Mod+G`, or undefined when
   *  no key runs it (with these arguments, for `useCommand`). */
  readonly shortcut: string | undefined;
  /** The shortcut as a person reads it: `⌘G` on Apple platforms, `Ctrl+G`
   *  elsewhere. */
  readonly shortcutLabel: string | undefined;
  /** The shortcut for a control's `aria-keyshortcuts`: `Meta+G` or
   *  `Control+G`. */
  readonly ariaKeyShortcuts: string | undefined;
  /** Whether it needs arguments, as it was registered (`none` or `some`);
   *  undefined when it did not say. */
  readonly args: 'none' | 'some' | undefined;
}

/** What `useCommand` returns. */
export interface CommandValue extends CommandInfo {
  /** True when running the command now, with the arguments the hook was
   *  given, would change the document. `autoLayout` and `autoLayoutSelection`
   *  are enabled when there is something to lay out, a canvas to lay it
   *  out, and no auto layout already being laid out; `tidy` and
   *  `tidySelection` when there is something free to move. */
  readonly enabled: boolean;
  /** Runs the command on the current state, with `args` or else the
   *  arguments the hook was given, as one undo step (see `runVia`). */
  run(args?: unknown, options?: RunOptions): ApplyOutcome;
}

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

/** Whether a command would change the document if run on `state` with
 *  `args`. Commands read only their context, so this runs it and looks at
 *  the ops; a command that throws on these arguments is not enabled. */
export function commandEnabled(
  entry: CommandEntry,
  state: DiagramState,
  args: unknown
): boolean {
  try {
    const ctx = contextFor(state.doc, {
      selection: state.selection,
      entered: state.entered,
    });
    return (entry.run as Command<unknown>)(ctx, args).ops.length > 0;
  } catch {
    return false;
  }
}

/** The boxes of everything drawn, built once for each geometry. */
const DRAWN = new WeakMap<Geometry, Record<Id, Rect>>();

function drawnBoxes(g: Geometry): Record<Id, Rect> {
  let out = DRAWN.get(g);
  if (!out) {
    out = {};
    for (const b of [...g.nodes, ...g.groups])
      out[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
    DRAWN.set(g, out);
  }
  return out;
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

/** Whether running `entry` with `args` now, through `editor` when there
 *  is one, would do anything. */
function enabledNow(
  entry: CommandEntry,
  state: DiagramState,
  args: unknown,
  editor: EditorSession | null
): boolean {
  // Working out a tidy is cheap but not free: whether it has anything it
  // may move is enough for a control, which asks on every change.
  if (entry.run === tidy || entry.run === tidySelection) {
    const ctx = contextFor(state.doc, {
      selection: state.selection,
      entered: state.entered,
    });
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
    const ctx = contextFor(state.doc, {
      selection: state.selection,
      entered: state.entered,
    });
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
 * Runs `entry` with `args`. With a canvas under the `Root` and no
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
): ApplyOutcome {
  if (!editor || options !== undefined)
    return store.run(entry.run as Command<unknown>, args, options);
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
  return {
    name: entry.name,
    label: entry.title ?? commandLabel(entry.name, labels),
    shortcut: keys?.keys,
    shortcutLabel: keys?.label,
    ariaKeyShortcuts: keys?.aria,
    args: entry.args,
  };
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
  const editor = useEditor();
  const phase = useEditorValue(editor, sessionPhase, 0);
  const entry = commands.get(name);
  if (!entry) throw new Error(`useCommand: no command is named ${name}`);
  const given = args ?? NO_ARGS;
  const enabled = useStoreSelector(
    store,
    s => enabledNow(entry, s, given, editor),
    [entry, given, editor, phase]
  );
  const info = useMemo(
    () => infoOf(entry, shortcut, labels, given),
    [entry, shortcut, labels, given]
  );
  return useMemo(
    () => ({
      ...info,
      enabled,
      run: (runArgs?: unknown, options?: RunOptions) =>
        runVia(store, editors.get(), entry, runArgs ?? given, options),
    }),
    [info, enabled, entry, given, store, editors]
  );
}

/** Every registered command, built-ins first, as a menu or a command
 *  palette lists them. Read when the component renders: commands
 *  registered later appear on its next render. */
export function useCommands(): readonly CommandInfo[] {
  const { commands, shortcut, labels } = useRootContext('useCommands');
  const list = commands.list();
  const key = list.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the registry only grows, so its length says when the list changed.
  return useMemo(
    () => list.map(entry => infoOf(entry, shortcut, labels)),
    [commands, shortcut, labels, key]
  );
}

/** A command by name with the arguments to run it with, as
 *  `useCommandValues` takes it. */
export interface CommandCall {
  readonly name: string;
  /** Absent: `{}`, so it acts on the selection. */
  readonly args?: unknown;
}

function sameFlags(a: readonly boolean[], b: readonly boolean[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * What `useCommand` gives, for many commands at once, as a command palette
 * lists them: one value for each request whose command is registered, in
 * order (the others are left out). Re-renders only when one of them
 * becomes enabled or disabled. Pass a stable list.
 */
export function useCommandValues(
  requests: readonly CommandCall[]
): readonly CommandValue[] {
  const { store, commands, shortcut, labels, editors } =
    useRootContext('useCommandValues');
  const editor = useEditor();
  const phase = useEditorValue(editor, sessionPhase, 0);
  const found = useMemo(
    () =>
      requests.flatMap(r => {
        const entry = commands.get(r.name);
        return entry ? [{ entry, args: r.args ?? NO_ARGS }] : [];
      }),
    [requests, commands]
  );
  const flags = useStoreSelector(
    store,
    s => found.map(f => enabledNow(f.entry, s, f.args, editor)),
    [found, editor, phase],
    sameFlags
  );
  return useMemo(
    () =>
      found.map(({ entry, args }, i) => ({
        ...infoOf(entry, shortcut, labels, args),
        enabled: flags[i] === true,
        run: (runArgs?: unknown, options?: RunOptions) =>
          runVia(store, editors.get(), entry, runArgs ?? args, options),
      })),
    [found, flags, shortcut, labels, store, editors]
  );
}

/** The keys in force under the `Root`: its bindings, the platform they are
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
  run(name: string, args?: unknown, options?: RunOptions): ApplyOutcome;
  /** The keys bound to the command with these arguments in the keymap in
   *  force, or undefined when none are. */
  shortcut(name: string, args?: unknown): Shortcut | undefined;
}

/**
 * Commands by name at the moment of an event, from the registry and the
 * keymap given to `Root`: for a control that decides what to run as it is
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
