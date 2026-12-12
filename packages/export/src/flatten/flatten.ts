import {
  DEFAULT_THEME,
  shadowVariables,
  type Theme,
  themeVariables,
} from '@drawsmith/core/theme';
import { needsMixing, parseColor, writeColor } from './color';
import {
  type Declaration,
  parseDeclarations,
  parseStylesheet,
  resolveVars,
  writeDeclarations,
} from './css';
import { splitFallback } from './fallback';
import {
  DEFAULT_FALLBACK_FAMILY,
  DEFAULT_FONT_FAMILY,
  DEFAULT_ITALIC_WEIGHTS,
  DEFAULT_WEIGHTS,
  type FlattenFonts,
  familyFor,
  familyOf,
  quoteFamily,
  snapWeight,
  weightNumber,
} from './fonts';
import {
  attr,
  parseXml,
  setAttr,
  writeXml,
  type XmlElement,
  type XmlNode,
} from './xml';

/** How `flattenSvg` resolves what the SVG leaves to the page. */
export interface FlattenSvgOptions {
  /**
   * The colours to resolve for: `light` or `dark`. It chooses between the
   * colours an SVG drawn with `colors: 'system'` carries, and the theme's
   * colours for one drawn with `colors: 'page'`. An SVG drawn with fixed
   * colours (`colors: 'light'` or `'dark'`) keeps them, as it does in a
   * page. Absent: `light`.
   */
  colors?: 'light' | 'dark';
  /** The theme whose colours stand in for the page's, for an SVG that
   *  carries none of its own (`colors: 'page'`). Pass the theme given to
   *  `renderSvg`. Absent: the default theme. */
  theme?: Theme;
  /**
   * CSS variables of the host page, by name with the leading `--` (such
   * as `{ '--drawsmith-ink': '#222' }`), as an ancestor of the SVG would set
   * them. They may use `var()` and `color-mix()`. They override the
   * theme's, and the SVG's own colours override them, as in a page.
   */
  variables?: Readonly<Record<string, string>>;
  /**
   * The background: true keeps the one the SVG paints, false leaves it
   * out (so a PNG keeps an alpha channel), and a string is a colour to
   * paint instead, which may use the theme's variables
   * (`var(--drawsmith-surface)`). Absent: true.
   */
  background?: boolean | string;
  /** The font families and faces to write. Absent: the bundled family,
   *  `Fustat`, with `Inter Arabic` and `Noto Emoji` after it, for all text; a family
   *  listed in `available` is kept where the SVG names it first. */
  families?: FlattenFonts;
}

/** Properties whose value is a colour. */
const COLOR_PROPS: ReadonlySet<string> = new Set([
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
  'color',
]);

/** Properties the flattener rewrites, or reads to rewrite others. */
const READ_PROPS: ReadonlySet<string> = new Set([
  ...COLOR_PROPS,
  'font-family',
  'font-weight',
  'font-style',
  'text-anchor',
  'direction',
  'unicode-bidi',
]);

/* Right-to-left isolate and pop directional isolate. The renderer lays out
   every line with a left-to-right base direction; inside the isolate the
   line takes the right-to-left base it had in a browser. */
const RLI = '⁧';
const PDI = '⁩';

interface Scope {
  vars: ReadonlyMap<string, string>;
  parent?: Scope;
}

function lookup(scope: Scope): (name: string) => string | undefined {
  return name => {
    for (let s: Scope | undefined = scope; s; s = s.parent) {
      const v = s.vars.get(name);
      if (v !== undefined) return v;
    }
    return undefined;
  };
}

interface Ctx {
  scope: Scope;
  italic: boolean;
  rtl: boolean;
  anchor: string;
  /** The weight asked for, before snapping to a face. */
  weight: number;
  /** The `font-family` value written for the text here. */
  family: string;
}

