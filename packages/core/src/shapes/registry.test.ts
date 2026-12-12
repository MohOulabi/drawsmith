import { describe, expect, it } from 'vitest';

import type { DiagramNode } from '../model';
import {
  type ShapeStyle,
  type SvgElement,
  shapeElements,
  shapeSvg,
} from '../svg/shapes';
import {
  nodeAnchors,
  resolvePort,
  type ShapeDefinition,
  shapeBox,
  shapeListProblems,
  shapeRegistry,
} from './index';

const STYLE: ShapeStyle = {
  fill: 'var(--drawsmith-fill)',
  stroke: 'var(--drawsmith-teal)',
};

/** A host shape as a host would write it: a gate with a named output. */
const GATE: ShapeDefinition = {
  name: 'custom:acme/gate',
  size: { w: 100, h: 60 },
  outline: (w, h) =>
    `M0,0 L${w * 0.7},0 L${w},${h / 2} L${w * 0.7},${h} L0,${h} Z`,
  parts: (w, h) => [
    { type: 'line', x1: 10, y1: h / 2, x2: w * 0.5, y2: h / 2 },
    { type: 'text', x: w * 0.35, y: h * 0.3, text: '&', size: 10 },
  ],
  label: (w, h) => ({ x: 0, y: 0, w: w * 0.7, h }),
  ports: [
    { name: 'in', x: 0, y: 0.5, dir: 'left' },
    { name: 'out', x: 1, y: 0.5, dir: 'right' },
  ],
};

/** A switch whose outputs come from the node's data: one port per case. */
const SWITCH: ShapeDefinition = {
  name: 'custom:switch',
  size: { w: 160, h: 60 },
  outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
  ports: node => {
    const cases = node.meta?.cases;
    const list = Array.isArray(cases) ? cases.map(String) : [];
    return list.map((name, i) => ({
      name,
      x: (i + 1) / (list.length + 1),
      y: 1,
      dir: 'bottom' as const,
    }));
  },
};

/** A React-like renderer: it maps records to elements by their `type` alone,
 *  knowing nothing about shapes. */
interface Element {
  tag: string;
  props: Record<string, unknown>;
  children: (Element | string)[];
}
function toElement(el: SvgElement): Element {
  const { type, ...rest } = el;
  const props: Record<string, unknown> = { ...rest };
  delete props.children;
  delete props.text;
  const children =
    el.type === 'g'
      ? el.children.map(toElement)
      : el.type === 'text'
        ? [el.text]
        : [];
  return { tag: type, props, children };
}

