import type { SceneItem } from '../scene/types';

/*
 * What a standalone drawing needs to know of the shadows its items cast.
 * The shadows themselves are drawn into the items by the builder (see
 * `castShadows`), so a writer draws them as it draws any other element;
 * only the colours of those it uses go into its stylesheet.
 */

const NAME = /^[A-Za-z0-9-]{1,32}$/;

/** FNV-1a over UTF-16 code units, as 8 hex digits.
 *  @internal */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/**
 * The names of the shadows `items` carry, each once, in the order first
 * met: what a standalone drawing needs colours for.
 * @internal
 */
export function shadowNames(
  items: readonly Pick<SceneItem, 'shadow'>[]
): string[] {
  const names: string[] = [];
  for (const { shadow } of items)
    if (shadow && NAME.test(shadow.name) && !names.includes(shadow.name))
      names.push(shadow.name);
  return names;
}
