import { type Colors, embeddedCss } from '../../theme/css';
import { DEFAULT_THEME, type Theme } from '../../theme/theme';
import { fmt } from '../format';
import type { Scene, SceneElement, SceneItem } from '../scene/types';
import { itemAttributes, itemLink } from './item';
import {
  collectShadows,
  hash,
  type ShadowFilter,
  type ShadowFilters,
  shadowNames,
} from './shadow';

/** How a scene is written out. */
export interface RenderSvgOptions {
  /**
   * Prefix of the ids in the SVG (the root element's, its title's and its
   * description's). Absent: `drawsmith-` and a hash of the drawing, so two
   * different diagrams on one page never clash and the same diagram always
   * gets the same ids. Pass one when the same diagram appears twice on a
   * page. Letters, digits, `-` and `_` only; anything else is dropped.
   */
  idPrefix?: string;
  /**
   * Which colours the SVG carries in its own `<style>`: `system` (light,
   * and dark when the reader prefers it), `light`, `dark`, or `page` to
   * take them from the page (`@drawsmith/core/theme.css`, or the host's own
   * variables). Absent: `system`, so the string looks right on its own.
   */
  colors?: Colors;
  /** The theme whose colours are embedded. Absent: the default theme. */
  theme?: Theme;
  /** Whether to paint the background. Absent: true. */
  background?: boolean;
  /** The accessible name. Absent: the scene's. */
  title?: string;
  /** The accessible description. Absent: the scene's. */
  description?: string;
}

/** Escapes text for an attribute value or element content. */
export function escapeText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/*
 * Attributes in the order they are written, per element type, as the scene
 * spells them and as SVG does. Writing from these lists rather than from the
 * records' key order keeps the output stable however a record was built
 * (or passed through JSON).
 */
const ATTRS: Record<string, [string, string][]> = {
  path: [
    ['d', 'd'],
    ['fill', 'fill'],
    ['fillRule', 'fill-rule'],
    ['stroke', 'stroke'],
    ['strokeWidth', 'stroke-width'],
    ['strokeDasharray', 'stroke-dasharray'],
    ['strokeLinecap', 'stroke-linecap'],
    ['strokeLinejoin', 'stroke-linejoin'],
    ['opacity', 'opacity'],
  ],
  line: [
    ['x1', 'x1'],
    ['y1', 'y1'],
    ['x2', 'x2'],
    ['y2', 'y2'],
    ['stroke', 'stroke'],
    ['strokeWidth', 'stroke-width'],
    ['strokeDasharray', 'stroke-dasharray'],
    ['opacity', 'opacity'],
  ],
  text: [
    ['x', 'x'],
    ['y', 'y'],
    ['fill', 'fill'],
    ['fontFamily', 'font-family'],
    ['fontSize', 'font-size'],
    ['fontWeight', 'font-weight'],
    ['fontStyle', 'font-style'],
    ['textAnchor', 'text-anchor'],
    ['direction', 'direction'],
    ['className', 'class'],
    ['opacity', 'opacity'],
  ],
  g: [
    ['className', 'class'],
    ['data-drawsmith-shape', 'data-drawsmith-shape'],
    ['transform', 'transform'],
    ['opacity', 'opacity'],
  ],
};

function attrs(el: SceneElement): string {
  const rec = el as unknown as Record<string, unknown>;
  let out = '';
  for (const [key, name] of ATTRS[el.type] ?? []) {
    const v = rec[key];
    if (v === undefined || v === null) continue;
    const value = typeof v === 'number' ? fmt(v) : String(v);
    out += ` ${name}="${escapeText(value)}"`;
  }
  return out;
}

/** One element record, and its children, as SVG markup. A record of a
 *  type this release does not know is left out: a newer scene may hold
 *  one, and its attributes and content are not known here.
 *  @internal */
export function elementToSvg(el: SceneElement): string {
  if (el.type === 'g')
    return `<g${attrs(el)}>${el.children.map(elementToSvg).join('')}</g>`;
  if (el.type === 'text')
    return `<text${attrs(el)}>${escapeText(el.text)}</text>`;
  if (el.type === 'path' || el.type === 'line')
    return `<${el.type}${attrs(el)}/>`;
  return '';
}

/**
 * Writes one item onto `out`, asking `shadows` for its filter as it does.
 * `out` is the markup in pieces: text at the even places and, at the odd
 * ones, the name of a filter where a reference to it is written, which
 * still lacks the root's id in front.
 */
