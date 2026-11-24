import type { BuiltinIcon, IconGlyph, IconSet } from './types';

/** Options for `createIconSet`. */
export interface IconSetOptions {
  /** Other names for icons in the set, as `{ alias: name }`, such as
   *  `{ disk: 'storage' }`. An alias whose name is not in the set is
   *  ignored. */
  aliases?: Readonly<Record<string, string>>;
  /** What an icon picker shows for the set. Absent: the set has no label
   *  and a picker names it as it likes. */
  label?: string;
}

/**
 * An icon set of the given built-in icons, each under its own name:
 *
 *   import { createIconSet, databaseIcon, serverIcon } from '@drawsmith/icons';
 *   const icons = createIconSet([serverIcon, databaseIcon]);
 *
 * Only the icons imported are bundled. Later icons replace earlier ones of
 * the same name. A picker is offered each icon once, under its own name and
 * in the order given; aliases are drawn and not offered.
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
  const names = [...new Set(icons.map(icon => icon.name))];
  return {
    has: name => map.has(name),
    get: name => map.get(name),
    label: options.label,
    names: () => names,
  };
}
