/**
 * How a host's shape travels through Mermaid text: as a class on the node,
 * which the writer adds and the reader turns back into the shape. Mermaid
 * has no place for a shape name of its own, but every type that names
 * nodes in `class` statements, `cssClass` or `:::` carries a class.
 *
 * The class is `drawsmith-custom-` and the part of the name after
 * `custom:`, with `_` written as `__`, `.` as `_d`, `:` as `_c` and `/` as
 * `_s`, so it holds only letters, digits, `-` and `_`, which every Mermaid
 * type reads as a class name, and reads back to exactly one name. No class
 * Mermaid draws with starts with `drawsmith-`, the import keeps no class
 * of its own, and the reader takes it as a shape only where no `classDef`
 * defines it, so it cannot meet a class that styles something.
 */
import { CUSTOM_NAME_RE } from '../schema/patterns';

/** What every such class starts with. */
const PREFIX = 'drawsmith-custom-';

/** Each escape after `_`, and the character it stands for. */
const BACK: Readonly<Record<string, string>> = {
  _: '_',
  d: '.',
  c: ':',
  s: '/',
};

/** The host's shape a class carries, or undefined for any other class.
 *  The writer's half, which makes the class, is `classOfHostShape` in
 *  `write/host-shapes.ts`, kept apart so the two entries share no code. */
export function hostShapeOf(cls: string): `custom:${string}` | undefined {
  if (!cls.startsWith(PREFIX)) return undefined;
  let bad = false;
  const name: `custom:${string}` = `custom:${cls
    .slice(PREFIX.length)
    .replace(/_(.?)/g, (_, c: string) => {
      const back = BACK[c];
      if (back === undefined) bad = true;
      return back ?? '';
    })}`;
  return !bad && CUSTOM_NAME_RE.test(name) ? name : undefined;
}
