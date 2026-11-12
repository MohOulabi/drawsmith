/* Commands by name, from the registry `Root` was given: what a toolbar
   button, a menu item or a command palette is built on. */

import {
  type ApplyOutcome,
  type Command,
  type CommandEntry,
  contextFor,
  type DiagramState,
  type RunOptions,
} from '@drawsmith/core/edit';
import { useMemo } from 'react';
import { DEFAULT_LABELS, type Labels, wordsOf } from '../editor/labels';
import {
  type KeymapValue,
  type ShortcutLookup,
  useRootContext,
  useStoreSelector,
} from './context';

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
}

/** What `useCommand` returns. */
export interface CommandValue extends CommandInfo {
  /** True when running the command now, with the arguments the hook was
   *  given, would change the document. */
  readonly enabled: boolean;
  /** Runs the command on the current state, with `args` or else the
   *  arguments the hook was given, as one undo step. */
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
  const { store, commands, shortcut, labels } = useRootContext('useCommand');
  const entry = commands.get(name);
  if (!entry) throw new Error(`useCommand: no command is named ${name}`);
  const given = args ?? NO_ARGS;
  const enabled = useStoreSelector(
    store,
    s => commandEnabled(entry, s, given),
    [entry, given]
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
        store.run(entry.run as Command<unknown>, runArgs ?? given, options),
    }),
    [info, enabled, entry, given, store]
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

/** The keys in force under the `Root`: its bindings, the platform they are
 *  read for, and the function from a key event to what to do, which the
 *  editing session takes. */
export function useKeymap(): KeymapValue {
  return useRootContext('useKeymap').keys;
}