describe('host shapes', () => {
  it('draw through both outputs from one definition', () => {
    const registry = shapeRegistry([GATE]);
    const node: DiagramNode = {
      id: 'g',
      shape: 'custom:acme/gate',
      x: 5,
      y: 7,
    };
    const def = registry.get(node.shape);
    expect(def).toBe(GATE);
    const box = shapeBox(registry, node);
    expect(box).toEqual({ x: 5, y: 7, w: 100, h: 60 });

    const svg = shapeSvg(def, node, box, STYLE);
    expect(svg).toBe(
      '<g class="drawsmith-shape" data-drawsmith-shape="custom:acme/gate" transform="translate(5 7)">' +
        '<path d="M0,0 L70,0 L100,30 L70,60 L0,60 Z" fill="var(--drawsmith-fill)" stroke="var(--drawsmith-teal)" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<line x1="10" y1="30" x2="50" y2="30" stroke="var(--drawsmith-teal)" stroke-width="1.6"/>' +
        '<text x="35" y="18" fill="var(--drawsmith-teal)" font-size="10" text-anchor="middle" class="drawsmith-shape-text">&amp;</text>' +
        '</g>'
    );

    const tree = toElement(shapeElements(def, node, box, STYLE));
    expect(tree.tag).toBe('g');
    expect(tree.props.transform).toBe('translate(5 7)');
    expect(tree.children.map(c => (c as Element).tag)).toEqual([
      'path',
      'line',
      'text',
    ]);
    expect((tree.children[0] as Element).props).toMatchObject({
      d: 'M0,0 L70,0 L100,30 L70,60 L0,60 Z',
      strokeWidth: 1.6,
      strokeLinejoin: 'round',
    });
    expect((tree.children[2] as Element).children).toEqual(['&']);
  });

  it('resolve named ports, sides and nothing', () => {
    const registry = shapeRegistry([GATE]);
    const node: DiagramNode = {
      id: 'g',
      shape: 'custom:acme/gate',
      x: 0,
      y: 0,
      w: 200,
      h: 100,
    };
    expect(resolvePort(registry, node, 'out')).toEqual({
      name: 'out',
      x: 200,
      y: 50,
      dir: 'right',
    });
    expect(resolvePort(registry, node, 'top')).toEqual({
      name: 'top',
      x: 100,
      y: 0,
      dir: 'top',
    });
    expect(resolvePort(registry, node, 'nope')).toBeUndefined();
    expect(resolvePort(registry, node, 'OUT')).toBeUndefined();
    expect(resolvePort(registry, node, undefined)).toBeUndefined();
    expect(nodeAnchors(registry, node).map(a => a.name)).toEqual([
      'top',
      'right',
      'bottom',
      'left',
      'in',
      'out',
    ]);
  });

  it('can compute ports from the node', () => {
    const registry = shapeRegistry([SWITCH]);
    const node: DiagramNode = {
      id: 's',
      shape: 'custom:switch',
      x: 0,
      y: 0,
      meta: { cases: ['a', 'b', 'c'] },
    };
    expect(resolvePort(registry, node, 'b')).toEqual({
      name: 'b',
      x: 80,
      y: 60,
      dir: 'bottom',
    });
    expect(nodeAnchors(registry, node).map(a => a.name)).toEqual([
      'top',
      'right',
      'bottom',
      'left',
      'a',
      'b',
      'c',
    ]);
    // Ports the data makes invalid are left out, never thrown.
    const bad = { ...node, meta: { cases: ['top', 'ok', '-x', 'ok'] } };
    expect(nodeAnchors(registry, bad).map(a => a.name)).toEqual([
      'top',
      'right',
      'bottom',
      'left',
      'ok',
    ]);
    expect(shapeSvg(SWITCH, node, shapeBox(registry, node), STYLE)).toContain(
      'd="M0,0 H160 V60 H0 Z"'
    );
  });

  it('fall back to rect where they are not given', () => {
    const registry = shapeRegistry();
    const node: DiagramNode = { id: 'x', shape: 'custom:acme/gate' };
    expect(registry.get(node.shape).name).toBe('rect');
    expect(registry.get(undefined).name).toBe('rect');
    expect(registry.get('not a shape').name).toBe('rect');
    expect(resolvePort(registry, node, 'out')).toBeUndefined();
    expect(shapeBox(registry, node)).toEqual({ x: 0, y: 0, w: 138, h: 56 });
  });

  it('stay in the registry of the list they were given in', () => {
    const a = shapeRegistry([GATE]);
    const b = shapeRegistry([SWITCH]);
    expect(a.has('custom:acme/gate')).toBe(true);
    expect(b.has('custom:acme/gate')).toBe(false);
    expect(shapeRegistry().has('custom:acme/gate')).toBe(false);
    expect(a.names().at(-1)).toBe('custom:acme/gate');
  });

  it('make one registry per list, and the built-ins for none', () => {
    const list = [GATE, SWITCH];
    expect(shapeRegistry(list)).toBe(shapeRegistry(list));
    expect(shapeRegistry([GATE])).not.toBe(shapeRegistry([GATE]));
    expect(shapeRegistry([])).toBe(shapeRegistry());
    expect(shapeRegistry(list).names().slice(-2)).toEqual([
      'custom:acme/gate',
      'custom:switch',
    ]);
  });

  it('are drawn as rect, never thrown, when their functions fail', () => {
    const broken: ShapeDefinition = {
      ...GATE,
      name: 'custom:broken',
      outline: (w, h) => (w > 500 ? 'M0,0 L1,1' : `M0,0 H${w} V${h} Z`),
      ports: node => {
        if (node.meta) throw new Error('boom');
        return [];
      },
    };
    const registry = shapeRegistry([broken]);
    const node: DiagramNode = { id: 'b', shape: 'custom:broken', meta: {} };
    const g = shapeElements(broken, node, { x: 0, y: 0, w: 600, h: 60 }, STYLE);
    expect(g.children[0]).toMatchObject({ type: 'path' });
    expect((g.children[0] as { d: string }).d).toMatch(/^M2,0 L598,0 A2,2/);
    expect(nodeAnchors(registry, node)).toHaveLength(4);
  });
});

describe('a stand-in', () => {
  it('may name any built-in shape, or be left out', () => {
    expect(() =>
      shapeRegistry([{ ...GATE, standIn: 'diamond' }])
    ).not.toThrow();
    expect(shapeListProblems([GATE])).toEqual([]);
  });

  it('changes nothing that is drawn: a node whose definition is absent is a rectangle', () => {
    const registry = shapeRegistry([{ ...GATE, standIn: 'diamond' }]);
    expect(registry.get('custom:acme/gate').standIn).toBe('diamond');
    expect(registry.get('custom:not-given').name).toBe('rect');
    expect(shapeRegistry().get('custom:acme/gate').name).toBe('rect');
  });

  it('has no ports of its shape: a line naming one is left to the router, as for any port a shape lacks', () => {
    const node: DiagramNode = {
      id: 'g',
      shape: 'custom:acme/gate',
      w: 100,
      h: 60,
    };
    expect(resolvePort(shapeRegistry([GATE]), node, 'out')).toMatchObject({
      name: 'out',
    });
    expect(resolvePort(shapeRegistry(), node, 'out')).toBeUndefined();
    expect(resolvePort(shapeRegistry(), node, 'left')).toMatchObject({
      name: 'left',
    });
  });
});

