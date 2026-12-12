import { needsMixing } from './color';
import { parseDeclarations, splitTop } from './css';
import {
  DEFAULT_EMOJI_FAMILY,
  DEFAULT_FALLBACK_FAMILY,
  DEFAULT_FONT_FAMILY,
  DEFAULT_ITALIC_WEIGHTS,
  DEFAULT_WEIGHTS,
  weightNumber,
} from './fonts';
import { attr, parseXml, type XmlElement } from './xml';

/** What `checkFlatSvg` holds a flat SVG to. */
export interface FlatCheckOptions {
  /** The font families that exist as faces. Absent: `Fustat`, `Inter
   *  Arabic` and `Noto Emoji`. */
  families?: readonly string[];
  /** The weights an upright face exists for. Absent: 400 to 700. */
  weights?: readonly number[];
  /** The weights an italic face exists for. Absent: those of the upright
   *  faces. */
  italicWeights?: readonly number[];
}

/** Elements a strict renderer draws nothing for, or wrongly. */
const REFUSED_ELEMENTS: ReadonlySet<string> = new Set([
  'foreignObject',
  'style',
]);

function unquote(name: string): string {
  const t = name.trim();
  return /^(['"]).*\1$/.test(t) ? t.slice(1, -1).replace(/\\(.)/g, '$1') : t;
}

/**
 * What a strict renderer would draw wrongly in `svg`, one line each, or an
 * empty list when nothing is left: no `var(`, no `color-mix()` or newer
 * colour syntax, no `context-stroke` or `context-fill`, no
 * `auto-start-reverse`, no `foreignObject`, no `<style>`, no `class`
 * (which only a stylesheet gives meaning), no `direction` or
 * `unicode-bidi`, no paint naming a gradient the SVG does not hold, and
 * only families and weights that exist as faces.
 */
export function checkFlatSvg(
  svg: string,
  options: FlatCheckOptions = {}
): string[] {
  const families = new Set(
    options.families ?? [
      DEFAULT_FONT_FAMILY,
      DEFAULT_FALLBACK_FAMILY,
      DEFAULT_EMOJI_FAMILY,
    ]
  );
  const weights = options.weights ?? DEFAULT_WEIGHTS;
  const italicWeights = options.italicWeights ?? DEFAULT_ITALIC_WEIGHTS;
  const problems: string[] = [];
  let refs: ReadonlySet<string> = new Set();
  const note = (where: XmlElement, what: string): void => {
    problems.push(`<${where.name}>: ${what}`);
  };

  function check(el: XmlElement, italic: boolean, inherited: string): void {
    if (REFUSED_ELEMENTS.has(el.name)) note(el, 'element left in');
    if (
      el.name === 'tspan' &&
      el.children.some(c => c.kind === 'element' && c.name === 'tspan')
    )
      note(el, 'a run inside a run, whose lines resvg breaks');
    const props: [string, string][] = el.attrs.map(a => [a.name, a.value]);
    for (const [p, v] of parseDeclarations(attr(el, 'style') ?? ''))
      props.push([p, v]);
    let weight = inherited;
    let isItalic = italic;
    let sets = false;
    for (const [p, v] of props) {
      if (p === 'class') note(el, `class="${v}"`);
      if (p === 'direction' || p === 'unicode-bidi') note(el, `${p} ${v}`);
      if (p.startsWith('--')) note(el, `custom property ${p}`);
      if (v.includes('var(')) note(el, `${p} uses var()`);
      if (needsMixing(v)) note(el, `${p} uses colour syntax ${v}`);
      if (/context-(?:stroke|fill)/.test(v)) note(el, `${p} ${v}`);
      const ref = /^\s*url\(#([^)]*)\)/.exec(v);
      if (ref && !refs.has(ref[1] ?? ''))
        note(el, `${p} names a gradient the drawing does not hold`);
      if (v.includes('auto-start-reverse')) note(el, `${p} ${v}`);
      if (p === 'font-family')
        for (const f of splitTop(v, ','))
          if (!families.has(unquote(f)))
            note(el, `font family ${f.trim()} has no face`);
      if (p === 'font-weight') {
        weight = v;
        sets = true;
      }
      if (p === 'font-style') {
        isItalic = v === 'italic' || v === 'oblique';
        sets = true;
      }
    }
    if (sets) {
      const n = weightNumber(weight);
      const faces = isItalic ? italicWeights : weights;
      if (n === undefined || !faces.includes(n))
        note(
          el,
          `font weight ${weight}${isItalic ? ' italic' : ''} has no face`
        );
    }
    for (const c of el.children)
      if (c.kind === 'element') check(c, isItalic, weight);
  }

  const nodes = parseXml(svg);
  const gradients = new Set<string>();
  const findGradients = (el: XmlElement): void => {
    const id = attr(el, 'id');
    if (el.name === 'linearGradient' && id) gradients.add(id);
    for (const c of el.children) if (c.kind === 'element') findGradients(c);
  };
  for (const n of nodes) if (n.kind === 'element') findGradients(n);
  refs = gradients;
  for (const n of nodes) if (n.kind === 'element') check(n, false, '400');
  return problems;
}
