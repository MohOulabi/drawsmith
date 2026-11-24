import { isUsableLink } from '../../coerce/link';
import { fmt } from '../format';
import type { SceneItem, SceneShadow } from '../scene/types';

/*
 * What the group of a scene item carries, said once. Every writer of items
 * (the SVG string, the React viewer, the canvas, the drawing from far
 * away) asks here, so a word the scene gains is taught in one place and no
 * writer falls behind the others.
 */

/** A name a shadow may have. */
const SHADOW_NAME = /^[A-Za-z0-9-]{1,32}$/;

/** The fields of an item its group is written from: an item, or the same
 *  fields held apart by a writer that keeps them as separate values. */
export type ItemTags = Pick<SceneItem, 'kind' | 'part'> & {
  id?: SceneItem['id'] | undefined;
  href?: SceneItem['href'] | undefined;
  opacity?: SceneItem['opacity'] | undefined;
  shadow?: Pick<SceneShadow, 'name'> | undefined;
};

/**
 * The attributes of an item's group, by their SVG names, in the order
 * they are written: the part as a class, the kind, the id when there is
 * one, then the opacity when the item has one, then its shadow's name
 * when it has a shadow, then `filter`, the reference to the filter that
 * draws the shadow, when the writer made one. `filter` is the id
 * `collectShadows` gave for this item in the same pass, and nothing else:
 * Safari's engine draws nothing at all for an item whose filter is not in
 * the page.
 * @internal
 */
export function itemAttributes(
  item: ItemTags,
  filter?: string
): [name: string, value: string][] {
  const out: [string, string][] = [
    ['class', `drawsmith-${item.part}`],
    ['data-drawsmith-kind', item.kind],
  ];
  if (item.id !== undefined) out.push(['data-drawsmith-id', item.id]);
  if (typeof item.opacity === 'number' && Number.isFinite(item.opacity))
    out.push(['opacity', fmt(item.opacity)]);
  const shadow = item.shadow?.name;
  if (typeof shadow === 'string' && SHADOW_NAME.test(shadow)) {
    out.push(['data-drawsmith-shadow', shadow]);
    if (filter) out.push(['filter', `url(#${filter})`]);
  }
  return out;
}

/**
 * The link an item's elements are wrapped in, as `<a href>` directly
 * inside its group, or undefined when it has none or has one a page
 * should not open (`isUsableLink` refuses it). The one guard for every
 * writer, so a scene built by hand or changed by `transformScene` is held
 * to the rule a document is.
 * @internal
 */
export function itemLink(item: Pick<ItemTags, 'href'>): string | undefined {
  const href = item.href;
  return typeof href === 'string' && isUsableLink(href) ? href : undefined;
}
