import type { DiagramNode } from '../../model';
import { num } from '../../shapes/path';
import type { ShapeBox, ShapeDefinition } from '../../shapes/types';
import { type ShapeStyle, type SvgElement, shapeElements } from './elements';

/** Escapes text for an attribute value or element content. */
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** React's attribute spelling to SVG's: `strokeWidth` to `stroke-width`,
 *  `className` to `class`. */
function attrName(key: string): string {
  return key === 'className'
    ? 'class'
    : key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
}

/** Keys of a record that are not attributes of the markup: the piece a
 *  mark styles is for a live view, as `renderSvg` leaves it out too. */
const NOT_WRITTEN: ReadonlySet<string> = new Set([
  'type',
  'children',
  'text',
  'data-drawsmith-piece',
]);

/** One record, and its children, as SVG markup. */
export function svgElementToString(el: SvgElement): string {
  let attrs = '';
  for (const [k, v] of Object.entries(el)) {
    if (NOT_WRITTEN.has(k) || v === undefined) continue;
    const value = typeof v === 'number' ? num(v) : String(v);
    attrs += ` ${attrName(k)}="${escapeXml(value)}"`;
  }
  if (el.type === 'g')
    return `<g${attrs}>${el.children.map(svgElementToString).join('')}</g>`;
  if (el.type === 'text') return `<text${attrs}>${escapeXml(el.text)}</text>`;
  return `<${el.type}${attrs}/>`;
}

/** The shape of `node` as an SVG fragment: exactly `shapeElements`,
 *  serialised. */
export function shapeSvg(
  definition: ShapeDefinition,
  node: DiagramNode,
  box: ShapeBox,
  style: ShapeStyle
): string {
  return svgElementToString(shapeElements(definition, node, box, style));
}
