import { isUsableLink } from '../../coerce/link';
import { fmt } from '../format';
import type {
  SceneElement,
  SceneItem,
  SceneShadow,
  SceneTextRun,
} from '../scene/types';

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
  rotation?: SceneItem['rotation'] | undefined;
};

/**
 * The attributes of an item's group, by their SVG names, in the order
 * they are written: the part, the kind, the id when there is one, then
 * the opacity when the item has one, then its shadow's name when it has
 * a shadow. The shadow itself is drawn among the item's
 * elements, as every writer draws them.
 * @internal
 */
export function itemAttributes(
  item: ItemTags
): [name: string, value: string][] {
  const out: [string, string][] = [
    ['data-drawsmith-part', item.part],
    ['data-drawsmith-kind', item.kind],
  ];
  if (item.id !== undefined) out.push(['data-drawsmith-id', item.id]);
  if (typeof item.opacity === 'number' && Number.isFinite(item.opacity))
    out.push(['opacity', fmt(item.opacity)]);
  const shadow = item.shadow?.name;
  if (typeof shadow === 'string' && SHADOW_NAME.test(shadow))
    out.push(['data-drawsmith-shadow', shadow]);
  return out;
}

/**
 * The turn an item's elements are drawn with, as the `transform` of one
 * group directly round them, inside the item's link when it has one:
 * `rotate(angle x y)`. Undefined when the item is not turned, so an
 * unturned item is written exactly as before. An angle that is not a
 * finite number, or comes to a whole turn, is no turn.
 * @internal
 */
export function itemRotation(
  item: Pick<ItemTags, 'rotation'>
): string | undefined {
  const r = item.rotation;
  if (
    !r ||
    !Number.isFinite(r.angle) ||
    !Number.isFinite(r.x) ||
    !Number.isFinite(r.y)
  )
    return undefined;
  const angle = fmt(((r.angle % 360) + 360) % 360);
  if (angle === '0' || angle === '360') return undefined;
  return `rotate(${angle} ${fmt(r.x)} ${fmt(r.y)})`;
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

/**
 * The link a run of text opens, or undefined when it has none a page
 * should open: the same guard as an item's.
 * @internal
 */
export function runLink(run: Pick<SceneTextRun, 'href'>): string | undefined {
  const href = run.href;
  return typeof href === 'string' && isUsableLink(href) ? href : undefined;
}

/**
 * An item's elements parted for its link: those its `<a href>` wraps, and
 * the lines of text holding a linked run, which are written after the link
 * and inside the item's group, since a link may not hold another. The
 * item's own link then covers its shape and the rest of its words. An item
 * with no link, or no linked run, has every element inside.
 * @internal
 */
export function linkParts(
  item: Pick<SceneItem, 'href' | 'elements'>
): [inside: SceneElement[], outside: SceneElement[]] {
  if (itemLink(item) === undefined) return [item.elements, []];
  const inside: SceneElement[] = [];
  const outside: SceneElement[] = [];
  for (const el of item.elements)
    (el.type === 'text' && el.runs?.some(r => runLink(r) !== undefined)
      ? outside
      : inside
    ).push(el);
  return [inside, outside];
}

/** What a gradient's id may hold. */
const GRADIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** What a paint that names a gradient looks like: the reference, then the
 *  colour painted without it. */
const GRADIENT_PAINT = /^url\(#([A-Za-z0-9_-]{1,64})\)/;

/**
 * A gradient's id as a writer writes it, with `scope`, its drawing's own
 * prefix, before the scene's id; undefined for an id a gradient may not
 * have, which the writer then leaves out with its gradient.
 * @internal
 */
export function gradientId(id: string, scope: string): string | undefined {
  return GRADIENT_ID.test(id) ? `${scope}${id}` : undefined;
}

/**
 * A `fill` or `stroke` as a writer writes it: a reference to a gradient
 * given `scope` before its id, as `gradientId` gives the gradient, and any
 * other paint as it is.
 * @internal
 */
export function scopedPaint(paint: string, scope: string): string {
  return scope === ''
    ? paint
    : paint.replace(GRADIENT_PAINT, `url(#${scope}$1)`);
}
