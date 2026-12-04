/* Named commands: the built-ins and a host's own. Editing code: this file
   is reached only through `@drawsmith/core/edit`. */

import {
  addChild,
  addConnectedNode,
  addMessage,
  addNode,
  addRow,
  addSibling,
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
  indent,
  insertTemplate,
  matchSize,
  mergeEnds,
  moveBy,
  moveGroup,
  moveLane,
  moveLifeline,
  moveMessage,
  moveSibling,
  moveUnder,
  moveWaypoint,
  outdent,
  paste,
  patch,
  reconnect,
  relabel,
  removeRow,
  removeWaypoint,
  renameGroup,
  reorderByOne,
  reorderElement,
  resize,
  resizeBy,
  resizeSelection,
  reverseEdge,
  rotate,
  sendBackward,
  sendToBack,
  separateEnds,
  setBackdrop,
  setBackground,
  setCollapsed,
  setDirection,
  setDocIcon,
  setFrame,
  setGrid,
  setGridSize,
  setGroup,
  setHidden,
  setLabelAt,
  setLayout,
  setLocked,
  setMessageY,
  setRow,
  setStack,
  setWaypoints,
  styleSelection,
  tidy,
  tidySelection,
  toggleGrid,
  ungroup,
} from '../commands';
import { ABILITIES } from '../commands/policy';
import type { Command } from '../commands/types';
import type { ApplyResult, DiagramStore, RunOptions } from '../store/store';
import type { CommandEntry } from './command-entry';
import {
  functionsProblem,
  listProblems,
  type Registry,
  registryFor,
} from './registry';

export type { CommandEntry } from './command-entry';

/** The built-in commands, by their stable names: the names they are
 *  exported under. */
export const BUILTIN_COMMANDS: Readonly<Record<string, Command<never>>> = {
  addChild,
  addConnectedNode,
  addMessage,
  addNode,
  addRow,
  addSibling,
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
  indent,
  insertTemplate,
  matchSize,
  moveBy,
  moveGroup,
  moveLane,
  moveLifeline,
  moveMessage,
  reorderByOne,
  moveSibling,
  moveUnder,
  moveWaypoint,
  outdent,
  paste,
  patch,
  reconnect,
  relabel,
  removeRow,
  removeWaypoint,
  renameGroup,
  reorderElement,
  resize,
  resizeBy,
  rotate,
  resizeSelection,
  reverseEdge,
  mergeEnds,
  separateEnds,
  sendBackward,
  sendToBack,
  setBackdrop,
  setBackground,
  setCollapsed,
  setDirection,
  setDocIcon,
  setFrame,
  setGrid,
  setGridSize,
  setGroup,
  setHidden,
  setLabelAt,
  setLayout,
  setLocked,
  setMessageY,
  setRow,
  setStack,
  setWaypoints,
  styleSelection,
  tidy,
  tidySelection,
  toggleGrid,
  ungroup,
};

/** The built-in commands and those a host gave, by name. */
export type CommandRegistry = Registry<CommandEntry>;

/** Why a host's command cannot be used, or undefined when it can. */
export function commandProblem(entry: CommandEntry): string | undefined {
  const name = (entry as { name?: unknown } | undefined)?.name;
  if (typeof name === 'string' && Object.hasOwn(BUILTIN_COMMANDS, name))
    return `${name} is a built-in command; host commands are named custom:<name>`;
  return (
    functionsProblem(entry, ['run']) ??
    (entry.label !== undefined && typeof entry.label !== 'string'
      ? 'label must be a string'
      : entry.takesArgs !== undefined && typeof entry.takesArgs !== 'boolean'
        ? 'takesArgs must be true or false'
        : entry.needs !== undefined && !isAbilityList(entry.needs)
          ? `needs must be a list of ${ABILITIES.slice(0, -1).join(', ')} and ${ABILITIES.at(-1)}`
          : undefined)
  );
}

function isAbilityList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(a => (ABILITIES as readonly unknown[]).includes(a))
  );
}

/** Every problem that keeps a list of commands from being used.
 *  @internal */
export function commandListProblems(list: unknown): string[] {
  return listProblems('commands', list, commandProblem);
}

/** The registry for a host's list of commands: the built-ins, then the
 *  list; see `registryFor`. @internal */
export const commandRegistry: (
  list?: readonly CommandEntry[]
) => CommandRegistry = /* @__PURE__ */ registryFor(
  'commands',
  commandProblem,
  Object.entries(BUILTIN_COMMANDS).map(([name, run]) => ({ name, run }))
);

/** Runs the command named `name`, a built-in or one of `commands`, on
 *  `store`. Throws when no command has that name, or when the list cannot
 *  be used. */
export function runCommand(
  store: DiagramStore,
  commands: readonly CommandEntry[] | undefined,
  name: string,
  args?: unknown,
  options?: RunOptions
): ApplyResult {
  const entry = commandRegistry(commands).get(name);
  if (!entry) throw new Error(`runCommand: no command is named ${name}`);
  return store.run(entry.run as Command<unknown>, args, {
    command: name,
    needs: entry.needs,
    ...options,
  });
}
