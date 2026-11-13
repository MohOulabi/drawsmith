// What renderSvg writes today, counted: every element, every attribute and
// the form of its value, the embedded stylesheet and the text, over the
// corpus and the golden samples drawn in each colors mode. The second
// table holds that count against what resvg (checked with
// @resvg/resvg-js 2.6.2) draws wrongly.
//
//   bun scripts/stock-take.ts
import type { Colors } from '@drawsmith/core/svg';
import { parseStylesheet } from '../src/flatten/css.ts';
import { svgOf } from '../src/flatten/test-corpus.ts';
import { parseXml, type XmlElement } from '../src/flatten/xml.ts';
import { allScenes } from './lib/inputs.ts';

const MODES: Colors[] = ['system', 'light', 'dark', 'page'];

/** Feature to [occurrences, files]. */
const counts = new Map<string, [number, Set<string>]>();
function count(feature: string, file: string): void {
  const c = counts.get(feature) ?? [0, new Set<string>()];
  c[0]++;
  c[1].add(file);
  counts.set(feature, c);
}

function valueForm(prop: string, v: string): string {
  if (v.startsWith('var(--drawsmith-font')) return v.replace(/,.*$/, ',…)');
  if (v.startsWith('color-mix('))
    return 'color-mix(in oklab, <hex> <n>%, var(--drawsmith-*))';
  if (/^var\(--drawsmith-[a-z]+-soft\)$/.test(v))
    return 'var(--drawsmith-<key>-soft)';
  if (/^var\(--drawsmith-[a-z]+-faint\)$/.test(v))
    return 'var(--drawsmith-<key>-faint)';
  if (v.startsWith('var(')) return v;
  if (/^#[0-9a-f]{6}$/i.test(v)) return '#rrggbb';
  if (/^#[0-9a-f]{8}$/i.test(v)) return '#rrggbbaa';
  if (/^#[0-9a-f]{3,4}$/i.test(v)) return '#rgb(a)';
  if (prop === 'd' || prop === 'transform' || prop === 'points')
    return '<geometry>';
  if (prop === 'font-weight') return v;
  if (/^-?[\d.]+$/.test(v)) return '<number>';
  return v;
}

const NUMERIC = new Set([
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'font-size',
  'stroke-width',
]);
const NAMES = new Set([
  'id',
  'data-drawsmith-id',
  'aria-labelledby',
  'viewBox',
]);

function walk(el: XmlElement, file: string): void {
  count(`element <${el.name}>`, file);
  for (const a of el.attrs) {
    if (NAMES.has(a.name) || a.name === 'data-drawsmith-shape') {
      count(`attribute ${a.name}`, file);
      continue;
    }
    if (a.name === 'style') {
      for (const part of a.value.split(';')) {
        const [p, ...rest] = part.split(':');
        count(`style ${p} = ${valueForm(p ?? '', rest.join(':'))}`, file);
      }
      continue;
    }
    if (a.name === 'class') {
      count(`class ${a.value}`, file);
      continue;
    }
    const form = NUMERIC.has(a.name) ? '<number>' : valueForm(a.name, a.value);
    count(`attribute ${a.name} = ${form}`, file);
  }
  if (el.name === 'style') {
    const css = el.children
      .map(c => (c.kind === 'text' ? c.text : ''))
      .join('');
    for (const rule of parseStylesheet(css)) {
      const at = rule.media ? `@media ${rule.media} ` : '';
      const custom = rule.declarations.filter(([p]) =>
        p.startsWith('--')
      ).length;
      const other = rule.declarations.length - custom;
      count(
        `<style> ${at}${rule.selectors.map(s => (s.startsWith('#') ? '#<root id>' : s)).join(',')} { ${custom} custom properties, ${other} others }`,
        file
      );
    }
  }
  if (el.name === 'text') {
    const italic = el.attrs.find(a => a.name === 'font-style')?.value;
    const weight = el.attrs.find(a => a.name === 'font-weight')?.value;
    if (italic === 'italic')
      count(`italic text at font-weight ${weight}`, file);
    const text = el.children
      .map(c => (c.kind === 'text' ? c.text : ''))
      .join('');
    if (/[؀-ۿ]/.test(text)) count('text with Arabic', file);
    if (/[؀-ۿ]/.test(text) && /[A-Za-z0-9]/.test(text))
      count('text mixing Arabic and Latin or digits', file);
    if (/\p{Extended_Pictographic}/u.test(text)) count('text with emoji', file);
    if (/[぀-鿿가-힯]/.test(text)) count('text with CJK or Hangul', file);
  }
  for (const c of el.children) if (c.kind === 'element') walk(c, file);
}

const scenes = await allScenes();
let files = 0;
for (const { name, scene } of scenes)
  for (const colors of MODES) {
    files++;
    const svg = svgOf(scene, { colors });
    for (const n of parseXml(svg))
      if (n.kind === 'element') walk(n, `${name}:${colors}`);
  }

console.log(
  `${scenes.length} diagrams (${scenes.filter(s => s.name.startsWith('golden/')).length} golden samples) in ${MODES.length} colors modes: ${files} SVGs\n`
);
console.log('| What | Occurrences | SVGs |\n| --- | ---: | ---: |');
for (const [k, [n, set]] of [...counts].sort((a, b) =>
  a[0].localeCompare(b[0])
))
  console.log(`| ${k.replace(/\|/g, '\\|')} | ${n} | ${set.size} |`);

/* The known faults, each with the features that would show it. */
const KNOWN: [string, (k: string) => boolean][] = [
  ['var(--…), with or without fallback', k => k.includes('var(')],
  [
    'color-mix(), oklch() and newer colour syntax',
    k => /color-mix|oklch|oklab|lab\(|lch\(/.test(k),
  ],
  ['a dark theme from a class on the root', k => /<style>.*\.dark/.test(k)],
  ['context-stroke, context-fill', k => k.includes('context-')],
  ["orient='auto-start-reverse'", k => k.includes('auto-start-reverse')],
  ['<marker>', k => k === 'element <marker>'],
  [
    'font stacks (system-ui, ui-monospace)',
    k => /system-ui|ui-monospace|var\(--drawsmith-font/.test(k),
  ],
  [
    'weights with no face (not 400 to 700)',
    k => /font-weight = (?!400$|500$|600$|700$)/.test(k),
  ],
  [
    'italic at a weight with no italic face (only 400 ships)',
    k => /^italic text at font-weight (?!400$)/.test(k),
  ],
  ['direction rtl', k => k.includes('direction = rtl')],
  ['unicode-bidi', k => k.includes('unicode-bidi')],
  ['lines as <tspan> with x and dy', k => k === 'element <tspan>'],
  ['<foreignObject>', k => k === 'element <foreignObject>'],
  ['colour emoji', k => k === 'text with emoji'],
  ['mixed Latin and Arabic in one label', k => k.startsWith('text mixing')],
  ['class (needs a stylesheet)', k => k.startsWith('class ')],
];
console.log(
  '\n| resvg 2.6.2 fault | In what renderSvg writes | Occurrences |\n| --- | --- | ---: |'
);
for (const [label, test] of KNOWN) {
  const hits = [...counts].filter(([k]) => test(k));
  const n = hits.reduce((s, [, [c]]) => s + c, 0);
  console.log(`| ${label} | ${n > 0 ? 'yes' : 'no'} | ${n} |`);
}
