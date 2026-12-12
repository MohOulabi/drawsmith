import type {
  Scene,
  SceneGroup,
  SceneItem,
  SceneShadow,
} from '@drawsmith/core/svg';
import { castShadows, isShadowCopies, renderSvg } from '@drawsmith/core/svg';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { stripItem } from '../diagram/content';
import { createFarBuilder, FAR_STYLE } from '../diagram/far';
import { FarItems } from '../diagram/far-layer';
import { SceneSvg } from '../diagram/scene';
import { CanvasItems } from './items';

/* A shadow is a group of copies of the item's outline inside the item,
   which the builder makes. Every writer of items draws it as it draws any
   other element, with nothing of its own: these hold that each draws the
   same group, that no writer draws a filter, and that what a view strips
   from an item or merges far away keeps or drops it whole. */

/** The default theme's shadows, as the builder puts them on an item. */
const SHADOWS: Record<string, SceneShadow> = {
  low: {
    name: 'low',
    x: 0,
    y: 1,
    blur: 4,
    color: 'var(--drawsmith-shadow-low,#19151438)',
  },
  high: {
    name: 'high',
    x: 0,
    y: 6,
    blur: 16,
    color: 'var(--drawsmith-shadow-high,#1915142e)',
  },
};

function node(id: string, shadow: string | null, w = 120): SceneItem {
  const cast = shadow ? SHADOWS[shadow] : undefined;
  return {
    kind: 'node',
    id,
    part: 'node',
    ...(cast && { shadow: cast }),
    elements: [
      {
        type: 'g',
        className: 'drawsmith-shape',
        'data-drawsmith-shape': 'rect',
        transform: 'translate(10 10)',
        children: [
          {
            type: 'path',
            d: `M0 0H${w}V40H0Z`,
            fill: '#eee',
            stroke: '#000',
            strokeWidth: 1.4,
            'data-drawsmith-piece': 'outline',
          },
        ],
      },
      {
        type: 'text',
        x: 20,
        y: 30,
        fill: '#000',
        fontSize: 12,
        textAnchor: 'start',
        text: id,
      },
    ],
  };
}

const SCENE: Scene = {
  viewBox: { x: -20, y: -20, w: 440, h: 340 },
  title: 'T',
  description: 'D',
  items: castShadows(
    [node('a', 'low'), node('b', 'high', 40), node('plain', null)],
    DEFAULT_THEME
  ),
};

/** What each group of copies in `markup` paints: the path data, stroke
 *  width and opacities of its paths, in order. */
function groups(markup: string): string[][] {
  return markup
    .split('data-drawsmith-shadow-copies="')
    .slice(1)
    .map(part =>
      (
        part.split('class="drawsmith-shape"')[0]?.match(/<path [^>]*>/g) ?? []
      ).map(path =>
        ['d', 'stroke-width', 'fill-opacity', 'stroke-opacity']
          .map(name => new RegExp(` ${name}="([^"]*)"`).exec(path)?.[1] ?? '')
          .join(' ')
      )
    );
}

describe('shadows drawn as copies', () => {
  it('are built into the items that cast one, first among their elements', () => {
    const [a, b, plain] = SCENE.items as SceneItem[];
    expect(isShadowCopies(a?.elements[0])).toBe(true);
    expect(isShadowCopies(b?.elements[0])).toBe(true);
    expect(plain?.elements.some(isShadowCopies)).toBe(false);
  });

  it('are drawn the same by the string, the viewer and the canvas, with no filter', () => {
    const svg = renderSvg(SCENE);
    const viewer = renderToStaticMarkup(<SceneSvg scene={SCENE} />);
    const canvas = renderToStaticMarkup(
      <svg>
        <title>t</title>
        <CanvasItems scene={SCENE} shift={() => undefined} />
      </svg>
    );
    for (const markup of [svg, viewer, canvas]) {
      expect(markup).not.toContain('filter');
      expect(markup).not.toContain('<defs');
      expect(markup.match(/data-drawsmith-shadow="/g)).toHaveLength(2);
      expect(markup.match(/data-drawsmith-shadow-copies="/g)).toHaveLength(2);
      expect(markup).toContain('pointer-events="none"');
    }
    const fromString = groups(svg);
    expect(fromString.map(g => g.length)).toEqual([3, 8]);
    expect(groups(viewer)).toEqual(fromString);
    expect(groups(canvas)).toEqual(fromString);
  });

  it('keep the copies under host content that replaces the words, and drop them under content that replaces the whole node', () => {
    const a = SCENE.items[0] as SceneItem;
    const shape = stripItem(a, 'shape');
    expect(shape.shadow).toBe(a.shadow);
    expect(shape.elements[0]).toBe(a.elements[0]);
    const nothing = stripItem(a, 'nothing');
    expect(nothing.shadow).toBeUndefined();
    expect(nothing.elements.some(isShadowCopies)).toBe(false);
  });
});

describe('a shadow from far away', () => {
  it("is hidden by the view's stylesheet from the first level", () => {
    expect(FAR_STYLE).toContain(
      '.drawsmith-diagram[data-drawsmith-far] .drawsmith-shadow-copies{display:none}'
    );
    expect(FAR_STYLE).not.toContain('filter');
  });

  it('is not in the merged drawing, nor on an item drawn alone in it', () => {
    const frame: SceneItem = castShadows(
      [
        {
          kind: 'group',
          id: 'f',
          part: 'frame',
          shadow: SHADOWS.high,
          elements: [
            {
              type: 'path',
              d: 'M0 0H400V300H0Z',
              fill: '#fafafa',
              stroke: '#999',
            },
          ],
        },
      ],
      DEFAULT_THEME
    )[0] as SceneItem;
    expect(isShadowCopies(frame.elements[0])).toBe(true);
    const scene: Scene = { ...SCENE, items: [frame, ...SCENE.items] };
    const drawing = createFarBuilder().build(scene);
    const markup = renderToStaticMarkup(
      <svg>
        <title>t</title>
        <FarItems drawing={drawing} />
      </svg>
    );
    expect(markup).not.toContain('drawsmith-shadow-copies');
    expect(markup).not.toContain('--drawsmith-shadow');
    // The frame drawn alone keeps its own path.
    expect(markup).toContain('M0 0H400V300H0Z');
    expect((frame.elements[0] as SceneGroup).children.length).toBeGreaterThan(
      0
    );
  });
});
