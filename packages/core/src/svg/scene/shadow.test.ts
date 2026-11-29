import { describe, expect, it } from 'vitest';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { elementExtent, emptyExtent, IDENTITY } from '../extent';
import { isShadowCopies, ownElements, SHADOW_COPIES_CLASS } from './copies';
import {
  castShadows,
  SHADOW_COPIES,
  sceneShadow,
  shadowCopyCount,
  shadowCopySteps,
} from './shadow';
import type {
  SceneElement,
  SceneGroup,
  SceneItem,
  ScenePath,
  SceneShadow,
} from './types';

const LOW = sceneShadow(DEFAULT_THEME, 'low') as SceneShadow;
const HIGH = sceneShadow(DEFAULT_THEME, 'high') as SceneShadow;

function box(
  x: number,
  y: number,
  w: number,
  h: number,
  more: Partial<ScenePath> = {}
): ScenePath {
  return {
    type: 'path',
    d: `M${x} ${y}H${x + w}V${y + h}H${x}Z`,
    fill: '#fff',
    stroke: '#000',
    strokeWidth: 1.4,
    ...more,
  };
}

function node(
  elements: SceneElement[],
  shadow: SceneShadow | null = LOW
): SceneItem {
  return {
    kind: 'node',
    id: 'a',
    part: 'node',
    ...(shadow && { shadow }),
    elements,
  };
}

function cast(item: SceneItem, theme = DEFAULT_THEME): SceneItem {
  return castShadows([item], theme)[0] as SceneItem;
}

/** Every path of the copies group, through its groups. */
function copies(item: SceneItem): ScenePath[] {
  const out: ScenePath[] = [];
  const walk = (els: SceneElement[]): void => {
    for (const el of els)
      if (el.type === 'path') out.push(el);
      else if (el.type === 'g') walk(el.children);
  };
  const first = item.elements[0];
  if (first?.type === 'g' && isShadowCopies(first)) walk(first.children);
  return out;
}

/** What copies laid over one another make, for opacities `os` of a colour
 *  of alpha `c`. */
function laid(os: number[], c: number): number {
  return 1 - os.reduce((left, o) => left * (1 - c * o), 1);
}

describe("the theme's shadow on an item", () => {
  it('is the record a writer draws from', () => {
    expect(LOW).toEqual({
      name: 'low',
      x: 0,
      y: 1,
      blur: 4,
      color: 'var(--drawsmith-shadow-low,#19151438)',
    });
    expect(sceneShadow(DEFAULT_THEME, 'nowhere')).toBeUndefined();
    expect(sceneShadow(DEFAULT_THEME, undefined)).toBeUndefined();
    expect(sceneShadow(DEFAULT_THEME, 'toString')).toBeUndefined();
  });
});

describe('how many copies draw a shadow', () => {
  it('follows the blur, one for a hard shadow', () => {
    expect(SHADOW_COPIES).toEqual({ per: 2, least: 3, most: 8 });
    expect(shadowCopyCount(0)).toBe(1);
    expect(shadowCopyCount(1)).toBe(3);
    expect(shadowCopyCount(LOW.blur)).toBe(3);
    expect(shadowCopyCount(HIGH.blur)).toBe(8);
    expect(shadowCopyCount(12)).toBe(6);
    expect(shadowCopyCount(18)).toBe(8);
    expect(shadowCopyCount(64)).toBe(8);
    expect(copies(cast(node([box(0, 0, 120, 40)], LOW)))).toHaveLength(3);
    expect(copies(cast(node([box(0, 0, 120, 40)], HIGH)))).toHaveLength(8);
  });
});

