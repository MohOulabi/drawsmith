import type { BuiltinIcon, IconGlyph, IconSet } from './types';

/** Options for `createIconSet`. */
export interface IconSetOptions {
  /** Other names for icons in the set, as `{ alias: name }`, such as
   *  `{ disk: 'storage' }`. An alias whose name is not in the set is
   *  ignored. */
  aliases?: Readonly<Record<string, string>>;
}

/**
 * An icon set of the given built-in icons, each under its own name:
 *
 *   import { createIconSet, databaseIcon, serverIcon } from '@drawsmith/icons';
 *   const icons = createIconSet([serverIcon, databaseIcon]);
 *
 * Only the icons imported are bundled. Later icons replace earlier ones of
 * the same name.
 */
export function createIconSet(
  icons: readonly BuiltinIcon[],
  options: IconSetOptions = {}
): IconSet {
  const map = new Map<string, IconGlyph>();
  for (const icon of icons) map.set(icon.name, icon);
  for (const [alias, name] of Object.entries(options.aliases ?? {})) {
    const icon = map.get(name);
    if (icon && !map.has(alias)) map.set(alias, icon);
  }
  return {
    has: name => map.has(name),
    get: name => map.get(name),
  };
}

/** One set that tries each of `sets` in turn, so a host's icons and the
 *  built-ins can be used together. The first set that has a name wins. */
export function combineIconSets(...sets: IconSet[]): IconSet {
  const find = (name: string): IconSet | undefined =>
    sets.find(s => s.has(name));
  return {
    has: name => find(name) !== undefined,
    get: name => find(name)?.get(name),
  };
}
