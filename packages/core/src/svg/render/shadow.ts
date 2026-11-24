import { fmt } from '../format';
import type { SceneItem, SceneShadow } from '../scene/types';

/*
 * The filter that draws an item's shadow, said once for every writer of
 * items. A shadow is one `<filter>` holding one `feDropShadow`, with its
 * region in units of the item's own box, so the renderer measures the
 * item and nothing here has to. Items whose shadows are alike and whose
 * boxes ask for the same room share a filter.
 *
 * A reference to a filter that is not in the page draws nothing at all in
 * Safari's engine, the item included. So a writer asks `collectShadows`
 * for each item's filter in the loop that writes the item, and writes
 * every filter it was given an id for: an id never comes from anywhere
 * else.
 */

/** One `<filter>`, ready to write: its id, its region as the `x`, `y`,
 *  `width` and `height` attributes, and its one `feDropShadow`. */
export interface ShadowFilter {
  id: string;
  x: string;
  y: string;
  width: string;
  height: string;
  dx: string;
  dy: string;
  stdDeviation: string;
  /** The `flood-color`: the shadow's colour, as the scene names it. */
  color: string;
}

const NAME = /^[A-Za-z0-9-]{1,32}$/;

/** The least and the most room a filter's region leaves round its item,
 *  as powers of two of the item's width or height. */
export const SHADOW_ROOM: readonly [least: number, most: number] = [-6, 6];

/** FNV-1a over UTF-16 code units, as 8 hex digits.
 *  @internal */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

function room(k: unknown): k is number {
  return (
    typeof k === 'number' &&
    Number.isInteger(k) &&
    k >= SHADOW_ROOM[0] &&
    k <= SHADOW_ROOM[1]
  );
}

/**
 * The filter that draws `shadow`, with ids starting `prefix`, or
 * undefined for a record that cannot be drawn: one the builder gave no
 * room (it found nothing with a width and a height to cast from), a name
 * that is not letters, digits and hyphens, or a number that is not one.
 * The id is made from the record and the prefix alone, and says
 * everything the filter holds, so two records get one id only when they
 * are drawn the same.
 */
function filterOf(
  shadow: SceneShadow | undefined,
  prefix: string
): ShadowFilter | undefined {
  if (!shadow || typeof shadow.name !== 'string' || !NAME.test(shadow.name))
    return undefined;
  const { x, y, blur, color } = shadow;
  if (![x, y, blur].every(Number.isFinite) || blur < 0) return undefined;
  if (typeof color !== 'string' || !color) return undefined;
  const [kx, ky] = shadow.room ?? [];
  if (!room(kx) || !room(ky)) return undefined;
  const key = hash(`${fmt(x)} ${fmt(y)} ${fmt(blur)} ${color}`);
  const id = `shadow-${shadow.name}-${kx + 6}-${ky + 6}-${key}`;
  /* Powers of two from 1/64 to 64 are written exactly and briefly as
     they are; rounding them to hundredths would shrink some regions. */
  return {
    id: prefix ? `${prefix}-${id}` : id,
    x: String(-(2 ** kx)),
    y: String(-(2 ** ky)),
    width: String(1 + 2 * 2 ** kx),
    height: String(1 + 2 * 2 ** ky),
    dx: fmt(x),
    dy: fmt(y),
    /* A blur radius as CSS counts it is twice the deviation. */
    stdDeviation: fmt(blur / 2),
    color,
  };
}

/** The filters one writer has handed out ids for. */
export interface ShadowFilters {
  /** The id of the filter that draws `shadow`, to write as the item's
   *  `filter`, or undefined when it draws none. Asking is what puts the
   *  filter in `filters`. */
  of(shadow: SceneShadow | undefined): string | undefined;
  /** Every filter an id was given for, each once, in the order first
   *  asked for. */
  readonly filters: readonly ShadowFilter[];
}

/**
 * Starts the list of filters for one drawing whose ids start `prefix`
 * (none: bare names, for a writer that puts its own in afterwards). A
 * writer makes one per pass over its items, asks it for each item as it
 * writes it, and then writes `filters` inside the same `<svg>`.
 * @internal
 */
export function collectShadows(prefix: string): ShadowFilters {
  const filters: ShadowFilter[] = [];
  const seen = new Set<string>();
  return {
    filters,
    of(shadow) {
      const filter = filterOf(shadow, prefix);
      if (!filter) return undefined;
      if (!seen.has(filter.id)) {
        seen.add(filter.id);
        filters.push(filter);
      }
      return filter.id;
    },
  };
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