describe("the copies' growth and opacity", () => {
  it('make the blurred strength band by band, for the colour they are solved for', () => {
    for (const blur of [4, 9, 16, 40])
      for (const c of [0.2, 0.5, 1]) {
        const steps = shadowCopySteps({ x: 0, y: 0, blur }, c);
        const os = steps.map(s => s.opacity);
        expect(steps[0]?.grow).toBe(0);
        expect(steps.at(-1)?.grow).toBeCloseTo(1.25 * blur, 9);
        // Inside the outline of a shadow that is not moved, all of them:
        // the strength at the edge, half the colour.
        expect(laid(os, c)).toBeCloseTo(c / 2, 6);
        for (const o of os) {
          expect(o).toBeGreaterThan(0);
          expect(o).toBeLessThan(1);
        }
      }
  });

  it('make a moved shadow stronger inside the outline, as strong as it is halfway into what shows', () => {
    for (const c of [0.18, 1]) {
      const steps = shadowCopySteps(HIGH, c);
      // Moved 6 with a deviation of 8: the strength 3 units in, made by
      // the fill and the copies grown at least 6, which cover the strip.
      const deep = steps.filter((s, j) => j === 0 || s.grow >= 6);
      expect(
        laid(
          deep.map(s => s.opacity),
          c
        )
      ).toBeCloseTo(0.6462 * c, 3);
    }
  });

  it('are never fainter in a fainter colour than they were solved for', () => {
    const os = shadowCopySteps(HIGH, 1).map(s => s.opacity);
    for (const c of [0.1, 0.22, 0.5])
      for (let j = 0; j < os.length; j++) {
        const exact = shadowCopySteps(HIGH, c).map(s => s.opacity);
        expect(laid(os.slice(j), c)).toBeGreaterThanOrEqual(
          laid(exact.slice(j), c) - 1e-12
        );
      }
  });

  it('is one full copy for a hard shadow', () => {
    expect(shadowCopySteps({ x: 2, y: 2, blur: 0 }, 0.4)).toEqual([
      { grow: 0, opacity: 1 },
    ]);
    const hard = createTheme({
      shadows: { hard: { x: 2, y: 2, blur: 0 } },
      light: { shadows: { hard: '#00000066' } },
    });
    const item = cast(
      node([box(0, 0, 40, 20)], sceneShadow(hard, 'hard') ?? null),
      hard
    );
    expect(copies(item)).toEqual([
      {
        type: 'path',
        d: 'M0 0H40V20H0Z',
        fill: 'var(--drawsmith-shadow-hard,#00000066)',
        stroke: 'var(--drawsmith-shadow-hard,#00000066)',
        strokeWidth: 1.4,
        strokeLinejoin: 'round',
      },
    ]);
  });
});