interface Settings {
  fonts: FlattenFonts;
  /** The theme's font stacks, for a key the SVG sets no variable for. */
  stacks: Theme['fonts'];
  weights: readonly number[];
  italicWeights: readonly number[];
}

/** Rough CSS specificity of one compound selector, as a sortable
 *  number. */
function specificity(selector: string): number {
  const ids = (selector.match(/#/g) ?? []).length;
  const classes = (selector.match(/[.:[]/g) ?? []).length;
  const types = /^[a-z]/i.test(selector) ? 1 : 0;
  return ids * 10000 + classes * 100 + types;
}

/** Whether a selector picks the root element itself. */
function matchesRoot(selector: string, root: XmlElement): boolean {
  if (selector === ':root' || selector === 'svg' || selector === '*')
    return true;
  const m = /^(svg)?(#[\w-]+)?((?:\.[\w-]+)*)$/.exec(selector);
  if (!m || (!m[2] && !m[3])) return false;
  if (m[2] && m[2].slice(1) !== attr(root, 'id')) return false;
  const classes = (attr(root, 'class') ?? '').split(/\s+/);
  return (m[3] ?? '')
    .split('.')
    .filter(Boolean)
    .every(c => classes.includes(c));
}

/** Whether a media condition holds for a still picture in `mode`. */
function mediaHolds(media: string, mode: 'light' | 'dark'): boolean {
  const scheme = /prefers-color-scheme\s*:\s*(light|dark)/.exec(media);
  if (scheme) return scheme[1] === mode;
  return /^(all|screen)?$/.test(media.trim());
}

/** The custom properties `<style>` rules set on the root, lowest
 *  precedence first. */
function rootRuleVars(
  styles: string[],
  root: XmlElement,
  mode: 'light' | 'dark'
): Declaration[] {
  const hits: { spec: number; order: number; decl: Declaration }[] = [];
  let order = 0;
  for (const css of styles)
    for (const rule of parseStylesheet(css)) {
      if (rule.media !== undefined && !mediaHolds(rule.media, mode)) continue;
      const spec = Math.max(
        -1,
        ...rule.selectors.map(s => (matchesRoot(s, root) ? specificity(s) : -1))
      );
      if (spec < 0) continue;
      for (const decl of rule.declarations)
        if (decl[0].startsWith('--')) hits.push({ spec, order: order++, decl });
    }
  hits.sort((a, b) => a.spec - b.spec || a.order - b.order);
  return hits.map(h => h.decl);
}

function collectStyles(nodes: XmlNode[], out: string[]): void {
  for (const n of nodes)
    if (n.kind === 'element') {
      if (n.name === 'style')
        out.push(
          n.children.map(c => (c.kind === 'text' ? c.text : '')).join('')
        );
      else collectStyles(n.children, out);
    }
}

function colorValue(value: string): string {
  /* A paint that names a gradient keeps the reference and works out the
     colour after it, painted where the gradient is not found. */
  const ref = /^url\([^)]*\)\s*/.exec(value);
  if (ref && ref[0].length < value.length)
    return `${ref[0]}${colorValue(value.slice(ref[0].length))}`;
  if (!needsMixing(value)) return value;
  const c = parseColor(value);
  if (!c) throw new Error(`flattenSvg: cannot work out the colour ${value}`);
  return writeColor(c);
}

/** The value written for `prop`, or undefined to leave it out (a value
 *  made invalid by an undefined variable). */
function fixValue(
  prop: string,
  value: string,
  ctx: Ctx,
  settings: Settings
): string | undefined {
  if (prop === 'font-family')
    return familyOf(
      value,
      settings.fonts,
      key =>
        lookup(ctx.scope)(`--drawsmith-font-${key}`) ?? settings.stacks[key]
    );
  const v = value.includes('var(')
    ? resolveVars(value, lookup(ctx.scope))
    : value;
  if (v === undefined) return undefined;
  if (COLOR_PROPS.has(prop)) return colorValue(v);
  if (prop === 'font-weight') {
    const n = weightNumber(v);
    if (n === undefined) return v;
    return String(
      snapWeight(n, ctx.italic ? settings.italicWeights : settings.weights)
    );
  }
  return v;
}

const FLIP: Record<string, string> = { start: 'end', end: 'start' };

/** How text in the bundled family starts its `font-family`, and what the
 *  characters Fustat lacks are given instead (see `fallback.ts`). */
const BUNDLED_STACK = `${DEFAULT_FONT_FAMILY}, ${quoteFamily(DEFAULT_FALLBACK_FAMILY)}`;
const FALLBACK_STACK = familyFor('sans', { sans: DEFAULT_FALLBACK_FAMILY });

/** Rewrites one element and its children in place. */
function visit(el: XmlElement, parent: Ctx, settings: Settings): void {
  const styleDecls = parseDeclarations(attr(el, 'style') ?? '');
  const own = new Map<string, string>();
  for (const [p, v] of styleDecls) if (p.startsWith('--')) own.set(p, v);
  const ctx: Ctx = {
    ...parent,
    scope: own.size > 0 ? { vars: own, parent: parent.scope } : parent.scope,
  };
  /* Inherited properties this element sets, attributes first and the style
     attribute over them, as CSS ranks them. */
  const read = (prop: string): string | undefined => {
    let v = attr(el, prop);
    for (const [p, x] of styleDecls) if (p === prop) v = x;
    return v?.trim();
  };
  const style = read('font-style');
  if (style !== undefined)
    ctx.italic = style === 'italic' || style === 'oblique';
  const dir = read('direction');
  if (dir !== undefined) ctx.rtl = dir === 'rtl';
  const anchor = read('text-anchor');
  if (anchor !== undefined) ctx.anchor = anchor;
  const weight = read('font-weight');
  const asked =
    weight === undefined
      ? undefined
      : weightNumber(resolveVars(weight, lookup(ctx.scope)) ?? '');
  if (asked !== undefined) ctx.weight = asked;
  /* An element that turns italic on or off without a weight of its own
     inherits one that may have no face in the other style. */
  if (weight === undefined && style !== undefined) {
    const faces = ctx.italic ? settings.italicWeights : settings.weights;
    const snapped = snapWeight(ctx.weight, faces);
    if (snapped !== ctx.weight) setAttr(el, 'font-weight', String(snapped));
  }

  setAttr(el, 'class', undefined);
  for (const a of [...el.attrs]) {
    if (a.name === 'direction' || a.name === 'unicode-bidi') {
      setAttr(el, a.name, undefined);
      continue;
    }
    if (a.name === 'style' || a.name === 'text-anchor') continue;
    if (!READ_PROPS.has(a.name) && !a.value.includes('var(')) continue;
    const fixed = fixValue(a.name, a.value, ctx, settings);
    if (a.name === 'font-family' && fixed !== undefined) ctx.family = fixed;
    setAttr(el, a.name, fixed);
  }
  if (styleDecls.length > 0) {
    const kept: Declaration[] = [];
    for (const [p, v] of styleDecls) {
      if (
        p.startsWith('--') ||
        p === 'direction' ||
        p === 'unicode-bidi' ||
        p === 'text-anchor'
      )
        continue;
      const fixed =
        READ_PROPS.has(p) || v.includes('var(')
          ? fixValue(p, v, ctx, settings)
          : v;
      if (fixed !== undefined) kept.push([p, fixed]);
      if (p === 'font-family' && fixed !== undefined) ctx.family = fixed;
    }
    setAttr(el, 'style', kept.length > 0 ? writeDeclarations(kept) : undefined);
  }

  if (el.name === 'text') {
    const written = ctx.rtl ? (FLIP[ctx.anchor] ?? ctx.anchor) : ctx.anchor;
    if (written !== 'start' || attr(el, 'text-anchor') !== undefined)
      setAttr(el, 'text-anchor', written);
    if (ctx.rtl && el.children.length > 0) {
      el.children.unshift({ kind: 'text', text: RLI });
      el.children.push({ kind: 'text', text: PDI });
    }
  } else if (anchor !== undefined) setAttr(el, 'text-anchor', anchor);

  el.children = el.children.filter(
    c => !(c.kind === 'element' && c.name === 'style')
  );
  for (const c of el.children)
    if (c.kind === 'element') visit(c, ctx, settings);
  // after the children, so the tspans made here keep the family given
  if (el.name === 'tspan' && ctx.family.startsWith(BUNDLED_STACK))
    BUNDLED_RUNS.add(el);
  if (el.name === 'text' || el.name === 'a')
    el.children = el.children.flatMap(c =>
      c.kind === 'text'
        ? el.name === 'text' && ctx.family.startsWith(BUNDLED_STACK)
          ? splitFallback(c.text, FALLBACK_STACK)
          : [c]
        : c.kind === 'element' && BUNDLED_RUNS.has(c)
          ? splitRun(c)
          : [c]
    );
  /* A line whose runs set their own slant leans each italic run by the
     oblique face its family is given (`fonts/oblique.ts`), since a
     `<tspan>` cannot be skewed; any other italic line of the bundled
     family is skewed whole, as before. */
  if (
    el.name === 'text' &&
    ctx.family.startsWith(BUNDLED_STACK) &&
    ctx.italic &&
    attr(el, 'transform') === undefined &&
    !slantsRuns(el)
  )
    slant(el);
}

/** The runs of a line in the bundled family, found while it is visited,
 *  each split by `splitRun` once its line is done. */
const BUNDLED_RUNS = new WeakSet<XmlElement>();

/** A run in the bundled family as runs side by side: each stretch of
 *  characters Fustat lacks a run of its own naming Inter Arabic, with the
 *  run's other attributes, never a run inside a run, which resvg draws
 *  with its lines broken. */
function splitRun(run: XmlElement): XmlNode[] {
  if (!run.children.every(c => c.kind === 'text')) return [run];
  const text = run.children
    .map(c => (c.kind === 'text' ? c.text : ''))
    .join('');
  const pieces = splitFallback(text, FALLBACK_STACK);
  if (pieces.length === 1 && pieces[0]?.kind === 'text') return [run];
  return pieces.map(piece => {
    const attrs =
      piece.kind === 'element'
        ? [...run.attrs.filter(a => a.name !== 'font-family'), ...piece.attrs]
        : run.attrs;
    return {
      kind: 'element' as const,
      name: 'tspan',
      attrs,
      children: piece.kind === 'element' ? piece.children : [piece],
    };
  });
}

/** Whether a line holds a run that sets its own slant. */
function slantsRuns(text: XmlElement): boolean {
  const walk = (el: XmlElement): boolean =>
    el.children.some(
      c =>
        c.kind === 'element' &&
        ((c.name === 'tspan' && attr(c, 'font-style') !== undefined) || walk(c))
    );
  return walk(text);
}

/** How far a browser leans the upright face it draws for an italic it has
 *  no face of: a quarter of the height above the baseline (Chrome's
 *  synthetic oblique; WebKit's 14 degrees is within a hundredth of it). */
const SLANT = 0.25;

/** Leans an italic line of the bundled family, which has no italic face,
 *  as a browser does: resvg would draw it upright. Skewing the line about
 *  its baseline leans every glyph about its own, and keeps the advances
 *  the upright tables measured. The style is set upright, so a renderer
 *  that slants by itself does not lean it twice. */
function slant(el: XmlElement): void {
  const y = Number(attr(el, 'y') ?? 0);
  if (!Number.isFinite(y)) return;
  const shift = Math.round(SLANT * y * 100) / 100;
  setAttr(el, 'transform', `matrix(1 0 ${-SLANT} 1 ${shift} 0)`);
  setAttr(el, 'font-style', 'normal');
}

function isBackground(n: XmlNode): n is XmlElement {
  return (
    n.kind === 'element' &&
    n.name === 'g' &&
    attr(n, 'data-drawsmith-part') === 'background'
  );
}

/**
 * The same picture as a plain, self-contained SVG that a strict renderer
 * such as resvg draws correctly: theme variables and `color-mix()`
 * resolved to colours, the embedded `<style>` and every `class` left out,
 * fonts named by the families given with weights that have a face,
 * right-to-left lines anchored and isolated so a renderer without
 * `direction` lays them out as a browser does, and the background as
 * asked.
 *
 * Takes what `renderSvg` writes in any `colors` mode. Pure: no DOM, no
 * network, no file system, and the same input gives the same bytes in
 * every engine. Throws when the input is not well-formed XML with an
 * `<svg>` root, or names a colour it cannot work out.
 */
export function flattenSvg(
  svg: string,
  options: FlattenSvgOptions = {}
): string {
  const colorMode = options.colors ?? 'light';
  const theme = options.theme ?? DEFAULT_THEME;
  const fonts = options.families ?? {};
  const settings: Settings = {
    fonts,
    stacks: theme.fonts,
    weights: fonts.weights ?? DEFAULT_WEIGHTS,
    italicWeights: fonts.italicWeights ?? DEFAULT_ITALIC_WEIGHTS,
  };
  const nodes = parseXml(svg);
  const root = nodes.find(
    (n): n is XmlElement => n.kind === 'element' && n.name === 'svg'
  );
  if (!root) throw new Error('flattenSvg: no <svg> root element');

  const styles: string[] = [];
  collectStyles([root], styles);
  /* An SVG that takes its colours from the page names the theme's
     shadows too, which are variables of their own. */
  const page = new Map([
    ...themeVariables(theme, colorMode),
    ...shadowVariables(theme, colorMode),
  ]);
  const host = new Map(Object.entries(options.variables ?? {}));
  const rules = new Map(rootRuleVars(styles, root, colorMode));
  const scope: Scope = {
    vars: rules,
    parent: { vars: host, parent: { vars: page } },
  };

  const background = options.background ?? true;
  const found = root.children.findIndex(isBackground);
  if (background !== true) {
    if (found >= 0) root.children.splice(found, 1);
    if (typeof background === 'string') {
      const fill = colorValue(
        resolveVars(background, lookup(scope)) ?? background
      );
      const bg = backgroundRect(root, fill);
      if (bg) {
        const at = root.children.findIndex(
          c =>
            c.kind === 'element' &&
            c.name !== 'title' &&
            c.name !== 'desc' &&
            c.name !== 'style'
        );
        root.children.splice(at < 0 ? root.children.length : at, 0, bg);
      }
    }
  }

  visit(
    root,
    {
      scope,
      italic: false,
      rtl: false,
      anchor: 'start',
      weight: 400,
      family: familyFor('sans', fonts),
    },
    settings
  );
  return writeXml(nodes);
}

/** A rectangle over the root's viewBox (or its width and height) painted
 *  `fill`, or undefined when the root gives neither. */
function backgroundRect(
  root: XmlElement,
  fill: string
): XmlElement | undefined {
  const vb = (attr(root, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [x, y, w, h] =
    vb.length === 4 && vb.every(Number.isFinite)
      ? vb
      : [0, 0, Number(attr(root, 'width')), Number(attr(root, 'height'))];
  if (!(Number(w) > 0 && Number(h) > 0)) return undefined;
  const el: XmlElement = {
    kind: 'element',
    name: 'rect',
    attrs: [],
    children: [],
  };
  setAttr(el, 'x', String(x));
  setAttr(el, 'y', String(y));
  setAttr(el, 'width', String(w));
  setAttr(el, 'height', String(h));
  setAttr(el, 'fill', fill);
  return el;
}
