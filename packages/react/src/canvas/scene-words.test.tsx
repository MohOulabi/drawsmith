import { coerceDoc } from '@drawsmith/core';
import { renderSvg, type Scene, type SceneItem } from '@drawsmith/core/svg';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  HOST_SHAPE_WORDS,
  SCENE_WORD_LOSSES,
} from '../../../core/src/svg/scene-words.losses';
import { hostShapes, sceneWords } from '../../../core/src/svg/test-docs';
import { TEST_SHAPE_SETS } from '../../../core/src/svg/test-shapes';
import { drawDiagram } from '../diagram/draw';
import { createFarBuilder } from '../diagram/far';
import { FarItems } from '../diagram/far-layer';
import { MarkedGroup } from '../diagram/marks-view';
import { SceneItems, SceneSvg } from '../diagram/scene';
import { CanvasItems } from './items';

/* Every writer of items is held here to the SVG string's, on the one
   document that uses each word a scene item carries. The markup of each is
   read into the same small tree and its item groups are compared with
   `renderSvg`'s, attribute for attribute, less what `scene-words.losses.ts`
   says that writer does not keep. */

/** One element of markup: its tag, attributes by name, and what it holds. */
interface El {
  tag: string;
  attrs: Record<string, string>;
  children: (El | string)[];
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
};

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#x27);/g, m => ENTITIES[m] ?? m);
}

/** Reads markup made of elements, double-quoted attributes and text: what
 *  `renderSvg` and React's static markup both write. */
