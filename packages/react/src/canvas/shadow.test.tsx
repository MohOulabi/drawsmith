import type { Scene, SceneItem, SceneShadow } from '@drawsmith/core/svg';
import { renderSvg } from '@drawsmith/core/svg';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { stripItem } from '../diagram/content';
import { createFarBuilder, FAR_STYLE } from '../diagram/far';
import { FarItems } from '../diagram/far-layer';
import { MarkedGroup } from '../diagram/marks-view';
import { SceneItems, SceneSvg } from '../diagram/scene';
import { CanvasItems } from './items';

/* Safari's engine draws nothing at all for an item whose `filter` names a
   filter that is not in the page. So every writer of items is held here
   to one rule: each reference it writes resolves to a filter it wrote,
   inside the same `<svg>`, whatever was swapped, shifted or moved. */

const LOW: SceneShadow = {
  name: 'low',
  x: 0,
  y: 1,
  blur: 4,
  color: 'var(--drawsmith-shadow-low,#19151438)',
  room: [-3, -2],
};
const HIGH: SceneShadow = {
  name: 'high',
  x: 0,
  y: 6,
  blur: 16,
  color: 'var(--drawsmith-shadow-high,#1915142e)',
  room: [0, 2],
};

function node(id: string, shadow: SceneShadow | null, w = 120): SceneItem {
  return {
    kind: 'node',
    id,
    part: 'node',
    ...(shadow && { shadow }),
    elements: [
      { type: 'path', d: `M0 0H${w}V40H0Z`, fill: '#eee', stroke: '#000' },
      {
        type: 'text',
        x: 10,
        y: 20,
        fill: '#000',
        fontSize: 12,
        textAnchor: 'start',
        text: id,
      },
    ],
  };
}

const FRAME: SceneItem = {
  kind: 'group',
  id: 'f',
  part: 'frame',
  shadow: { ...HIGH, room: [-4, -3] },
  elements: [
    { type: 'path', d: 'M0 0H400V300H0Z', fill: '#fafafa', stroke: '#999' },
  ],
};

const { room: _, ...NO_ROOM } = LOW;

const SCENE: Scene = {
  viewBox: { x: -20, y: -20, w: 440, h: 340 },
  title: 'T',
  description: 'D',
  items: [
    FRAME,
    node('a', LOW),
    node('b', LOW),
    node('c', HIGH, 40),
    node('plain', null),
    // What the builder leaves on an item with nothing to cast from, had
    // a scene been made by hand: a record with no room.
    node('unmeasured', NO_ROOM),
  ],
};

/** Each `<svg>` of some markup with the filters it defines and the ones
 *  its items name. */
function svgs(markup: string): { defined: string[]; used: string[] }[] {
  return [...markup.matchAll(/<svg[\s\S]*?<\/svg>/g)].map(m => ({
    defined: [...m[0].matchAll(/<filter id="([^"]+)"/g)].map(
      f => f[1] as string
    ),
    used: [...m[0].matchAll(/ filter="url\(#([^)"]+)\)"/g)].map(
      f => f[1] as string
    ),
  }));
}

