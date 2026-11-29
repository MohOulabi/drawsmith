import { describe, expect, it } from 'vitest';

import { BUILTIN_SHAPES, type DiagramNode } from '../model';
import { here, readText } from '../schema/test-files';
import {
  type ShapeStyle,
  type SvgElement,
  type SvgPath,
  shapeElements,
  shapeSvg,
  svgElementToString,
} from '../svg/shapes';
import {
  BUILTIN_DEFINITIONS,
  isClosedPath,
  minSizeOf,
  nodeAnchors,
  type ShapeDefinition,
  shapeRegistry,
} from './index';
import { withCorners } from './with-corners';

/*
 * The guard for the shape catalogue. Every built-in name has exactly one
 * definition, every definition draws a closed outline with its label box and
 * anchors inside its box at any size, and the catalogue reproduces the
 * earlier renderer's output, recorded in fixtures/golden.json.
 */

const STYLE: ShapeStyle = { fill: 'FILL', stroke: 'STROKE', strokeWidth: 1.6 };
const NUMBER_RE = /[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g;

function tokens(d: string): string[] {
  return d.match(NUMBER_RE) ?? [];
}

/** Largest difference between two paths' numbers, or Infinity when their
 *  commands differ. */
function pathDistance(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length !== tb.length) return Number.POSITIVE_INFINITY;
  let worst = 0;
  for (let i = 0; i < ta.length; i++) {
    const x = ta[i] as string;
    const y = tb[i] as string;
    if (/[A-Za-z]/.test(x) || /[A-Za-z]/.test(y)) {
      if (x !== y) return Number.POSITIVE_INFINITY;
      continue;
    }
    worst = Math.max(worst, Math.abs(Number(x) - Number(y)));
  }
  return worst;
}

function paintOf(p: SvgPath): string {
  if (p.fill === 'FILL' && p.stroke === 'STROKE') return 'body';
  if (p.fill === 'none') return 'line';
  if (p.fill === 'STROKE' && p.stroke === 'STROKE') return 'ink';
  if (p.fill === 'STROKE' && p.stroke === 'none') return 'solid';
  return '?';
}

function flatten(el: SvgElement): SvgElement[] {
  return el.type === 'g' ? el.children.flatMap(flatten) : [el];
}

const DEFS = new Map(BUILTIN_DEFINITIONS.map(d => [d.name, d]));

function builtin(name: string): ShapeDefinition {
  const d = DEFS.get(name);
  if (!d) throw new Error(`no definition for ${name}`);
  return d;
}

describe('the built-in catalogue', () => {
  it('has exactly one definition per built-in name, in order', () => {
    expect(BUILTIN_DEFINITIONS.map(d => d.name)).toEqual([...BUILTIN_SHAPES]);
    expect(DEFS.size).toBe(BUILTIN_SHAPES.length);
  });

  it('says which shapes a radius rounds, as they draw it', () => {
    for (const d of BUILTIN_DEFINITIONS) {
      const { w, h } = d.size;
      const drawn = (radius: number) => {
        const n = { id: 'p', shape: d.name, style: { radius } } as DiagramNode;
        return d.outline(w, h, n) + JSON.stringify(d.parts?.(w, h, n) ?? []);
      };
      expect(d.radius === true, d.name).toBe(
        drawn(0) !== drawn(Math.min(w, h) / 4)
      );
    }
  });

  it('puts every built-in in one of the five palette categories', () => {
    const categories = new Set(BUILTIN_DEFINITIONS.map(d => d.category));
    expect([...categories].sort()).toEqual([
      'basic',
      'flowchart',
      'general',
      'state',
      'uml',
    ]);
    expect(builtin('rect').category).toBe('basic');
    expect(builtin('delay').category).toBe('flowchart');
    expect(builtin('final').category).toBe('state');
    expect(builtin('package').category).toBe('uml');
    expect(builtin('cloud').category).toBe('general');
  });

  it('is what a new registry holds', () => {
    const registry = shapeRegistry();
    expect(registry.names()).toEqual([...BUILTIN_SHAPES]);
    for (const name of BUILTIN_SHAPES)
      expect(registry.get(name)).toBe(builtin(name));
  });
});

