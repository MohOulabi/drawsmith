/* Named commands, and installing a plugin in an editor. Editing code: this
   file is reached only through `@drawsmith/core/edit`. */

import {
  addNode,
  addRow,
  addWaypoint,
  align,
  autoLayout,
  autoLayoutSelection,
  bringForward,
  bringToFront,
  clearWaypoints,
  connect,
  connectSelected,
  deleteElements,
  distribute,
  duplicate,
  frameSelection,
  group,
  insertTemplate,
  moveBy,
  moveGroup,
  moveLayer,
  moveWaypoint,
  paste,
  patch,
  reconnect,
  relabel,
  removeRow,
  removeWaypoint,
  renameGroup,
  reorderLayer,
  resize,
  sendBackward,
  sendToBack,
  setBackground,
  setCollapsed,
  setDirection,
  setGrid,
  setGridSize,
  setGroup,
  setHidden,
  setLayout,
  setLocked,
  setMessageY,
  setRow,
  setWaypoints,
  styleSelection,
  tidy,
  tidySelection,
  toggleGrid,
  ungroup,
} from '../commands';
import type { Command } from '../commands/types';
import type { ApplyOutcome, DiagramStore, RunOptions } from '../store/store';
import {
  applyPlugin,
  createRegistries,
  defaultRegistries,
  type Plugin,
  partProblems,
  pluginError,
  pluginProblems,
  type Registries,
} from './plugin';
import { createRegistry, functionsProblem, type Registry } from './registry';

/** A command under a name, so a command palette or a keyboard map can list
 *  it and run it by name. */
export interface CommandEntry {
  /** A built-in command's name (`addNode`), or `custom:<name>`. */
  readonly name: string;
  /** Takes any arguments: `runCommand` passes them through unchecked, so a
   *  host command should read them defensively. */
  readonly run: Command<never>;
  /** What a palette shows. Absent: the palette makes one from the name. */
  readonly title?: string;
  /** Whether it needs arguments to do anything (`some`) or acts on the
   *  selection with none (`none`), so a palette knows whether to list it.
   *  Absent: not said. */
  readonly args?: 'none' | 'some';
}

/** The built-in commands, by their stable names: the names they are
 *  exported under. */
export const BUILTIN_COMMANDS: Readonly<Record<string, Command<never>>> = {
  addNode,
  addRow,
  addWaypoint,
  align,
  autoLayout,
  autoLayoutSelection,
  bringForward,
  bringToFront,
  clearWaypoints,
  connect,
  connectSelected,
  deleteElements,
  distribute,
  duplicate,
  frameSelection,
  group,
  insertTemplate,
  moveBy,
  moveGroup,
  moveLayer,
  moveWaypoint,
  paste,
  patch,
  reconnect,
  relabel,
  removeRow,
  removeWaypoint,
  renameGroup,
  reorderLayer,
  resize,
  sendBackward,
  sendToBack,
  setBackground,
  setCollapsed,
  setDirection,
  setGrid,
  setGridSize,
  setGroup,
  setHidden,
  setLayout,
  setLocked,
  setMessageY,
  setRow,
  setWaypoints,
  styleSelection,
  tidy,
  tidySelection,
  toggleGrid,
  ungroup,
};

/** The built-in commands and those a host registered. */
export type CommandRegistry = Registry<CommandEntry>;

/** Why a command cannot be registered, or undefined when it can. */
export function commandProblem(entry: CommandEntry): string | undefined {
  return (
    functionsProblem(entry, ['run']) ??
    (entry.title !== undefined && typeof entry.title !== 'string'
      ? 'title must be a string'
      : entry.args !== undefined &&
          entry.args !== 'none' &&
          entry.args !== 'some'
        ? 'args must be none or some'
        : undefined)
  );
}

/** A new registry holding the built-in commands and no others. */
export function createCommandRegistry(): CommandRegistry {
  return createRegistry(
    'Command',
    commandProblem,
    Object.entries(BUILTIN_COMMANDS).map(([name, run]) => ({ name, run }))
  );
}

/** A registry for apps that need only one. Nothing reads it unless given it. */
export const defaultCommandRegistry: CommandRegistry =
  /* @__PURE__ */ createCommandRegistry();

/** Registers a host command, in `registry` or the default one. */
export function registerCommand<A>(
  name: string,
  run: Command<A>,
  options: { title?: string; args?: 'none' | 'some' } = {},
  registry: CommandRegistry = defaultCommandRegistry
): void {
  const entry: CommandEntry = { name, run };
  registry.register({
    ...entry,
    ...(options.title === undefined ? {} : { title: options.title }),
    ...(options.args === undefined ? {} : { args: options.args }),
  });
}

/** Runs the command named `name` from `registry` on `store`. Throws when no
 *  command has that name. */
export function runCommand(
  store: DiagramStore,
  registry: CommandRegistry,
  name: string,
  args?: unknown,
  options?: RunOptions
): ApplyOutcome {
  const entry = registry.get(name);
  if (!entry) throw new Error(`runCommand: no command is named ${name}`);
  return store.run(entry.run as Command<unknown>, args, options);
}

/** A plugin that also adds commands. One object serves a read-only page,
 *  through `installPlugin`, and an editor, through `installEditorPlugin`. */
export interface EditorPlugin extends Plugin {
  readonly commands?: readonly CommandEntry[];
}

/** The registries an editor uses: those of a read-only page, and commands. */
export interface EditorRegistries extends Registries {
  readonly commands: CommandRegistry;
}

/** A new set of editor registries: the built-in shapes and commands and
 *  nothing else. Given `base`, it shares those registries and adds a new
 *  command registry, so an editor can sit on a page's existing set. */
export function createEditorRegistries(
  base: Registries = createRegistries()
): EditorRegistries {
  return { ...base, commands: createCommandRegistry() };
}

/** The default registries of every kind, commands included. */
export const defaultEditorRegistries: EditorRegistries = {
  ...defaultRegistries,
  commands: defaultCommandRegistry,
};

/**
 * Installs everything a plugin adds, commands included, into `registries`
 * or the default ones: all of it, or, when any part is invalid or a name is
 * taken by something else, none of it, with an error that lists every
 * problem. Installing the same plugin again does nothing.
 */
export function installEditorPlugin(
  plugin: EditorPlugin,
  registries: EditorRegistries = defaultEditorRegistries
): void {
  const problems = pluginProblems(plugin, registries);
  partProblems(
    problems,
    'commands',
    plugin?.commands,
    registries.commands,
    commandProblem
  );
  if (problems.length)
    throw pluginError('installEditorPlugin', plugin, problems);
  applyPlugin(plugin, registries);
  for (const c of plugin.commands ?? []) registries.commands.register(c);
}