function resolved(markup: string, references: number): string[] {
  const all = svgs(markup);
  expect(all).toHaveLength(1);
  const { defined, used } = all[0] as (typeof all)[number];
  expect(used).toHaveLength(references);
  for (const id of used) expect(defined).toContain(id);
  expect(new Set(defined).size).toBe(defined.length);
  // No filter is written that nothing names.
  expect(new Set(defined)).toEqual(new Set(used));
  expect(markup).not.toMatch(/filter="(?!url\(#)/);
  return defined;
}

const inSvg = (children: React.ReactNode): string =>
  renderToStaticMarkup(
    <svg>
      <title>t</title>
      {children}
    </svg>
  );

/** An item as the session leaves one it moved by a transform. */
function shifted(item: SceneItem): SceneItem {
  return {
    ...item,
    elements: [
      { type: 'g', transform: 'translate(7 9)', children: item.elements },
    ],
  };
}

describe('every filter reference resolves inside its own svg', () => {
  it('in the viewer', () => {
    const markup = renderToStaticMarkup(<SceneSvg scene={SCENE} />);
    const defined = resolved(markup, 4);
    // Two nodes share one filter; the frame, the small node and they
    // have three between them.
    expect(defined).toHaveLength(3);
    expect(markup).toMatch(
      /<desc>D<\/desc><defs><filter id="[^"]+" x="-0\.0625" y="-0\.125" width="1\.125" height="1\.25"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="var\(--drawsmith-shadow-high,#1915142e\)" color-interpolation-filters="sRGB"><\/feDropShadow><\/filter>/
    );
    expect(markup).toContain(
      'data-drawsmith-id="unmeasured" data-drawsmith-shadow="low"><path'
    );
    expect(markup).toContain('data-drawsmith-id="plain"><path');
  });

  it('in the viewer, with items swapped for others', () => {
    const swaps = new Map<SceneItem, SceneItem>();
    const swap = (item: SceneItem): SceneItem => {
      let out = swaps.get(item);
      if (!out) {
        out =
          item.id === 'a'
            ? // A swap may change the record itself.
              { ...item, shadow: { ...HIGH, room: [1, 1] } }
            : item.id === 'b'
              ? stripItem(item, 'shape')
              : item.id === 'c'
                ? stripItem(item, 'nothing')
                : item;
        swaps.set(item, out);
      }
      return out;
    };
    const markup = renderToStaticMarkup(<SceneSvg scene={SCENE} swap={swap} />);
    const defined = resolved(markup, 3);
    expect(defined.some(id => /-shadow-high-7-7-/.test(id))).toBe(true);
    // An outline that shows nothing casts nothing.
    expect(markup).toMatch(
      /data-drawsmith-id="c"><path[^>]*fill="transparent"/
    );
    // Without its words the node's filter has at least the room it had.
    expect(
      stripItem(SCENE.items[2] as SceneItem, 'shape').shadow?.room
    ).toEqual([-3, -2]);
  });

  it('in the canvas, small scene, with items the session shifted', () => {
    const moved: Scene = {
      ...SCENE,
      items: SCENE.items.map(i => (i.part === 'node' ? shifted(i) : i)),
    };
    const markup = inSvg(
      <SceneItems scene={moved} group={MarkedGroup} withLinks={false} />
    );
    resolved(markup, 4);
    expect(markup).toContain('<g transform="translate(7 9)">');
  });

  it('in the canvas, large scene, still, moved, swapped and culled', () => {
    const still = inSvg(<CanvasItems scene={SCENE} shift={() => undefined} />);
    expect(resolved(still, 4)).toHaveLength(3);
    const moved = inSvg(
      <CanvasItems
        scene={{
          ...SCENE,
          items: SCENE.items.map(i => (i.part === 'node' ? shifted(i) : i)),
        }}
        shift={item =>
          item.part === 'node'
            ? {
                base: SCENE.items.find(b => b.id === item.id) as SceneItem,
                x: 7,
                y: 9,
              }
            : undefined
        }
      />
    );
    resolved(moved, 4);
    expect(moved).toMatch(
      /data-drawsmith-id="a" data-drawsmith-shadow="low" filter="url\(#[^)]+\)" transform="translate\(7 9\)"/
    );
    const swapped = inSvg(
      <CanvasItems
        scene={SCENE}
        shift={() => undefined}
        swap={item =>
          item.id === 'a'
            ? { ...item, shadow: { ...HIGH, room: [2, 2] } }
            : item
        }
      />
    );
    expect(resolved(swapped, 4).some(id => /-shadow-high-8-8-/.test(id))).toBe(
      true
    );
    // Only what is in sight is drawn, and only its filters are written.
    const culled = inSvg(
      <CanvasItems
        scene={SCENE}
        shift={() => undefined}
        only={new Set(['c'])}
      />
    );
    expect(resolved(culled, 1)).toHaveLength(1);
  });

  it('in each of two drawings on one page, with ids of their own', () => {
    const markup = renderToStaticMarkup(
      <div>
        <SceneSvg scene={SCENE} />
        <SceneSvg scene={SCENE} />
        <svg>
          <title>t</title>
          <SceneItems scene={SCENE} idPrefix='given: one' />
        </svg>
      </div>
    );
    const all = svgs(markup);
    expect(all).toHaveLength(3);
    const ids = all.flatMap(s => s.defined);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of all)
      for (const id of s.used) expect(s.defined).toContain(id);
    expect(all[2]?.defined.every(id => id.startsWith('givenone-shadow-'))).toBe(
      true
    );
  });

  it('nowhere when no item has a shadow', () => {
    const plain: Scene = {
      ...SCENE,
      items: [node('plain', null), node('unmeasured', NO_ROOM)],
    };
    for (const markup of [
      renderToStaticMarkup(<SceneSvg scene={plain} />),
      inSvg(<CanvasItems scene={plain} shift={() => undefined} />),
    ]) {
      expect(markup).not.toContain('<defs');
      expect(markup).not.toContain('filter');
    }
  });
});