function read(markup: string): El {
  const root: El = { tag: '', attrs: {}, children: [] };
  const open: El[] = [root];
  const token =
    /<\/([\w-]+)>|<([\w-]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  for (const m of markup.matchAll(token)) {
    const top = open[open.length - 1] as El;
    if (m[1] !== undefined) open.pop();
    else if (m[2] !== undefined) {
      const el: El = { tag: m[2], attrs: {}, children: [] };
      for (const a of (m[3] ?? '').matchAll(/([\w:-]+)="([^"]*)"/g))
        el.attrs[a[1] as string] = decode(a[2] as string);
      top.children.push(el);
      if (m[4] !== '/') open.push(el);
    } else if (m[5] !== undefined) top.children.push(decode(m[5]));
  }
  if (open.length !== 1) throw new Error('markup does not close');
  return root;
}

function walk(el: El, visit: (el: El) => void): void {
  visit(el);
  for (const c of el.children) if (typeof c !== 'string') walk(c, visit);
}

/** A filter reference without what its writer puts in front of the
 *  filter's name, which is each drawing's own. */
function bare(filter: string | undefined): string {
  return (filter ?? '').replace(/#.*?-?shadow-/, '#shadow-');
}

/** The item groups of some markup, in the order written. */
function itemGroups(markup: string, tagged = true): El[] {
  const out: El[] = [];
  walk(read(markup), el => {
    const part = /^drawsmith-(?!shape$|icon$|far$)/.test(el.attrs.class ?? '');
    if (
      el.tag === 'g' &&
      part &&
      (!tagged || 'data-drawsmith-kind' in el.attrs)
    )
      out.push(
        'filter' in el.attrs
          ? { ...el, attrs: { ...el.attrs, filter: bare(el.attrs.filter) } }
          : el
      );
  });
  return out;
}

/** `el` without the attributes named, without the elements of the tags
 *  and classes named, and with a link taken out from round what it holds when
 *  `unlink`. */
function less(
  el: El,
  drop: {
    attrs?: readonly string[];
    tags?: readonly string[];
    classes?: readonly string[];
    unlink?: boolean;
  }
): El {
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(el.attrs))
    if (!drop.attrs?.includes(k)) attrs[k] = v;
  const children: (El | string)[] = [];
  for (const c of el.children) {
    if (typeof c === 'string') children.push(c);
    else if (drop.tags?.includes(c.tag)) continue;
    else if (drop.classes?.includes(c.attrs.class ?? '')) continue;
    else if (drop.unlink && c.tag === 'a')
      children.push(...less(c, drop).children);
    else children.push(less(c, drop));
  }
  return { tag: el.tag, attrs, children };
}

/* What a live view writes that the string does not, by design: the piece
   a mark styles, the pointer over a link, and a mark's own attribute. */
const LIVE_ONLY = ['data-drawsmith-piece', 'style', 'data-drawsmith-mark'];

let scene: Scene;
let fromString: El[];

beforeAll(async () => {
  const doc = coerceDoc(sceneWords().doc).doc;
  const drawn = await drawDiagram({ doc }, { worker: false });
  if (drawn?.status !== 'ok') throw new Error('not drawn');
  scene = drawn.scene;
  fromString = itemGroups(renderSvg(scene, { colors: 'page' }));
});

function unlinked(output: keyof typeof SCENE_WORD_LOSSES): boolean {
  return SCENE_WORD_LOSSES[output].loses.includes('href');
}

function groupsOf(element: ReactElement, tagged = true): El[] {
  return itemGroups(renderToStaticMarkup(element), tagged);
}

describe('the scene words document, in every writer of items', () => {
  it('uses each word, so the comparison holds something', () => {
    const svg = renderSvg(scene, { colors: 'page' });
    expect(svg).toContain(
      '<a href="https://example.com/docs?page=1&amp;tab=2">'
    );
    // On a node, on an edge and on a frame, and on the words of two labels.
    expect(
      svg.match(/<g class="drawsmith-[a-z]+" [^>]*opacity="0\.[45]">/g)
    ).toHaveLength(3);
    expect(svg.match(/<text [^>]*opacity="0\.5">/g)).toHaveLength(2);
    // A shadow on a frame and on three nodes, one of them faded.
    expect(
      fromString.flatMap(g =>
        'filter' in g.attrs
          ? [[g.attrs['data-drawsmith-id'], g.attrs['data-drawsmith-shadow']]]
          : []
      )
    ).toEqual([
      ['cast', 'high'],
      ['low-faded', 'low'],
      ['small', 'high'],
      ['glyph', 'low'],
    ]);
    expect(fromString).toHaveLength(scene.items.length);
  });

  it('every writer writes the filter each shadowed item names, in its own svg', () => {
    const shifted = (item: SceneItem): SceneItem => ({
      ...item,
      elements: [
        { type: 'g', transform: 'translate(3 4)', children: item.elements },
      ],
    });
    const moved: Scene = {
      ...scene,
      items: scene.items.map(i => (i.part === 'node' ? shifted(i) : i)),
    };
    const writers: [string, ReactElement][] = [
      ['the viewer', <SceneSvg key='v' scene={scene} />],
      [
        'the canvas, small',
        <svg key='s'>
          <title>t</title>
          <SceneItems scene={scene} group={MarkedGroup} withLinks={false} />
        </svg>,
      ],
      [
        'the canvas, small, with items shifted',
        <svg key='ss'>
          <title>t</title>
          <SceneItems scene={moved} group={MarkedGroup} withLinks={false} />
        </svg>,
      ],
      [
        'the canvas, large',
        <svg key='l'>
          <title>t</title>
          <CanvasItems scene={scene} shift={() => undefined} />
        </svg>,
      ],
      [
        'the canvas, large, with items moved',
        <svg key='lm'>
          <title>t</title>
          <CanvasItems
            scene={moved}
            shift={item =>
              item.part === 'node'
                ? {
                    base: scene.items.find(
                      b => b.id === item.id && b.part === 'node'
                    ) as SceneItem,
                    x: 3,
                    y: 4,
                  }
                : undefined
            }
          />
        </svg>,
      ],
    ];
    for (const [name, element] of writers) {
      const seen = new Set<string>();
      // Two drawings on one page: each resolves inside itself.
      const markup = renderToStaticMarkup(
        <div>
          {element}
          {element}
        </div>
      );
      const svgs = [...markup.matchAll(/<svg[\s\S]*?<\/svg>/g)].map(m => m[0]);
      expect(svgs, name).toHaveLength(2);
      for (const one of svgs) {
        const defined = [...one.matchAll(/<filter id="([^"]+)"/g)].map(
          m => m[1] as string
        );
        const used = [...one.matchAll(/ filter="url\(#([^)"]+)\)"/g)].map(
          m => m[1] as string
        );
        expect(used, name).toHaveLength(4);
        for (const id of used) expect(defined, name).toContain(id);
        for (const id of defined) {
          expect(seen.has(id), `${name}: ${id} is on the page twice`).toBe(
            false
          );
          seen.add(id);
        }
      }
    }
  });

  it("SceneSvg writes the string's item groups", () => {
    expect(SCENE_WORD_LOSSES.viewer.loses).toEqual([]);
    const groups = groupsOf(<SceneSvg scene={scene} />);
    expect(groups.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(fromString);
    // The pointer over the linked node is all the viewer adds.
    expect(groups.filter(g => 'style' in g.attrs).map(g => g.attrs)).toEqual([
      expect.objectContaining({
        'data-drawsmith-id': 'linked',
        style: 'cursor:pointer',
      }),
    ]);
  });

  it('the canvas writes them less the link, for a small scene and a large one', () => {
    expect(SCENE_WORD_LOSSES.canvas.loses).toEqual(['href']);
    const want = fromString.map(g => less(g, { unlink: unlinked('canvas') }));
    const small = groupsOf(
      <SceneItems scene={scene} group={MarkedGroup} withLinks={false} />
    );
    expect(small.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(want);
    expect(small.some(g => 'style' in g.attrs)).toBe(false);
    const large = groupsOf(
      <CanvasItems scene={scene} shift={() => undefined} />
    );
    expect(large.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(want);
  });

  it('the large canvas writes a moved item the same, with its move', () => {
    const moved = groupsOf(
      <CanvasItems scene={scene} shift={item => ({ base: item, x: 3, y: 4 })} />
    );
    const want = fromString.map(g => {
      const el = less(g, { unlink: true });
      return { ...el, attrs: { ...el.attrs, transform: 'translate(3 4)' } };
    });
    expect(moved.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(want);
  });

  /* From far away an item drawn alone has no text, no icon and no tags,
     and an edge only its line; what is merged is in paths by look. */
  const FAR = {
    attrs: [
      ...LIVE_ONLY,
      'data-drawsmith-kind',
      'data-drawsmith-id',
      // From far away a shadow is switched off, and the merged drawing
      // has none.
      'data-drawsmith-shadow',
      'filter',
    ],
    tags: ['text'],
    classes: ['drawsmith-icon'],
    unlink: true,
  };

  it('the far drawing writes items drawn alone less their tags, text and link', () => {
    expect(SCENE_WORD_LOSSES.far.loses).toEqual(['href', 'shadow']);
    const alone = groupsOf(
      <FarItems drawing={createFarBuilder().build(scene)} />,
      false
    );
    const single = (part: string): El[] =>
      fromString
        .filter(g => g.attrs.class === `drawsmith-${part}`)
        .map(g => less(g, FAR));
    expect(alone.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual([
      ...single('background'),
      ...single('frame'),
      ...single('frame-title'),
    ]);
    expect(alone[1]?.attrs).toEqual({
      class: 'drawsmith-frame',
      opacity: '0.5',
    });
    // The frame that casts a shadow is drawn alone without it.
    expect(alone[2]?.attrs).toEqual({ class: 'drawsmith-frame' });
  });

  it('the far drawing writes an item an editor moves the same way', () => {
    const builder = createFarBuilder();
    builder.build(scene);
    const shifted: Scene = {
      ...scene,
      items: scene.items.map(
        (item): SceneItem =>
          item.part === 'node'
            ? {
                ...item,
                elements: [
                  {
                    type: 'g',
                    transform: 'translate(3 4)',
                    children: item.elements,
                  },
                ],
              }
            : item
      ),
    };
    const moved = groupsOf(
      <FarItems drawing={builder.build(shifted)} />,
      false
    ).filter(g => g.attrs.class === 'drawsmith-node');
    const want = fromString
      .filter(g => g.attrs.class === 'drawsmith-node')
      .map(g => less(g, FAR));
    expect(moved.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(want);
    expect(moved.map(g => g.attrs.opacity)).toEqual([
      undefined,
      undefined,
      '0.4',
      undefined,
      undefined,
      undefined,
      '0.5',
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    // Shadowed or not, none is drawn with a filter from this far.
    expect(moved.some(g => 'filter' in g.attrs)).toBe(false);
  });

  it("the far drawing keeps a faded item's pieces at its opacity when merged", () => {
    const markup = renderToStaticMarkup(
      <FarItems drawing={createFarBuilder().build(scene)} />
    );
    const paths: El[] = [];
    walk(read(markup), el => {
      if (el.tag === 'path' && 'opacity' in el.attrs) paths.push(el);
    });
    expect(
      paths.map(p => [p.attrs.fill, p.attrs.stroke, p.attrs.opacity])
    ).toEqual([
      ['none', 'var(--drawsmith-edge)', '0.5'],
      ['var(--drawsmith-slate-soft)', 'var(--drawsmith-slate)', '0.5'],
      ['var(--drawsmith-teal-soft)', 'var(--drawsmith-teal)', '0.4'],
    ]);
    expect(markup).not.toContain('filter');
  });
});

/* A host's shape, with parts at an opacity of their own, and a shape
   with no definition: the same comparison on the document that
   holds both. */
describe('the host shapes document, in every writer of items', () => {
  let hosted: Scene;
  let hostedString: El[];
  let said: string[];

  beforeAll(async () => {
    const doc = coerceDoc(hostShapes().doc).doc;
    const drawn = await drawDiagram(
      { doc },
      { worker: false, shapes: TEST_SHAPE_SETS.card }
    );
    if (drawn?.status !== 'ok') throw new Error('not drawn');
    hosted = drawn.scene;
    said = drawn.warnings.map(w => `${w.code} ${w.message}`);
    hostedString = itemGroups(renderSvg(hosted, { colors: 'page' }));
  });

  const opacities = (groups: El[]): (string | undefined)[] => {
    const out: (string | undefined)[] = [];
    for (const g of groups)
      walk(g, el => {
        if ('opacity' in el.attrs) out.push(el.attrs.opacity);
      });
    return out;
  };

  it('draws the shape given and says which was not', () => {
    const svg = renderSvg(hosted, { colors: 'page' });
    expect(
      svg.match(/data-drawsmith-shape="[^"]+"/g)?.map(m => m.slice(22, -1))
    ).toEqual(['custom:fixture-card', 'custom:fixture-card', 'rect']);
    expect(opacities(hostedString)).toEqual(HOST_SHAPE_WORDS.opacities);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('shape-not-drawn');
    expect(said[0]).toContain(HOST_SHAPE_WORDS.notDrawn.given[0]);
  });

  it("SceneSvg and the canvas write the string's item groups", () => {
    const viewer = groupsOf(<SceneSvg scene={hosted} />);
    expect(viewer.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(
      hostedString
    );
    const small = groupsOf(
      <SceneItems scene={hosted} group={MarkedGroup} withLinks={false} />
    );
    expect(small.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(hostedString);
    const large = groupsOf(
      <CanvasItems scene={hosted} shift={() => undefined} />
    );
    expect(large.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(hostedString);
  });

  it("the far drawing keeps each part's opacity, times its node's", () => {
    const markup = renderToStaticMarkup(
      <FarItems drawing={createFarBuilder().build(hosted)} />
    );
    const faded: El[] = [];
    walk(read(markup), el => {
      if ('opacity' in el.attrs) faded.push(el);
    });
    expect(
      faded.map(p => [p.tag, p.attrs.fill, p.attrs.stroke, p.attrs.opacity])
    ).toEqual([
      // The first card's band and rule.
      ['path', 'var(--drawsmith-slate)', 'none', '0.25'],
      ['path', 'none', 'var(--drawsmith-slate)', '0.5'],
      // The faded card's body, then its band and rule at their own
      // opacity times the card's.
      ['path', 'var(--drawsmith-teal-soft)', 'var(--drawsmith-teal)', '0.5'],
      ['path', 'var(--drawsmith-teal)', 'none', '0.125'],
      ['path', 'none', 'var(--drawsmith-teal)', '0.25'],
    ]);
  });
});
