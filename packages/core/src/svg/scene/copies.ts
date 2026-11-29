import type { SceneElement } from './types';

/*
 * The group of copies that draws an item's shadow (see `castShadows`),
 * told apart in one way. It is the item's first element, under the rest,
 * and it is not part of the item for measuring: hit tests, fitting, the
 * selection's extent and anything that reads an item's elements by their
 * place skip it.
 */

/** The class of the group of copies that draws an item's shadow. */
export const SHADOW_COPIES_CLASS = 'drawsmith-shadow-copies';

/** Whether `el` is the group of copies that draws its item's shadow: a
 *  group carrying `data-drawsmith-shadow-copies`.
 *  @internal */
export function isShadowCopies(el: SceneElement | undefined): boolean {
  return (
    el?.type === 'g' && typeof el['data-drawsmith-shadow-copies'] === 'string'
  );
}

/** `elements` without the group of copies: what an item draws of its
 *  own. The same array when it has none.
 *  @internal */
export function ownElements(elements: SceneElement[]): SceneElement[] {
  return isShadowCopies(elements[0]) ? elements.slice(1) : elements;
}
