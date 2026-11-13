// The icon sets the drawing scripts draw with, by name, so inputs stay
// plain JSON that crosses into Node, Bun and Chrome: `builtin` is every
// built-in icon of @drawsmith/icons (a dev-time dependency of these
// scripts only; the engine never imports it), the others are the small
// hand-made sets of the golden tests.
import { builtinIconSet } from '../../../../icons/src/all.ts';
import type { IconSet } from '../../../src/svg/icons.ts';
import { TEST_ICON_SETS } from '../../../src/svg/test-icons.ts';

/** The set called `name`, or undefined for none. */
export function iconSetNamed(name: string | undefined): IconSet | undefined {
  if (name === undefined) return undefined;
  if (name === 'builtin') return builtinIconSet;
  const set = TEST_ICON_SETS[name];
  if (!set) throw new Error(`no icon set called ${name}`);
  return set;
}
