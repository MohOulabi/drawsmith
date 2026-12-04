/* A named command as a host gives one. Types only, in a file of their own
   so that code which only passes a list of commands on (a pack) can name
   the type without reaching the commands themselves. */

import type { Ability } from '../commands/policy';
import type { Command } from '../commands/types';

/** A command under a name, so a command palette or a keyboard map can list
 *  it and run it by name. */
export interface CommandEntry {
  /** A built-in command's name (`addNode`), or `custom:<name>`. */
  readonly name: string;
  /** Takes any arguments: `runCommand` passes them through unchecked, so a
   *  host command should read them defensively. */
  readonly run: Command<never>;
  /** What a palette shows. Absent: the palette makes one from the name. */
  readonly label?: string;
  /** Whether it needs arguments to do anything (true) or acts on the
   *  selection with none (false), so a palette knows whether to list it.
   *  Absent: not said. */
  readonly takesArgs?: boolean;
  /** The switches a host's command needs on to run (see `Ability`): while
   *  one of them is off it is refused as a built-in command that switch
   *  governs is, with the same reason, by `runCommand`, the editor's keys
   *  and `useCommand` alike. Name every one the command's change falls
   *  under: `move` for places and bends, `resize` for sizes, `rotate`
   *  for angles, `connect` for a line's ends, `editText` for words,
   *  `delete` for removing. The
   *  host's `canConnect` is not asked: only the command knows which lines
   *  it would make. Absent or empty: no switch governs it, and only
   *  `readOnly` keeps it from running. A built-in command's switch is in
   *  `ABILITY_COMMANDS`, and its entry needs none. */
  readonly needs?: readonly Ability[] | undefined;
}
