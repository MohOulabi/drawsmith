import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { sceneShadow } from '../scene/shadow';
import type { SceneTransform } from '../scene/transform';
import type { Scene, SceneItem, SceneShadow } from '../scene/types';
import { drawDoc } from '../test-setup';
import { itemAttributes } from './item';
import { renderSvg } from './render-svg';

const LOW: SceneShadow = {
  ...(sceneShadow(DEFAULT_THEME, 'low') as SceneShadow),
  room: [-3, -2],
};
const HIGH: SceneShadow = {
  ...(sceneShadow(DEFAULT_THEME, 'high') as SceneShadow),
  room: [0, 2],
};

function item(id: string, shadow?: SceneShadow, w = 120): SceneItem {
  return {
    kind: 'node',
    id,
    part: 'node',
    ...(shadow && { shadow }),
    elements: [
      {
        type: 'path',
        d: `M0 0H${w}V40H0Z`,
        fill: 'var(--drawsmith-teal-soft)',
        stroke: 'var(--drawsmith-teal)',
      },
    ],
  };
}

function scene(items: SceneItem[]): Scene {
  return {
    viewBox: { x: -20, y: -20, w: 160, h: 80 },
    title: 'T',
    description: 'D',
    items,
  };
}

/** Every filter reference in `svg`, and every filter id it defines. */
function references(svg: string): { used: string[]; defined: string[] } {
  return {
    used: [...svg.matchAll(/ filter="url\(#([^)"]+)\)"/g)].map(
      m => m[1] as string
    ),
    defined: [...svg.matchAll(/<filter id="([^"]+)"/g)].map(
      m => m[1] as string
    ),
  };
}

describe("an item's shadow among its attributes", () => {
  it('is its name, then the filter the writer made', () => {
    expect(itemAttributes(item('a', LOW), 'p-shadow-low')).toEqual([
      ['class', 'drawsmith-node'],
      ['data-drawsmith-kind', 'node'],
      ['data-drawsmith-id', 'a'],
      ['data-drawsmith-shadow', 'low'],
      ['filter', 'url(#p-shadow-low)'],
    ]);
    expect(
      itemAttributes({ ...item('a', LOW), opacity: 0.5 }).map(([n]) => n)
    ).toEqual([
      'class',
      'data-drawsmith-kind',
      'data-drawsmith-id',
      'opacity',
      'data-drawsmith-shadow',
    ]);
  });

  it('is nothing without a shadow, whatever filter is given', () => {
    expect(itemAttributes(item('a'), 'p-shadow-low')).toEqual(
      itemAttributes(item('a'))
    );
    expect(
      itemAttributes(item('a', { ...LOW, name: 'a b' }), 'x').map(([n]) => n)
    ).toEqual(['class', 'data-drawsmith-kind', 'data-drawsmith-id']);
  });
});

