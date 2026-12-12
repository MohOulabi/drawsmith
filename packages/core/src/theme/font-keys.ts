// The theme a font set's keys give: `{ mono: 'Brand Mono' }` puts the family
// first in the theme's stack for the key, so the engine measures text set
// in `mono` with the family's face, the scene draws it with the key's
// variable, the scoped and embedded CSS carry the new stack, and the
// exporter keeps the family. Here beside the theme, taking only the keys,
// so drawing code reaches it without loading the font set's entry, and
// published from `@drawsmith/core/theme`.

import type { FontKey } from '../model/types';
import type { Theme } from './theme';

function quoted(name: string): string {
  return name.includes("'") ? `"${name.replace(/"/g, '')}"` : `'${name}'`;
}

/** `theme` with each key the set gives set to its family first, then the
 *  key's stack as it was; the same theme object when the set gives none.
 *  Applying it twice changes nothing more. `set` is a font set from
 *  `createFontSet` in `@drawsmith/core/font-set`, or anything with its
 *  `keys`. */
export function fontSetTheme(
  set: { readonly keys: Partial<Record<FontKey, string>> },
  theme: Theme
): Theme {
  const keys = Object.entries(set.keys) as [FontKey, string][];
  if (!keys.length) return theme;
  const fonts = { ...theme.fonts };
  // a theme the set was applied to already is kept as it is
  for (const [k, family] of keys)
    if (!theme.fonts[k].startsWith(quoted(family)))
      fonts[k] = `${quoted(family)}, ${theme.fonts[k]}`;
  return { ...theme, fonts };
}