function itemToSvg(
  item: SceneItem,
  shadows: ShadowFilters,
  out: string[]
): void {
  let text = '<g';
  const filter = shadows.of(item.shadow);
  for (const [name, value] of itemAttributes(item, filter)) {
    if (name === 'filter' && filter !== undefined) {
      out[out.length - 1] += `${text} filter="url(#`;
      out.push(filter, '');
      text = ')"';
    } else text += ` ${name}="${escapeText(value)}"`;
  }
  const inner = item.elements.map(elementToSvg).join('');
  const href = itemLink(item);
  out[out.length - 1] +=
    `${text}>` +
    (href === undefined
      ? inner
      : `<a href="${escapeText(href)}">${inner}</a>`) +
    '</g>';
}

/**
 * One shadow filter as markup, under the id given. The filter works in
 * the colours as written: left to a filter's default, linear light, the
 * item's own dark colours come back a level off where eight bits cannot
 * hold them, and a shadowed node would differ from its neighbour.
 * @internal
 */
export function shadowFilterSvg(filter: ShadowFilter, id: string): string {
  return (
    `<filter id="${escapeText(id)}" x="${filter.x}" y="${filter.y}"` +
    ` width="${filter.width}" height="${filter.height}">` +
    `<feDropShadow dx="${filter.dx}" dy="${filter.dy}"` +
    ` stdDeviation="${filter.stdDeviation}"` +
    ` flood-color="${escapeText(filter.color)}"` +
    ' color-interpolation-filters="sRGB"/></filter>'
  );
}

/** Keeps a stylesheet from closing its element or starting an entity. */
function safeCss(css: string): string {
  return css.replace(/</g, '\\3c ').replace(/&/g, '\\26 ');
}

/**
 * A scene as a complete, standalone `<svg>` string.
 *
 * The `viewBox` is the scene's (everything drawn, with the canvas padding)
 * and the width and height match it, so the drawing is one canvas unit per
 * pixel unless the page scales it. Every number goes through one formatter,
 * attributes are written in a fixed order and text is escaped, so the same
 * scene gives the same bytes in every engine.
 */
export function renderSvg(
  scene: Scene,
  options: RenderSvgOptions = {}
): string {
  const theme = options.theme ?? DEFAULT_THEME;
  const colors = options.colors ?? 'system';
  const title = options.title ?? scene.title;
  const description = options.description ?? scene.description;
  const items =
    options.background === false
      ? scene.items.filter(i => i.part !== 'background')
      : scene.items;
  /* Each item is written once, in pieces, with the bare name of its
     filter where a reference goes. The root's id is a hash of the pieces
     joined, and is then put in front of each name: the filters written
     below are the ones these items asked for, under the ids they name. */
  const shadows = collectShadows('');
  const pieces: string[] = [''];
  for (const item of items) itemToSvg(item, shadows, pieces);
  const names = shadowNames(items);
  const given = options.idPrefix?.replace(/[^A-Za-z0-9_-]/g, '');
  /* The same drawing with other colours is another diagram: its embedded
     style must not reach the first one's elements. */
  const id =
    given ||
    `drawsmith-${hash(`${embeddedCss(theme, colors, '', names)}\u0000${title}\u0000${description}\u0000${pieces.join('')}`)}`;
  const body = pieces.map((p, i) => (i % 2 ? `${id}-${p}` : p)).join('');
  const defs = shadows.filters.length
    ? `<defs>${shadows.filters.map(f => shadowFilterSvg(f, `${id}-${f.id}`)).join('')}</defs>`
    : '';
  const vb = scene.viewBox;
  const css = embeddedCss(theme, colors, id, names);
  const font = `var(--drawsmith-font,${theme.fonts.sans})`;
  const style = `font-family:${font};font-feature-settings:'calt' 0,'liga' 0;direction:ltr`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" class="drawsmith-diagram"` +
    ` viewBox="${fmt(vb.x)} ${fmt(vb.y)} ${fmt(vb.w)} ${fmt(vb.h)}"` +
    ` width="${fmt(vb.w)}" height="${fmt(vb.h)}"` +
    ` role="img" aria-labelledby="${id}-title ${id}-desc"` +
    ` style="${escapeText(style)}">` +
    `<title id="${id}-title">${escapeText(title)}</title>` +
    `<desc id="${id}-desc">${escapeText(description)}</desc>` +
    (css ? `<style>${safeCss(css)}</style>` : '') +
    defs +
    body +
    '</svg>'
  );
}
