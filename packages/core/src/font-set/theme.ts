// The theme a font set's keys give. The work is the theme's own
// (`theme/font-keys.ts`), so the viewer and the editor do the same without
// loading this entry; this is the name a host calls.

import { fontSetTheme as withKeys } from '../theme/font-keys';
import type { Theme } from '../theme/theme';
import type { FontSet } from './set';

/** `theme` with each key the set gives set to its family first, then the
 *  key's stack as it was; the same theme object when the set gives none.
 *  Applying it twice changes nothing more. */
export function fontSetTheme(set: FontSet, theme: Theme): Theme {
  return withKeys(set, theme);
}
