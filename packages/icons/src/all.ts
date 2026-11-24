/*
 * `@drawsmith/icons/all`: every built-in icon in one set, for pages that do
 * not mind the size. Kept out of the main entry so it is never loaded by
 * accident.
 */
import { MERMAID_ICON_ALIASES } from './aliases';
import { BUILTIN_ICONS } from './builtins';
import { createIconSet } from './set';
import type { IconSet } from './types';

export { BUILTIN_ICONS } from './builtins';

/** Every built-in icon by its name, and Mermaid's architecture names
 *  (`disk`, `internet`) as aliases. A picker lists it as "Built-in". */
export const builtinIconSet: IconSet = createIconSet(BUILTIN_ICONS, {
  aliases: MERMAID_ICON_ALIASES,
  label: 'Built-in',
});