describe('an item a view draws with fewer elements', () => {
  const words: SceneItem = {
    kind: 'node',
    id: 'w',
    part: 'node',
    shadow: { ...LOW, room: [2, 1] },
    elements: [
      {
        type: 'text',
        x: 0,
        y: 10,
        fill: '#000',
        fontSize: 15,
        textAnchor: 'middle',
        text: 'Words',
      },
    ],
  };
  const below: SceneItem = {
    kind: 'node',
    id: 'i',
    part: 'node',
    // Built from a glyph 24 tall with its label under it, 50 in all.
    shadow: { ...HIGH, room: [1, 0] },
    elements: [
      { type: 'path', d: 'M0 0H24V24H0Z', fill: '#000', stroke: 'none' },
      {
        type: 'text',
        x: 12,
        y: 50,
        fill: '#000',
        fontSize: 12,
        textAnchor: 'middle',
        text: 'Label',
      },
    ],
  };

  it('loses its shadow when nothing is left to cast one', () => {
    for (const under of ['shape', 'nothing'] as const) {
      const left = stripItem(words, under);
      expect(left.elements).toEqual([]);
      expect('shadow' in left).toBe(false);
    }
    const markup = renderToStaticMarkup(
      <SceneSvg
        scene={{ ...SCENE, items: [words] }}
        swap={item => stripItem(item, 'shape')}
      />
    );
    expect(markup).not.toContain('filter');
  });

  it('gets more room when what is left is smaller', () => {
    // 31.7 down needs two of the glyph's 24, where one of 50 did.
    expect(stripItem(below, 'shape').shadow?.room).toEqual([1, 1]);
    expect('shadow' in stripItem(below, 'nothing')).toBe(false);
  });
});

describe('a shadow from far away', () => {
  it("is switched off by the view's stylesheet from the first level", () => {
    expect(FAR_STYLE).toContain(
      '.drawsmith-diagram[data-drawsmith-far] [data-drawsmith-shadow]{filter:none}'
    );
  });

  it('is not in the merged drawing, nor on an item drawn alone in it', () => {
    const builder = createFarBuilder();
    const first = renderToStaticMarkup(
      <svg>
        <title>t</title>
        <FarItems drawing={builder.build(SCENE)} />
      </svg>
    );
    const moved = renderToStaticMarkup(
      <svg>
        <title>t</title>
        <FarItems
          drawing={builder.build({
            ...SCENE,
            items: SCENE.items.map(i => (i.id === 'a' ? shifted(i) : i)),
          })}
        />
      </svg>
    );
    for (const markup of [first, moved]) {
      expect(markup).toContain('drawsmith-frame');
      expect(markup).not.toContain('filter');
      expect(markup).not.toContain('<defs');
      expect(markup).not.toContain('data-drawsmith-shadow');
    }
  });
});

describe('the same scene as a string', () => {
  it('names the filters the React writers do, under its own id', () => {
    const svg = renderSvg(SCENE, { idPrefix: 'p' });
    const names = (ids: string[]): string[] =>
      ids.map(id => id.replace(/^.*?-shadow-/, '')).sort();
    const viewer = svgs(renderToStaticMarkup(<SceneSvg scene={SCENE} />))[0];
    const string = svgs(svg)[0];
    expect(names(string?.defined ?? [])).toEqual(names(viewer?.defined ?? []));
    expect(names(string?.used ?? [])).toEqual(names(viewer?.used ?? []));
  });
});
