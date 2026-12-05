/* The commands a kind brings, as an editor reads them. Types and one
   list: only code that edits imports this, so the kind object itself
   names no command type. */

import type { DeleteArgs } from '../commands/elements';
import type { DuplicateArgs, PasteArgs } from '../commands/insert';
import type { CommandContext, CommandResult } from '../commands/types';
import type { CommandEntry } from '../parts/command-entry';
import type { KindUnit } from './kind';

/**
 * What a kind's command reads: what every command reads, with the unit
 * of the kind it runs in. The ops it returns are applied to the whole
 * document (`doc`), and `unit` is the kind's own part of it. A command
 * has no drawing: where things are drawn is not here, and a command that
 * needs boxes takes them in its arguments (`DrawnBoxesArgs`), as the
 * built-in ones do.
 */
export interface KindCommandContext extends CommandContext {
  /** The unit the command runs in: the one the whole selection lies in,
   *  or with nothing selected the document itself when it is of the
   *  kind, else the only unit of the kind the document holds. */
  readonly unit: KindUnit;
}

/**
 * One command of a kind: a named, pure change, run through the store as
 * every command is, as one undo step. It runs only in a unit of its
 * kind: with a selection that lies in none, or in more than one, it does
 * nothing. Its name in words is the kind's word under its short name
 * (`Kind.words`).
 */
export interface KindCommand<A = never>
  extends Omit<CommandEntry, 'name' | 'run' | 'label'> {
  /** The change: the state and some arguments in, a batch of ops and the
   *  selection that follows out. With no ops and a selection it only
   *  selects, storing no step: bound to an arrow, that is a walk between
   *  the kind's things. */
  run(ctx: KindCommandContext, args: A): CommandResult;
}

/** The built-in commands a kind may give its own form of, which then
 *  runs in their place inside the kind's units. */
export const REPLACEABLE_COMMANDS = [
  'deleteElements',
  'duplicate',
  'paste',
] as const;

/** One of the built-in commands a kind may give its own form of. */
export type ReplaceableCommand = (typeof REPLACEABLE_COMMANDS)[number];

/**
 * A kind's commands, by a short name. A command named `addAfter` in the
 * kind `custom:timeline` is run as `custom:timeline/addAfter`, by
 * `runCommand`, `useCommand`, a key or a menu, beside the built-in ones.
 *
 * A short name that is one of `REPLACEABLE_COMMANDS` is the kind's own
 * form of that built-in command: it takes the built-in's arguments, gets
 * no name of its own, and runs in the built-in's place whenever
 * everything the command acts on (for `paste`, the selection) lies in
 * one unit of the kind, whoever ran it. The switch that governs the
 * built-in governs it too. Outside that (a selection across units, or
 * the unit itself selected with other things) the built-in runs, and
 * `editing.needs` is what keeps the kind's data whole. No other built-in
 * command's name may be used.
 */
export interface KindCommands {
  readonly deleteElements?: KindCommand<DeleteArgs>;
  readonly duplicate?: KindCommand<DuplicateArgs>;
  readonly paste?: KindCommand<PasteArgs>;
  readonly [name: string]: KindCommand<never> | undefined;
}
