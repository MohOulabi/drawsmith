import { describe, expect, it } from 'vitest';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { sceneShadow, settleShadows } from './shadow';
import type { SceneElement, SceneItem, SceneShadow } from './types';

const LOW = sceneShadow(DEFAULT_THEME, 'low') as SceneShadow;
const HIGH = sceneShadow(DEFAULT_THEME, 'high') as SceneShadow;

function box(x: number, y: number, w: number, h: number): SceneElement {
  return {
    type: 'path',
    d: `M${x} ${y}H${x + w}V${y + h}H${x}Z`,
    fill: '#fff',
    stroke: '#000',
    strokeWidth: 1.4,
  };
}

function node(
  elements: SceneElement[],
  shadow: SceneShadow | undefined = LOW
): SceneItem {
  return {
    kind: 'node',
    id: 'a',
    part: 'node',
    ...(shadow && { shadow }),
    elements,
  };
}

function settled(item: SceneItem, theme = DEFAULT_THEME): SceneItem {
  return settleShadows([item], theme)[0] as SceneItem;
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

describe('the room a shadow is given', () => {
  it('is the least power of two of each side that holds its reach', () => {
    // low reaches 0 + 6 + 0.7 + 1 = 7.7 across and 8.7 down.
    expect(settled(node([box(0, 0, 120, 40)])).shadow?.room).toEqual([-3, -2]);
    // high reaches 24 + 1.7 = 25.7 across and 31.7 down: the 40 by 14 box
    // needs its own width and four heights.
    expect(settled(node([box(0, 0, 40, 14)], HIGH)).shadow?.room).toEqual([
      0, 2,
    ]);
    expect(settled(node([box(0, 0, 2000, 1200)], HIGH)).shadow?.room).toEqual([
      -6, -5,
    ]);
  });

  it('is found by doubling, exactly, at a reach that is a power of a side', () => {
    const exact = createTheme({
      shadows: { even: { x: 0, y: 0, blur: 2 } },
      light: { shadows: { even: '#000' } },
      marks: {},
    });
    const even = sceneShadow(exact, 'even') as SceneShadow;
    // With no outline the reach is 3 + 1 = 4 on both axes.
    const bare = (w: number, h: number): SceneElement => ({
      type: 'path',
      d: `M0 0H${w}V${h}H0Z`,
      fill: '#fff',
      stroke: 'none',
    });
    for (let k = -6; k <= 6; k++) {
      const side = 4 / 2 ** k;
      const at = settled(node([bare(side, side)], even), exact);
      expect(at.shadow?.room).toEqual([k, k]);
      if (k < 6) {
        // A side a hair shorter needs the next power.
        const under = settled(node([bare(side * 0.999, side)], even), exact);
        expect(under.shadow?.room).toEqual([k + 1, k]);
      }
    }
  });

  it('stops at a sixty-fourth of a side and at sixty-four sides', () => {
    expect(
      settled(node([box(0, 0, 100000, 100000)], LOW)).shadow?.room
    ).toEqual([-6, -6]);
    const far = createTheme({
      shadows: { far: { x: 64, y: -64, blur: 64 } },
      light: { shadows: { far: '#000' } },
    });
    const widest = settled(
      node([box(0, 0, 0.5, 0.5)], sceneShadow(far, 'far')),
      far
    );
    expect(widest.shadow?.room).toEqual([6, 6]);
  });

  it("counts the widest outline, the item's own or a mark's", () => {
    const thin = settled(node([box(0, 0, 61.6, 100)])).shadow?.room;
    // 7.7 fits an eighth of 61.6 exactly; a wider outline does not.
    expect(thin?.[0]).toBe(-3);
    const thick = node([
      { ...box(0, 0, 61.6, 100), strokeWidth: 3 } as SceneElement,
    ]);
    expect(settled(thick).shadow?.room?.[0]).toBe(-2);
    const marked = createTheme({ marks: { busy: { strokeWidth: 3 } } });
    expect(
      settled(node([box(0, 0, 61.6, 100)]), marked).shadow?.room?.[0]
    ).toBe(-2);
  });

  it('is measured from the paths the item draws, through its groups', () => {
    const moved = node([
      {
        type: 'g',
        transform: 'translate(500 500) scale(2)',
        children: [box(0, 0, 60, 20)],
      },
    ]);
    expect(settled(moved).shadow?.room).toEqual(
      settled(node([box(0, 0, 120, 40)])).shadow?.room
    );
    const round = node([
      {
        type: 'path',
        d: 'M0 20A60 20 0 1 0 120 20A60 20 0 1 0 0 20Z',
        fill: '#fff',
        stroke: 'none',
      },
    ]);
    // No outline: 7 across and 8 down.
    expect(settled(round).shadow?.room).toEqual([-4, -2]);
  });

  it('gives words alone a small box, so their shadow is never cut', () => {
    const words = node([
      {
        type: 'text',
        x: 50,
        y: 20,
        fill: '#000',
        fontSize: 15,
        textAnchor: 'middle',
        text: 'Words',
      },
    ]);
    // A fifth of the size across and half of it down: 3 by 7.5.
    expect(settled(words).shadow?.room).toEqual([2, 1]);
  });

  it('keeps the same items when nothing changes', () => {
    const plain: SceneItem[] = [
      { kind: 'node', id: 'a', part: 'node', elements: [box(0, 0, 10, 10)] },
    ];
    expect(settleShadows(plain, DEFAULT_THEME)).toBe(plain);
    const once = settleShadows([node([box(0, 0, 120, 40)])], DEFAULT_THEME);
    const twice = settleShadows(once, DEFAULT_THEME);
    expect(twice).toBe(once);
  });
});

describe('an item with nothing to cast a shadow from', () => {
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
    ['an upright line', [line(0, 80)]],
    ['a path with no height', [box(0, 5, 80, 0)]],
    ['a path with no width', [box(5, 0, 0, 80)]],
    ['a single point', [box(5, 5, 0, 0)]],
    ['an empty group', [{ type: 'g', children: [] } as SceneElement]],
    [
      'blank text',
      [
        {
          type: 'text',
          x: 0,
          y: 0,
          fill: '#000',
          fontSize: 12,
          textAnchor: 'start',
          text: '  ',
        } as SceneElement,
      ],
    ],
    [
      'a record of a type not known',
      [{ type: 'circle', r: 5 } as unknown as SceneElement],
    ],
  ])('has its shadow taken off: %s', (_, elements) => {
    const item = settled(node(elements));
    expect(item.shadow).toBeUndefined();
    expect('shadow' in item).toBe(false);
    expect(item.elements).toBe(elements);
  });

  it('keeps it when two lines together have a width and a height', () => {
    expect(settled(node([line(80, 0), line(0, 40)])).shadow?.room).toEqual([
      -3, -2,
    ]);
  });
});
