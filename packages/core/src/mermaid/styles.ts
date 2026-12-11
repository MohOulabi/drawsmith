/**
 * Mermaid style declarations (`fill:#f9f,stroke:#333,stroke-width:4px`) to
 * the document's style objects.
 *
 * The document's colours mean something slightly different from CSS: a
 * node's `color` is its accent, drawn as the outline, `fill` is the
 * background and `textColor` the label. So `stroke` maps to `color`, `fill`
 * to `fill` and `color` to `textColor`. A property with no counterpart is
 * reported, never dropped in silence.
 */
import { FONT_WEIGHTS, LIMITS } from '../model/constants';
import { isDotPattern } from '../model/dash-pattern';
import type {
  DashStyle,
  EdgeStyle,
  FontWeight,
  GroupStyle,
  NodeStyle,
} from '../model/types';
import { FONT_FAMILY_RE } from '../schema/patterns';
import { cssColor } from './colors';

/** What a style is for. Groups take the same properties as nodes. */
export type StyleTarget = 'node' | 'group' | 'edge';

/** The result of reading a list of declarations. */
export interface ReadStyle {
  style: NodeStyle & GroupStyle & EdgeStyle;
  /** Edges only: `stroke-dasharray` turns the dash on or off. A node's
   *  or a group's is its `style.dash`. */
  dash?: boolean;
  /** Edges only: a pattern of dots (`DOT_LONGEST`) reads as dotted, any
   *  other as dashed. A node's or a group's is its `style.dashStyle`,
   *  set only when dotted. */
  dashStyle?: DashStyle;
  /** Properties with no counterpart, as written. */
  unsupported: string[];
  /** Declarations whose value could not be read, as written. */
  invalid: string[];
}

/** The longest dash, in px, a `stroke-dasharray` may hold and still be
 *  read as dots: Mermaid draws its own dotted links in dashes of 2 and
 *  more, which stay dashed. */
const DOT_LONGEST = 1.5;

/** A length in px (or a bare number); `pt` is converted. */
function length(v: string): number | null {
  const m = /^(-?\d*\.?\d+)\s*(px|pt)?$/.exec(v.trim().toLowerCase());
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'pt' ? (n * 4) / 3 : n;
}

/** Rounds to 2 decimals, so `4/3`-style conversions stay readable. */
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function fontWeight(v: string): FontWeight | null {
  const w = v.trim().toLowerCase();
  if (w === 'normal') return 400;
  if (w === 'bold') return 700;
  const n = Number(w);
  return (FONT_WEIGHTS as readonly number[]).includes(n)
    ? (n as FontWeight)
    : null;
}

/** Applies `name:value` declarations in order; a later one wins. */
export function readStyle(decls: string[], target: StyleTarget): ReadStyle {
  const out: ReadStyle = { style: {}, unsupported: [], invalid: [] };
  const s = out.style;
  const edge = target === 'edge';
  for (const decl of decls) {
    const colon = decl.indexOf(':');
    if (colon < 0) {
      out.invalid.push(decl);
      continue;
    }
    const name = decl.slice(0, colon).trim().toLowerCase();
    const value = decl
      .slice(colon + 1)
      .replace(/!important\s*$/i, '')
      .trim();
    const none = /^(none|transparent)$/i.test(value);
    let ok = true;
    switch (name) {
      case 'stroke':
        if (none && !edge) s.strokeWidth = 0;
        else {
          const c = cssColor(value);
          if (c) s.color = c;
          else ok = false;
        }
        break;
      case 'fill':
        if (edge) {
          // Mermaid writes `fill:none` on links so their paths are not
          // filled; it changes nothing drawn.
          if (!none) out.unsupported.push(decl);
          break;
        }
        {
          const c = cssColor(value);
          if (c) s.fill = c;
          else ok = false;
        }
        break;
      case 'color': {
        const c = cssColor(value);
        if (c) s.textColor = c;
        else ok = false;
        break;
      }
      case 'stroke-width': {
        const n = length(value);
        if (n === null || n < 0 || n > LIMITS.strokeWidth || (edge && n === 0))
          ok = false;
        else s.strokeWidth = round(n);
        break;
      }
      case 'stroke-dasharray': {
        // Drawn in the theme's dash, or its dot for a pattern of dots: the
        // numbers themselves are not kept.
        const dash = !(none || /^0+(px)?$/.test(value));
        const dotted = dash && isDotPattern(value, DOT_LONGEST);
        if (edge) {
          out.dash = dash;
          out.dashStyle = dotted ? 'dotted' : 'dashed';
        } else {
          s.dash = dash;
          if (dotted) s.dashStyle = 'dotted';
          else delete s.dashStyle;
        }
        break;
      }
      case 'font-size': {
        const n = length(value);
        if (n === null || n <= 0 || n > LIMITS.fontSize) ok = false;
        else s.fontSize = round(n);
        break;
      }
      case 'font-weight': {
        const w = fontWeight(value);
        if (w) s.fontWeight = w;
        else ok = false;
        break;
      }
      case 'font-family':
        if (FONT_FAMILY_RE.test(value)) s.font = value;
        else ok = false;
        break;
      case 'font-style':
        if (/^(italic|oblique)$/.test(value)) s.italic = true;
        else if (value === 'normal') s.italic = false;
        else ok = false;
        break;
      case 'text-decoration':
      case 'text-decoration-line': {
        const words = value.split(/\s+/);
        if (words.every(w => /^(underline|line-through|none)$/.test(w))) {
          s.underline = words.includes('underline');
          s.strikethrough = words.includes('line-through');
        } else ok = false;
        break;
      }
      case 'rx':
      case 'ry': {
        const n = edge ? null : length(value);
        if (edge) out.unsupported.push(decl);
        else if (n === null || n < 0 || n > LIMITS.inset) ok = false;
        else s.radius = round(n);
        break;
      }
      default:
        out.unsupported.push(decl);
    }
    if (!ok) out.invalid.push(decl);
  }
  return out;
}

/** Copies `from` onto `into`, later values winning. */
export function mergeStyle(
  into: NodeStyle & GroupStyle & EdgeStyle,
  from: NodeStyle & GroupStyle & EdgeStyle
): void {
  Object.assign(into, from);
}
