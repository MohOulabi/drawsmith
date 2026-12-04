import { type Colors, embeddedCss } from '../../theme/css';
import { DEFAULT_THEME, type Theme } from '../../theme/theme';
import { fmt } from '../format';
import type { Scene, SceneElement, SceneItem } from '../scene/types';
import { itemAttributes, itemLink, itemRotation } from './item';
import { hash, shadowNames } from './shadow';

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
    ['strokeDashoffset', 'stroke-dashoffset'],
    ['strokeLinecap', 'stroke-linecap'],
    ['strokeLinejoin', 'stroke-linejoin'],
    ['opacity', 'opacity'],
    ['fillOpacity', 'fill-opacity'],
    ['strokeOpacity', 'stroke-opacity'],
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
    ['data-drawsmith-shadow-copies', 'data-drawsmith-shadow-copies'],
    ['transform', 'transform'],
    ['opacity', 'opacity'],
    ['pointerEvents', 'pointer-events'],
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

/** One item as SVG markup: its group, with its link round what it holds
 *  when it has one, and inside that the group that turns it when it is
 *  turned. */
function itemToSvg(item: SceneItem): string {
  let open = '<g';
  for (const [name, value] of itemAttributes(item))
    open += ` ${name}="${escapeText(value)}"`;
  const drawn = item.elements.map(elementToSvg).join('');
  const turn = itemRotation(item);
  const inner =
    turn === undefined ? drawn : `<g transform="${turn}">${drawn}</g>`;
  const href = itemLink(item);
  return (
    `${open}>` +
    (href === undefined
      ? inner
      : `<a href="${escapeText(href)}">${inner}</a>`) +
    '</g>'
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
  const body = items.map(itemToSvg).join('');
  const names = shadowNames(items);
  const given = options.idPrefix?.replace(/[^A-Za-z0-9_-]/g, '');
  /* The same drawing with other colours is another diagram: its embedded
     style must not reach the first one's elements. */
  const id =
    given ||
    `drawsmith-${hash(`${embeddedCss(theme, colors, '', names)}\u0000${title}\u0000${description}\u0000${body}`)}`;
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
    body +
    '</svg>'
  );
}