describe.each(BUILTIN_SHAPES)('%s', name => {
  const def = builtin(name);
  const { w, h } = def.size;
  const sizes = [
    [w, h],
    [w * 2.5, h],
    [w, h * 3],
    [w * 0.4, h * 0.4],
    [3, 400],
    [400, 3],
  ] as const;
  const node: DiagramNode = { id: 'n', shape: name };

  it('has a sane default and minimum size', () => {
    for (const v of [w, h]) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(10);
      expect(v).toBeLessThanOrEqual(400);
    }
    const min = minSizeOf(def);
    expect(min.w).toBeLessThanOrEqual(w);
    expect(min.h).toBeLessThanOrEqual(h);
  });

  it.each(sizes)('is well formed at %s by %s', (sw, sh) => {
    expect(isClosedPath(def.outline(sw, sh, node))).toBe(true);

    const label = def.label?.(sw, sh, node) ?? { x: 0, y: 0, w: sw, h: sh };
    expect(label.x).toBeGreaterThanOrEqual(0);
    expect(label.y).toBeGreaterThanOrEqual(0);
    expect(label.w).toBeGreaterThan(0);
    expect(label.h).toBeGreaterThan(0);
    expect(label.x + label.w).toBeLessThanOrEqual(sw + 1e-9);
    expect(label.y + label.h).toBeLessThanOrEqual(sh + 1e-9);

    const svg = shapeSvg(def, node, { x: 0, y: 0, w: sw, h: sh }, STYLE);
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);

    const box = { ...node, x: 10, y: 20, w: sw, h: sh };
    for (const a of nodeAnchors(shapeRegistry(), box)) {
      expect(a.x).toBeGreaterThanOrEqual(10);
      expect(a.x).toBeLessThanOrEqual(10 + sw);
      expect(a.y).toBeGreaterThanOrEqual(20);
      expect(a.y).toBeLessThanOrEqual(20 + sh);
    }
  });

  it('serialises exactly its plain-data tree', () => {
    const box = { x: 12.5, y: -3, w, h };
    expect(shapeSvg(def, node, box, STYLE)).toBe(
      svgElementToString(shapeElements(def, node, box, STYLE))
    );
  });
});

/*
 * The golden comparison. Paths from the earlier renderer mix raw numbers with
 * two-decimal ones; ours are all rounded to two decimals, so numbers may differ
 * by up to one unit in the second decimal. `rect`, `ellipse` and `circle`
 * elements were recorded as the path that draws the same thing: a rect as
 * four lines and four arcs with each radius clamped to half its side, as SVG
 * clamps `rx`, and an ellipse as two half arcs from its left end. Stroke joins
 * are not compared: every filled path is now drawn with round joins.
 */
interface GoldenCase {
  w: number;
  h: number;
  radius?: number;
  tabSide?: 'left' | 'right';
  draw: string[];
}
const GOLDEN = (
  JSON.parse(readText(here('../shapes/fixtures/golden.json'))) as {
    shapes: unknown;
  }
).shapes as Record<
  string,
  { size: { w: number; h: number }; cases: GoldenCase[] }
>;
const TOLERANCE = 0.01 + 1e-9;
/** The summing junction's cross now reaches the ellipse exactly (1/sqrt 2
 *  rather than 0.707), which moves its ends by up to 0.011 percent of the
 *  radius. */
const SHAPE_TOLERANCE: Record<string, number> = { summing: 0.03 };

/** The registry on the corner scale the earlier renderer drew with, which
 *  the recorded outlines hold. */
const EARLIER = withCorners(shapeRegistry(), {
  rect: 6,
  round: 12,
  lifeline: 9,
  soft: 4,
  fine: 1.5,
});

/** Shapes added since the earlier renderer, which never drew them: the
 *  scene's goldens hold how they are drawn. */
const LATER: readonly string[] = ['text', 'initial'];
const EARLIER_SHAPES = BUILTIN_SHAPES.filter(s => !LATER.includes(s));

describe('the golden comparison', () => {
  it('covers every built-in shape the earlier renderer drew', () => {
    expect(Object.keys(GOLDEN).sort()).toEqual([...EARLIER_SHAPES].sort());
  });

  it.each(EARLIER_SHAPES)('%s matches the earlier renderer', name => {
    const g = GOLDEN[name];
    if (!g) throw new Error(`no golden for ${name}`);
    const def = EARLIER.get(name);
    expect(def.size).toEqual(g.size);
    const tol = SHAPE_TOLERANCE[name] ?? TOLERANCE;
    for (const c of g.cases) {
      const style: DiagramNode['style'] = {};
      if (c.radius !== undefined) style.radius = c.radius;
      if (c.tabSide === 'right') style.align = 'right';
      const node: DiagramNode = { id: 'n', shape: name, style };
      const drawn = flatten(
        shapeElements(def, node, { x: 0, y: 0, w: c.w, h: c.h }, STYLE)
      );
      const where = `${name} ${JSON.stringify({ ...c, draw: undefined })}`;
      expect(drawn.length, where).toBe(c.draw.length);
      c.draw.forEach((line, i) => {
        const [paint, sw, , d] = line.split('|') as [
          string,
          string,
          string,
          string,
        ];
        const el = drawn[i] as SvgPath;
        expect(el.type, where).toBe('path');
        expect(paintOf(el), where).toBe(paint);
        expect(String(el.strokeWidth ?? ''), where).toBe(sw);
        expect(
          pathDistance(el.d, d),
          `${where}\n${el.d}\n${d}`
        ).toBeLessThanOrEqual(tol);
      });
    }
  });
});
