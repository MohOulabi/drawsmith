/* The commands a kind brings, as an editor reads them. Types and one
   list: only code that edits imports this, so the kind object itself
   names no command type. */

import type { DeleteArgs } from '../commands/elements';
import type { DuplicateArgs, PasteArgs } from '../commands/insert';
import type { CanConnect } from '../commands/policy';
import type { CommandContext, CommandResult } from '../commands/types';
import type { DiagramNode } from '../model/types';
import type { Op } from '../ops/types';
import type { CommandEntry } from '../parts/command-entry';
import type { KindLookContext } from '../svg/measure/kind-look';
import type { AnyKindTypes, KindUnit } from './kind';
import type { KindLook } from './look';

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

/**
 * What a kind's own form of a built-in command reads (`deleteElements`,
 * `duplicate`, `paste` in its `commands`): a kind's command's context,
 * with the built-in it stands in for, to run on its own terms.
 */
export interface KindFormContext<A> extends KindCommandContext {
  /**
   * The built-in command, run with `args` on the document as `before`
   * leaves it, and its result with `before` ahead of its ops and `after`
   * behind them: one batch, one undo step. So a form changes what the
   * built-in finds first (a delete that moves a stage's milestones to the
   * stage before, then deletes the stage, takes none of them), or adds
   * to what it did. Nothing to do when `before` cannot be applied.
   */
  builtin(
    args: A,
    around?: { readonly before?: readonly Op[]; readonly after?: readonly Op[] }
  ): CommandResult;
}

/** A kind's own form of a built-in command: a `KindCommand` whose `run`
 *  is given the built-in to call (`KindFormContext`). */
export interface KindForm<A> extends Omit<KindCommand<A>, 'run'> {
  /** The change, in the built-in's place; see `KindCommand.run`. */
  run(ctx: KindFormContext<A>, args: A): CommandResult;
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
 * one unit of the kind, whoever ran it, and `ctx.builtin` runs the
 * built-in itself, before or after ops of its own (`KindFormContext`).
 * The switch that governs the built-in governs it too. Outside that (a selection across units, or
 * the unit itself selected with other things) the built-in runs, and
 * `editing.needs` is what keeps the kind's data whole. No other built-in
 * command's name may be used.
 */
export interface KindCommands {
  readonly deleteElements?: KindForm<DeleteArgs>;
  readonly duplicate?: KindForm<DuplicateArgs>;
  readonly paste?: KindForm<PasteArgs>;
  readonly [name: string]: KindCommand<never> | undefined;
}

/**
 * The parts of a kind only an editor or the drawing steps call, typed as
 * they are given: write a kind as `defineKind<KindTypes>({ ... })`, and
 * its `look` is given a `KindLookContext`, its `canConnect` is a
 * `CanConnect`, and its `commands` are `KindCommands`, each with no cast.
 * The library's `mindMap` and `sequence` are made so, and a kind started
 * from one of them takes these types with no argument.
 */
export interface KindTypes extends AnyKindTypes {
  /** `Kind.look`, given the unit it is asked in. */
  readonly look: (
    node: DiagramNode,
    ctx: KindLookContext
  ) => KindLook | undefined;
  /** `Kind.canConnect`. */
  readonly canConnect: CanConnect;
  /** `Kind.commands`. */
  readonly commands: KindCommands;
}