describe('shadows in the SVG string', () => {
  const svg = renderSvg(
    scene([item('a', LOW), item('b', LOW), item('c', HIGH, 40), item('d')])
  );
  const id = /id="(drawsmith-[0-9a-f]{8})"/.exec(svg)?.[1] as string;

  it('writes one filter for each shadow and room, after the style', () => {
    const { used, defined } = references(svg);
    expect(defined).toHaveLength(2);
    expect(used).toEqual([defined[0], defined[0], defined[1]]);
    expect(defined[0]).toMatch(
      new RegExp(`^${id}-shadow-low-3-4-[0-9a-f]{8}$`)
    );
    expect(svg).toContain(
      `</style><defs><filter id="${defined[0]}" x="-0.125" y="-0.25" width="1.25" height="1.5">` +
        '<feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="var(--drawsmith-shadow-low,#19151438)" color-interpolation-filters="sRGB"/></filter>'
    );
    expect(svg).toContain(
      '<feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="var(--drawsmith-shadow-high,#1915142e)" color-interpolation-filters="sRGB"/></filter></defs><g class="drawsmith-node"'
    );
    expect(svg).toContain(
      `<g class="drawsmith-node" data-drawsmith-kind="node" data-drawsmith-id="a" data-drawsmith-shadow="low" filter="url(#${defined[0]})"><path`
    );
  });

  it('embeds the colours of the shadows it uses, in both modes, and no others', () => {
    expect(svg).toContain('--drawsmith-shadow-low:#19151438;');
    expect(svg).toContain('--drawsmith-shadow-high:#1915142e;');
    expect(svg.match(/--drawsmith-shadow-low:/g)).toHaveLength(2);
    expect(svg).toContain('--drawsmith-shadow-high:#000000;}}');
    const one = renderSvg(scene([item('a', LOW)]));
    expect(one).not.toContain('--drawsmith-shadow-high');
    expect(
      renderSvg(scene([item('a', LOW)]), { colors: 'page' })
    ).not.toContain('<style>');
  });

  it('gives the same bytes each time, and an id that follows the shadows', () => {
    const items = [item('a', LOW), item('c', HIGH, 40)];
    expect(renderSvg(scene(items))).toBe(renderSvg(scene(items)));
    const idOf = (s: string): string => s.slice(0, 80).split('"')[3] as string;
    const base = idOf(renderSvg(scene(items)));
    expect(
      idOf(renderSvg(scene([item('a', LOW), item('c', LOW, 40)])))
    ).not.toBe(base);
    expect(
      idOf(
        renderSvg(
          scene([item('a', { ...LOW, blur: 5 }), items[1] as SceneItem])
        )
      )
    ).not.toBe(base);
  });

  it('is the hashed writing with the id put in front of each filter name', () => {
    const items = [item('a', LOW), item('c', HIGH, 40)];
    const hashed = renderSvg(scene(items));
    const own = /id="([^"]+)"/.exec(hashed)?.[1] as string;
    // Given the same id as a prefix, the whole string is the same: the
    // id is all that was put in after hashing.
    expect(renderSvg(scene(items), { idPrefix: own })).toBe(hashed);
    const twice = renderSvg(scene(items), { idPrefix: 'second' });
    expect(references(twice).defined.every(d => d.startsWith('second-'))).toBe(
      true
    );
    expect(twice.replaceAll('second', own)).toBe(hashed);
  });

  it('writes nothing at all for a scene without a shadow', () => {
    const plain = renderSvg(scene([item('a'), item('d')]));
    expect(plain).not.toContain('<defs');
    expect(plain).not.toContain('filter');
    expect(plain).not.toContain('--drawsmith-shadow');
    expect(plain).not.toContain('data-drawsmith-shadow');
  });

  it('writes no reference for a shadow it wrote no filter for', () => {
    const { room: _, ...noRoom } = LOW;
    const out = renderSvg(
      scene([
        item('a', noRoom),
        item('b', { ...LOW, room: [9, 9] }),
        item('c', { ...LOW, x: Number.NaN }),
        { ...item('d', LOW), part: 'background', kind: 'background' },
      ]),
      { background: false }
    );
    expect(out).not.toContain('filter');
    expect(out).not.toContain('<defs');
    expect(out.match(/data-drawsmith-shadow="low"/g)).toHaveLength(3);
  });

  it('keeps a document that writes control characters apart from the ids', () => {
    const odd = item('a\u0001', LOW);
    const out = renderSvg(scene([odd]));
    const { used, defined } = references(out);
    expect(used).toEqual(defined);
    expect(out).toContain('data-drawsmith-id="a\u0001"');
  });
});

describe('a shadow a scene transform adds', () => {
  const DOC: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'Alpha', x: 0, y: 0, w: 120, h: 40 },
      { id: 'b', label: 'Beta', x: 200, y: 0, w: 40, h: 14 },
    ],
    edges: [{ id: 'e', from: 'a', to: 'b' }],
  };
  const theme = createTheme({
    shadows: { glow: { x: 0, y: 0, blur: 12 } },
    light: { shadows: { glow: '#3f6e9455' } },
  });
  const transformScene: SceneTransform = (s, context) => ({
    ...s,
    items: s.items.map(i =>
      i.part === 'node' || i.part === 'edge'
        ? { ...i, shadow: sceneShadow(context.theme, 'glow') as SceneShadow }
        : i
    ),
  });

  it('is given its room from what the item draws, and none on a line', () => {
    const { scene: built, svg } = drawDoc(DOC, {
      theme,
      transformScene,
      render: { theme },
    });
    const rooms = built.items.map(i => [i.part, i.id, i.shadow?.room]);
    // Reach 18 + 0.7 + 1 = 19.7: a quarter of 120 holds it and a quarter
    // of 40 does not, so half; the small node needs two of its heights.
    expect(rooms).toContainEqual(['node', 'a', [-2, -1]]);
    expect(rooms).toContainEqual(['node', 'b', [-1, 1]]);
    expect(rooms).toContainEqual(['edge', 'e', [-2, 1]]);
    const { used, defined } = references(svg);
    expect(used).toHaveLength(3);
    expect(new Set(used)).toEqual(new Set(defined));
    expect(svg).toContain('--drawsmith-shadow-glow:#3f6e9455;');
    expect(svg).toContain(
      'flood-color="var(--drawsmith-shadow-glow,#3f6e9455)"'
    );
  });
});
