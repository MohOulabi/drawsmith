import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { castShadows, sceneShadow } from '../scene/shadow';
import type { SceneTransform } from '../scene/transform';
import type { Scene, SceneItem, SceneShadow } from '../scene/types';
import { drawDoc } from '../test-setup';
import { itemAttributes } from './item';
import { renderSvg } from './render-svg';

const LOW = sceneShadow(DEFAULT_THEME, 'low') as SceneShadow;
const HIGH = sceneShadow(DEFAULT_THEME, 'high') as SceneShadow;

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

/** A scene of `items` with their shadows drawn, as the builder leaves it. */
function scene(items: SceneItem[]): Scene {
  return {
    viewBox: { x: -20, y: -20, w: 160, h: 80 },
    title: 'T',
    description: 'D',
    items: castShadows(items, DEFAULT_THEME),
  };
}

describe("an item's shadow among its attributes", () => {
  it('is its name, after the opacity', () => {
    expect(itemAttributes(item('a', LOW))).toEqual([
      ['data-drawsmith-part', 'node'],
      ['data-drawsmith-kind', 'node'],
      ['data-drawsmith-id', 'a'],
      ['data-drawsmith-shadow', 'low'],
    ]);
    expect(
      itemAttributes({ ...item('a', LOW), opacity: 0.5 }).map(([n]) => n)
    ).toEqual([
      'data-drawsmith-part',
      'data-drawsmith-kind',
      'data-drawsmith-id',
      'opacity',
      'data-drawsmith-shadow',
    ]);
  });

  it('is nothing without a shadow, or with a name that cannot be one', () => {
    expect(
      itemAttributes(item('a', { ...LOW, name: 'a b' })).map(([n]) => n)
    ).toEqual([
      'data-drawsmith-part',
      'data-drawsmith-kind',
      'data-drawsmith-id',
    ]);
  });
});

describe('shadows in the SVG string', () => {
  const svg = renderSvg(
    scene([item('a', LOW), item('b', LOW), item('c', HIGH, 40), item('d')])
  );

  it('writes each as its group of copies, first in the item, with no filter', () => {
    expect(svg).not.toContain('filter');
    expect(svg).not.toContain('<defs');
    expect(svg).toContain(
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="a" data-drawsmith-shadow="low"><g class="drawsmith-shadow-copies" data-drawsmith-shadow-copies="low" transform="translate(0 1)" pointer-events="none"><path d="M0 0H120V40H0Z" fill="var(--drawsmith-shadow-low,#19151438)" stroke="none" fill-opacity="'
    );
    expect(svg.match(/data-drawsmith-shadow-copies="low"/g)).toHaveLength(2);
    expect(svg.match(/data-drawsmith-shadow-copies="high"/g)).toHaveLength(1);
    expect(svg).toContain(
      'fill="none" stroke="var(--drawsmith-shadow-high,#1915142e)" stroke-width="41" stroke-linejoin="round" stroke-opacity="'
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
          scene([item('a', { ...LOW, blur: 6 }), items[1] as SceneItem])
        )
      )
    ).not.toBe(base);
    // Given its own id, the drawing is the same but for the id.
    const hashed = renderSvg(scene(items));
    expect(renderSvg(scene(items), { idPrefix: base })).toBe(hashed);
  });

  it('writes nothing at all for a scene without a shadow', () => {
    const plain = renderSvg(scene([item('a'), item('d')]));
    expect(plain).not.toContain('<defs');
    expect(plain).not.toContain('filter');
    expect(plain).not.toContain('--drawsmith-shadow');
    expect(plain).not.toContain('data-drawsmith-shadow');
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

  it('is drawn from what the item draws as its outline, and taken off a line', () => {
    const { scene: built, svg } = drawDoc(DOC, {
      theme,
      transformScene,
      render: { theme },
    });
    const cast = built.items.filter(i => i.shadow).map(i => [i.part, i.id]);
    expect(cast).toEqual([
      ['node', 'a'],
      ['node', 'b'],
    ]);
    expect(svg.match(/data-drawsmith-shadow-copies="glow"/g)).toHaveLength(2);
    expect(svg).not.toContain('filter');
    expect(svg).toContain('--drawsmith-shadow-glow:#3f6e9455;');
    expect(svg).toContain('stroke="var(--drawsmith-shadow-glow,#3f6e9455)"');
  });
});