describe('the group of copies', () => {
  it('is the first element, moved by the shadow, under the rest', () => {
    const own = [box(0, 0, 120, 40)];
    const item = cast(node(own, HIGH));
    const group = item.elements[0] as SceneGroup;
    expect(group).toMatchObject({
      type: 'g',
      className: SHADOW_COPIES_CLASS,
      'data-drawsmith-shadow-copies': 'high',
      transform: 'translate(0 6)',
      pointerEvents: 'none',
    });
    expect(item.elements.slice(1)).toEqual(own);
    expect(ownElements(item.elements)).toEqual(own);
    expect(item.shadow).toBe(HIGH);
  });

  it('fills the outline once and grows the rest by a stroke, faded by paint, never by opacity', () => {
    const paths = copies(cast(node([box(0, 0, 120, 40)], HIGH)));
    expect(paths).toHaveLength(8);
    const [first, ...rest] = paths as [ScenePath, ...ScenePath[]];
    expect(first.fill).toBe(HIGH.color);
    expect(first.stroke).toBe('none');
    expect(first.strokeOpacity).toBeUndefined();
    expect(first.fillOpacity).toBeGreaterThan(0);
    const widths = rest.map(p => p.strokeWidth as number);
    expect(widths).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map(
        j => Math.round((1.4 + (2 * 20 * j) / 7) * 100) / 100
      )
    );
    for (const p of rest) {
      expect(p.fill).toBe('none');
      expect(p.fillOpacity).toBeUndefined();
      expect(p.stroke).toBe(HIGH.color);
      expect(p.strokeOpacity).toBeGreaterThan(0);
    }
    for (const p of paths) expect(p.opacity).toBeUndefined();
  });

  it('casts from the outline only, never words, icons or lines inside', () => {
    const body = box(0, 0, 80, 40, { 'data-drawsmith-piece': 'outline' });
    const divider = box(0, 20, 80, 0, {
      fill: 'none',
      'data-drawsmith-piece': 'line',
    });
    const item = cast(
      node([
        { type: 'g', transform: 'translate(10 20)', children: [body, divider] },
        {
          type: 'g',
          className: 'drawsmith-icon',
          children: [box(30, 30, 10, 10, { stroke: 'none' })],
        },
        {
          type: 'text',
          x: 40,
          y: 30,
          fill: '#000',
          fontSize: 12,
          textAnchor: 'middle',
          text: 'Words',
        },
      ])
    );
    const group = item.elements[0] as SceneGroup;
    expect(group.children).toHaveLength(1);
    const inner = group.children[0] as SceneGroup;
    expect(inner.transform).toBe('translate(10 20)');
    expect(inner.children.every(p => p.type === 'path' && p.d === body.d)).toBe(
      true
    );
  });

  it('casts from filled paths where nothing is tagged an outline, as a frame', () => {
    const frame = box(0, 0, 200, 100);
    const rule = box(0, 30, 200, 0, { fill: 'none' });
    const item = cast(node([frame, rule], HIGH));
    expect(new Set(copies(item).map(p => p.d))).toEqual(new Set([frame.d]));
  });

  it("takes a part's opacity into its copies", () => {
    const item = cast(node([box(0, 0, 80, 40, { opacity: 0.5 })], LOW));
    const full = copies(cast(node([box(0, 0, 80, 40)], LOW)));
    copies(item).forEach((p, i) => {
      const was = full[i] as ScenePath;
      expect(p.fillOpacity ?? p.strokeOpacity).toBeCloseTo(
        (was.fillOpacity ?? (was.strokeOpacity as number)) * 0.5,
        1
      );
    });
  });

  it('is not part of the item for measuring', () => {
    const own = [box(0, 0, 120, 40)];
    const item = cast(node(own, HIGH));
    const a = emptyExtent();
    for (const el of item.elements) elementExtent(a, el, IDENTITY);
    const b = emptyExtent();
    for (const el of own) elementExtent(b, el, IDENTITY);
    expect(a).toEqual(b);
  });

  it('is drawn once: the same items when cast again', () => {
    const plain = [node([box(0, 0, 10, 10)], null)];
    expect(castShadows(plain, DEFAULT_THEME)).toBe(plain);
    const once = castShadows([node([box(0, 0, 120, 40)])], DEFAULT_THEME);
    expect(castShadows(once, DEFAULT_THEME)).toBe(once);
  });
});

describe('an item with no outline to cast a shadow from', () => {
  const line = (x2: number, y2: number): SceneElement => ({
    type: 'line',
    x1: 0,
    y1: 0,
    x2,
    y2,
    stroke: '#000',
  });

  it.each([
    ['no elements', []],
    ['a level line', [line(80, 0)]],
    ['two lines with a width and a height', [line(80, 0), line(0, 40)]],
    ['a path with no height', [box(0, 5, 80, 0)]],
    ['a path with no width', [box(5, 0, 0, 80)]],
    ['a single point', [box(5, 5, 0, 0)]],
    ['an empty group', [{ type: 'g', children: [] } as SceneElement]],
    [
      'an icon alone',
      [
        {
          type: 'g',
          className: 'drawsmith-icon',
          children: [box(0, 0, 30, 30, { stroke: 'none' })],
        } as SceneElement,
      ],
    ],
    [
      'words alone',
      [
        {
          type: 'text',
          x: 0,
          y: 0,
          fill: '#000',
          fontSize: 12,
          textAnchor: 'start',
          text: 'Words',
        } as SceneElement,
      ],
    ],
    [
      'a record of a type not known',
      [{ type: 'circle', r: 5 } as unknown as SceneElement],
    ],
  ])('has its shadow taken off: %s', (_, elements) => {
    const item = cast(node(elements));
    expect(item.shadow).toBeUndefined();
    expect('shadow' in item).toBe(false);
    expect(item.elements).toBe(elements);
  });
});