describe('a list that cannot be used', () => {
  const ok = GATE;
  const cases: [string, unknown, string][] = [
    ['a built-in name', { ...ok, name: 'rect' }, 'rect is a built-in shape'],
    ['a name without custom:', { ...ok, name: 'gate' }, 'is not custom:<name>'],
    [
      'an empty custom name',
      { ...ok, name: 'custom:' },
      'is not custom:<name>',
    ],
    ['a zero width', { ...ok, size: { w: 0, h: 10 } }, 'size.w must be'],
    ['a missing size', { ...ok, size: undefined }, 'size.w must be'],
    [
      'a minimum above the size',
      { ...ok, minSize: { w: 500, h: 10 } },
      'minSize must not be larger than size',
    ],
    ['no outline', { ...ok, outline: 'M0,0 Z' }, 'outline must be a function'],
    [
      'an open outline',
      { ...ok, outline: () => 'M0,0 L10,0 L10,10' },
      'every subpath is closed',
    ],
    [
      'an outline with NaN',
      { ...ok, outline: () => 'M0,0 LNaN,0 Z' },
      'every subpath is closed',
    ],
    [
      'an outline that throws',
      {
        ...ok,
        outline: () => {
          throw new Error('nope');
        },
      },
      'outline threw at the default size',
    ],
    [
      'parts that are not a function',
      { ...ok, parts: [] },
      'parts must be a function',
    ],
    [
      'a stand-in that is not a built-in shape',
      { ...ok, standIn: 'blob' },
      'standIn "blob" is not a built-in shape; use one of rect, round, stadium,',
    ],
    [
      'a stand-in written in other letters',
      { ...ok, standIn: 'Rect' },
      'standIn "Rect" is not a built-in shape; the nearest is "rect"',
    ],
    [
      'a stand-in that names a built-in with more words',
      { ...ok, standIn: 'rectangle' },
      'standIn "rectangle" is not a built-in shape; the nearest is "rect"',
    ],
    [
      'a stand-in a letter away from a built-in',
      { ...ok, standIn: 'diamon' },
      'standIn "diamon" is not a built-in shape; the nearest is "diamond"',
    ],
    [
      'a stand-in that is a host shape',
      { ...ok, standIn: 'custom:acme/gate' },
      'is not a built-in shape',
    ],
    [
      'a port named after a side',
      { ...ok, ports: [{ name: 'Left', x: 0, y: 0.5 }] },
      'is reserved',
    ],
    [
      'a port named auto',
      { ...ok, ports: [{ name: 'AUTO', x: 0, y: 0.5 }] },
      'is reserved',
    ],
    [
      'a port name with a space',
      { ...ok, ports: [{ name: 'a b', x: 0, y: 0.5 }] },
      'must be letters, digits',
    ],
    [
      'a port name that is too long',
      { ...ok, ports: [{ name: 'p'.repeat(65), x: 0, y: 0.5 }] },
      'longer than 64',
    ],
    [
      'a port outside the box',
      { ...ok, ports: [{ name: 'p', x: 1.2, y: 0.5 }] },
      'x must be a number from 0 to 1',
    ],
    [
      'a port with a bad direction',
      { ...ok, ports: [{ name: 'p', x: 1, y: 0.5, dir: 'up' }] },
      'dir must be a side',
    ],
    [
      'two ports with one name',
      {
        ...ok,
        ports: [
          { name: 'p', x: 1, y: 0.5 },
          { name: 'P', x: 0, y: 0.5 },
        ],
      },
      'port name P is used twice',
    ],
  ];

  it.each(cases)('refuses %s', (_, definition, message) => {
    expect(() => shapeRegistry([GATE, definition as ShapeDefinition])).toThrow(
      `shapes[1]: `
    );
    expect(shapeListProblems([GATE, definition])).toEqual([
      expect.stringContaining(message),
    ]);
  });

  it('refuses a name given twice, even for the same definition', () => {
    expect(shapeListProblems([GATE, GATE])).toEqual([
      'shapes[1]: custom:acme/gate appears twice',
    ]);
    expect(shapeListProblems([GATE, { ...GATE }])).toEqual([
      'shapes[1]: custom:acme/gate appears twice',
    ]);
  });

  it('names every problem at once, and makes nothing', () => {
    let error: unknown;
    try {
      shapeRegistry([
        { ...GATE, name: 'rect' },
        GATE,
        { ...GATE, size: 0 as never },
        { ...GATE, name: 'custom:acme/other', standIn: 'blob' as never },
      ]);
    } catch (e) {
      error = e;
    }
    expect((error as { problems: string[] }).problems).toEqual([
      'shapes[0]: rect is a built-in shape; host shapes are named custom:<name>',
      expect.stringMatching(/^shapes\[2\]: size/),
      expect.stringMatching(
        /^shapes\[3\]: standIn "blob" is not a built-in shape; use one of rect, round, .*, text$/
      ),
    ]);
    expect(shapeListProblems('not a list')).toEqual([
      'shapes must be an array',
    ]);
  });
});
