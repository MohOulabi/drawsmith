/* Packs: a set of a host's own definitions that belong together, such as a
   team's shapes with the rules and commands that go with them. A pack is
   only the lists every consumer already takes, so combining packs is
   joining lists: there is no pack object to register and nothing to load. */

import type { Kind } from '../kinds/kind';
import type { CommandEntry } from '../parts/command-entry';
import type { LayoutEngine } from '../parts/layouts';
import type { Rule } from '../parts/rules';
import { definitionsError } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { combineIcons, type IconSet } from './icons';

/**
 * A host's own definitions that belong together: the lists a consumer
 * takes as `shapes`, `layouts`, `kinds`, `rules` and `commands`, and the
 * `icons`
 * its shapes draw. Every part is optional, so a pack of shapes alone is a
 * pack.
 */
export interface Pack {
  /** Shapes, `custom:<name>`. */
  readonly shapes?: readonly ShapeDefinition[] | undefined;
  /** Layouts, `custom:<name>`. */
  readonly layouts?: readonly LayoutEngine[] | undefined;
  /** Diagram kinds, `custom:<name>`. */
  readonly kinds?: readonly Kind[] | undefined;
  /** Document checks, `custom:<name>`. */
  readonly rules?: readonly Rule[] | undefined;
  /** Commands, `custom:<name>`. */
  readonly commands?: readonly CommandEntry[] | undefined;
  /** The icons its nodes are drawn with. */
  readonly icons?: IconSet | undefined;
}

const LISTS = ['shapes', 'layouts', 'kinds', 'rules', 'commands'] as const;

/**
 * Several packs as one: each list is the packs' lists joined in the order
 * given, and the icons are the packs' sets made one by `combineIcons`, the
 * first that has a name winning. Spread the result into a consumer's
 * options, or pass its lists one by one. A list no pack gives is left
 * out, and so are the icons when no pack has any.
 *
 * A name two definitions of one kind share is refused, as a list that
 * holds a name twice is: this throws the error such a list gives, naming
 * each repeat with the packs it came from, and combines nothing. What
 * else may be wrong with a definition is found when the lists are used.
 *
 * Call it once and keep the result, since each list is checked and made
 * ready once per array.
 */
export function combinePacks(packs: readonly Pack[]): Pack {
  const out: {
    -readonly [K in keyof Pack]: Pack[K];
  } = {};
  const problems: string[] = [];
  for (const key of LISTS) {
    const joined: { name: string }[] = [];
    const from = new Map<unknown, number>();
    packs.forEach((pack, i) => {
      for (const entry of pack[key] ?? []) {
        const name = (entry as { name?: unknown } | undefined)?.name;
        const first = from.get(name);
        if (first === undefined) from.set(name, i);
        else
          problems.push(
            `${key}[${joined.length}]: ${name} appears twice (${
              first === i ? '' : `packs[${first}] and `
            }packs[${i}])`
          );
        joined.push(entry);
      }
    });
    if (joined.length) out[key] = joined as never;
  }
  if (problems.length) throw definitionsError(problems);
  const sets = packs.flatMap(pack => (pack.icons ? [pack.icons] : []));
  if (sets.length) out.icons = sets.length === 1 ? sets[0] : combineIcons(sets);
  return out;
}
