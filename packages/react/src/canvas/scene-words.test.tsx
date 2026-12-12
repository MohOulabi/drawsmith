import { coerceDoc } from '@drawsmith/core';
import { renderSvg, type Scene, type SceneItem } from '@drawsmith/core/svg';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  GRADIENT_LOSSES,
  HOST_SHAPE_WORDS,
  LABEL_FILL_GROUNDS,
  LINE_JUMP_PATHS,
  RICH_TEXT_LOSSES,
  ROTATED_WORDS,
  SCENE_WORD_LOSSES,
} from '../../../core/src/svg/scene-words.losses';
import {
  gradients,
  hostShapes,
  labelFills,
  lineJumps,
  richText,
  rotated,
  sceneWords,
} from '../../../core/src/svg/test-docs';
import { TEST_SHAPE_SETS } from '../../../core/src/svg/test-shapes';
import { drawDiagram } from '../diagram/draw';
import { createFarBuilder, type FarDrawing } from '../diagram/far';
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

/** The item groups of some markup, in the order written. */
function itemGroups(markup: string, tagged = true): El[] {
  const out: El[] = [];
  walk(read(markup), el => {
    const part = 'data-drawsmith-part' in el.attrs;
    if (
      el.tag === 'g' &&
      part &&
      (!tagged || 'data-drawsmith-kind' in el.attrs)
    )
      out.push(el);
  });
  return out;
}

/** `el` without the attributes named, without the elements of the tags
 *  and classes named, with a link taken out from round what it holds when
 *  `unlink`, and the group that turns an item taken out from round what it
 *  holds when `unturn`. */
function less(
  el: El,
  drop: {
    attrs?: readonly string[];
    tags?: readonly string[];
    classes?: readonly string[];
    unlink?: boolean;
    unturn?: boolean;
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
    else if (drop.unturn && c.tag === 'g' && turns(c))
      children.push(...less(c, drop).children);
    else children.push(less(c, drop));
  }
  return { tag: el.tag, attrs, children };
}

/** Whether `el` is the group that turns an item's elements. */
function turns(el: El): boolean {
  return (
    Object.keys(el.attrs).length === 1 &&
    /^rotate\(/.test(el.attrs.transform ?? '')
  );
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

function unturned(output: keyof typeof SCENE_WORD_LOSSES): boolean {
  return SCENE_WORD_LOSSES[output].loses.includes('rotation');
}

/** A far drawing with its merged chunks left out, so only its items drawn
 *  alone are read: both say their part. */
function itemsAlone(drawing: FarDrawing): FarDrawing {
  return {
    ...drawing,
    entries: drawing.entries.filter(e => e.type !== 'chunk'),
  };
}

function groupsOf(element: ReactElement, tagged = true): El[] {
  return itemGroups(renderToStaticMarkup(element), tagged);
}

describe('the scene words document, in every writer of items', () => {
  it('uses each word, so the comparison holds something', () => {
    const svg = renderSvg(scene, { colors: 'page' });
    // The linked node is turned, inside its link.
    expect(svg).toContain(
      '<a href="https://example.com/docs?page=1&amp;tab=2"><g transform="rotate(30 115 68)">'
    );
    expect(svg).toContain(
      '<a href="https://example.com/docs?page=1&amp;tab=2">'
    );
    // On a node, on an edge and on a frame, and on the words of two labels.
    expect(
      svg.match(/<g data-drawsmith-part="[a-z-]+" [^>]*opacity="0\.[45]">/g)
    ).toHaveLength(3);
    expect(svg.match(/<text [^>]*opacity="0\.5">/g)).toHaveLength(2);
    // A shadow on a frame and on two nodes, one of them faded, each drawn
    // by copies of its outline first in its group; the icon that names
    // one has no outline and casts none.
    expect(
      fromString.flatMap(g =>
        'data-drawsmith-shadow' in g.attrs
          ? [
              [
                g.attrs['data-drawsmith-id'],
                g.attrs['data-drawsmith-shadow'],
                (g.children[0] as El | undefined)?.attrs[
                  'data-drawsmith-shadow-copies'
                ],
              ],
            ]
          : []
      )
    ).toEqual([
      ['cast', 'high', 'high'],
      ['low-faded', 'low', 'low'],
      ['small', 'high', 'high'],
    ]);
    expect(svg).not.toContain('filter');
    expect(fromString).toHaveLength(scene.items.length);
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
    // A small scene is written by the viewer's items, which turn it.
    const turned = fromString.map(g => less(g, { unlink: unlinked('canvas') }));
    const small = groupsOf(
      <SceneItems scene={scene} group={MarkedGroup} withLinks={false} />
    );
    expect(small.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(turned);
    const want = fromString.map(g =>
      less(g, { unlink: unlinked('canvas'), unturn: unturned('canvas') })
    );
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
      const el = less(g, { unlink: true, unturn: unturned('canvas') });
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
    ],
    tags: ['text'],
    classes: ['drawsmith-icon', 'drawsmith-shadow-copies'],
    unlink: true,
    unturn: unturned('far'),
  };

  it('the far drawing writes items drawn alone less their tags, text and link', () => {
    expect(SCENE_WORD_LOSSES.far.loses).toEqual(['href', 'shadow']);
    const alone = groupsOf(
      <FarItems drawing={itemsAlone(createFarBuilder().build(scene))} />,
      false
    );
    const single = (part: string): El[] =>
      fromString
        .filter(g => g.attrs['data-drawsmith-part'] === part)
        .map(g => less(g, FAR));
    expect(alone.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual([
      ...single('background'),
      ...single('frame'),
      ...single('frame-title'),
    ]);
    expect(alone[1]?.attrs).toEqual({
      'data-drawsmith-part': 'frame',
      opacity: '0.5',
    });
    // The frame that casts a shadow is drawn alone without it.
    expect(alone[2]?.attrs).toEqual({ 'data-drawsmith-part': 'frame' });
  });

  it('the far drawing writes an item an editor moves the same way', () => {
    const builder = createFarBuilder();
    builder.build(scene);
    const shifted: Scene = {
      ...scene,
      // Moved as the editing session moves an item: its elements inside
      // the move, and the point it turns about moved with them.
      items: scene.items.map(
        (item): SceneItem =>
          item.part === 'node'
            ? {
                ...item,
                ...(item.rotation
                  ? {
                      rotation: {
                        ...item.rotation,
                        x: item.rotation.x + 3,
                        y: item.rotation.y + 4,
                      },
                    }
                  : {}),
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
      <FarItems drawing={itemsAlone(builder.build(shifted))} />,
      false
    ).filter(g => g.attrs['data-drawsmith-part'] === 'node');
    const want = fromString
      .filter(g => g.attrs['data-drawsmith-part'] === 'node')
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
    // Shadowed or not, none is drawn with its copies from this far.
    expect(
      moved.some(g =>
        JSON.stringify(g).includes('data-drawsmith-shadow-copies')
      )
    ).toBe(false);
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

/* Turned nodes, a shadow under each of the first row: every writer turns
   the same items by the same angles, and moves the copies of each shadow
   by the same offset, turned back so that the shadow falls down the
   page. */
describe('the turned nodes document, in every writer of items', () => {
  let turnedScene: Scene;
  let turnedString: El[];

  beforeAll(async () => {
    const sample = rotated();
    const doc = coerceDoc(sample.doc).doc;
    const drawn = await drawDiagram(
      { doc },
      { worker: false, shapes: TEST_SHAPE_SETS[sample.shapes as string] }
    );
    if (drawn?.status !== 'ok') throw new Error('not drawn');
    turnedScene = drawn.scene;
    turnedString = itemGroups(renderSvg(turnedScene, { colors: 'page' }));
  });

  /** The angle of each turn and the offset of each shadow's copies, in
   *  the order written. */
  function words(groups: El[]): { turns: string[]; offsets: string[] } {
    const turnsOf: string[] = [];
    const offsets: string[] = [];
    for (const g of groups)
      walk(g, el => {
        const t = el.attrs.transform ?? '';
        if (turns(el)) turnsOf.push(t.slice(7).split(' ')[0] as string);
        else if ('data-drawsmith-shadow-copies' in el.attrs)
          offsets.push(t.replace(/^translate\((.*)\)$/, '$1'));
      });
    return { turns: turnsOf, offsets };
  }

  it('turns each node that turns, and moves its shadow down the page', () => {
    expect(SCENE_WORD_LOSSES.svg.loses).toEqual([]);
    expect(words(turnedString)).toEqual({
      turns: ROTATED_WORDS.turns,
      offsets: ROTATED_WORDS.offsets,
    });
  });

  it("SceneSvg and the canvas write the string's item groups", () => {
    expect(SCENE_WORD_LOSSES.viewer.loses).toEqual([]);
    expect(SCENE_WORD_LOSSES.canvas.loses).not.toContain('rotation');
    const viewer = groupsOf(<SceneSvg scene={turnedScene} />);
    expect(viewer.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(
      turnedString
    );
    const small = groupsOf(
      <SceneItems scene={turnedScene} group={MarkedGroup} withLinks={false} />
    );
    expect(small.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(turnedString);
    const large = groupsOf(
      <CanvasItems scene={turnedScene} shift={() => undefined} />
    );
    expect(large.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(turnedString);
    expect(words(large)).toEqual({
      turns: ROTATED_WORDS.turns,
      offsets: ROTATED_WORDS.offsets,
    });
  });

  it('the far drawing merges each turned outline turned', () => {
    expect(SCENE_WORD_LOSSES.far.loses).not.toContain('rotation');
    const markup = renderToStaticMarkup(
      <FarItems drawing={createFarBuilder().build(turnedScene)} />
    );
    // The box round each subpath of the merged node paths.
    const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
    walk(read(markup), el => {
      if (el.tag !== 'path' || !el.attrs.d) return;
      for (const sub of el.attrs.d.split(/(?=M)/)) {
        const n = (sub.match(/-?[\d.]+/g) ?? []).map(Number);
        if (n.length < 4) continue;
        const xs = n.filter((_, i) => i % 2 === 0);
        const ys = n.filter((_, i) => i % 2 === 1);
        boxes.push({
          x0: Math.min(...xs),
          y0: Math.min(...ys),
          x1: Math.max(...xs),
          y1: Math.max(...ys),
        });
      }
    });
    const near = (
      b: (typeof boxes)[number],
      x0: number,
      y0: number,
      x1: number,
      y1: number
    ): boolean =>
      Math.max(
        Math.abs(b.x0 - x0),
        Math.abs(b.y0 - y0),
        Math.abs(b.x1 - x1),
        Math.abs(b.y1 - y1)
      ) <= 1;
    // The node 140 by 56 at (440, 40), turned a quarter about (510, 68):
    // standing upright, and never lying as it would unturned.
    expect(boxes.some(b => near(b, 482, -2, 538, 138))).toBe(true);
    expect(boxes.some(b => near(b, 440, 40, 580, 96))).toBe(false);
    // The member of the stack that says 40 degrees lies as it is.
    const first = turnedScene.items.find(
      i => i.part === 'node' && i.id === 'first'
    );
    expect(first?.rotation).toBeUndefined();
  });

  it('the far drawing writes a turned item drawn alone, and one an editor moves, turned', () => {
    const builder = createFarBuilder();
    builder.build(turnedScene);
    const quarter = turnedScene.items.find(
      i => i.part === 'node' && i.id === 'quarter'
    ) as SceneItem;
    const turn = quarter.rotation as NonNullable<SceneItem['rotation']>;
    // Changed since it was merged, so drawn alone: once in place, once
    // moved by the editor as the session moves it.
    const alone = { ...quarter, elements: [...quarter.elements] };
    const moved: SceneItem = {
      ...quarter,
      rotation: { ...turn, x: turn.x + 3, y: turn.y + 4 },
      elements: [
        { type: 'g', transform: 'translate(3 4)', children: quarter.elements },
      ],
    };
    for (const [item, want] of [
      [alone, 'rotate(90 510 68)'],
      [moved, 'rotate(90 510 68)'],
    ] as const) {
      const drawing = builder.build({
        ...turnedScene,
        items: turnedScene.items.map(i => (i === quarter ? item : i)),
      });
      const markup = renderToStaticMarkup(<FarItems drawing={drawing} />);
      const turnsIn: string[] = [];
      walk(read(markup), el => {
        if (turns(el)) turnsIn.push(el.attrs.transform as string);
      });
      expect(turnsIn).toEqual([want]);
    }
  });
});

describe('labels in several looks, in every writer of items', () => {
  let rich: Scene;
  let richString: El[];
  /** The string's groups for the scene with no item carrying a link: what
   *  a writer that draws no links writes, its words in the order drawn. */
  let richUnlinked: El[];

  beforeAll(async () => {
    const doc = coerceDoc(richText().doc).doc;
    const drawn = await drawDiagram({ doc }, { worker: false });
    if (drawn?.status !== 'ok') throw new Error('not drawn');
    rich = drawn.scene;
    const plain = (g: El) => less(g, { attrs: LIVE_ONLY });
    richString = itemGroups(renderSvg(rich, { colors: 'page' })).map(plain);
    const bare: Scene = {
      ...rich,
      items: rich.items.map(({ href: _, ...item }) => item),
    };
    richUnlinked = itemGroups(renderSvg(bare, { colors: 'page' })).map(g =>
      less(g, { attrs: LIVE_ONLY, unlink: true })
    );
  });

  it('SceneSvg writes the runs as the string does', () => {
    expect(RICH_TEXT_LOSSES.viewer.loses).toEqual([]);
    const groups = groupsOf(<SceneSvg scene={rich} />);
    expect(groups.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(richString);
    expect(renderToStaticMarkup(<SceneSvg scene={rich} />)).toContain(
      'text-decoration-skip-ink:none'
    );
  });

  it('the canvas writes them less every link', () => {
    expect(RICH_TEXT_LOSSES.canvas.loses).toEqual(['link']);
    const small = groupsOf(
      <SceneItems scene={rich} group={MarkedGroup} withLinks={false} />
    );
    expect(small.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(richUnlinked);
    const large = groupsOf(
      <CanvasItems scene={rich} shift={() => undefined} />
    );
    expect(large.map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(richUnlinked);
  });
});

describe("lines' own label grounds, in every writer of items", () => {
  let grounds: Scene;
  let groundString: El[];
  beforeAll(async () => {
    const doc = coerceDoc(labelFills().doc).doc;
    const drawn = await drawDiagram({ doc }, { worker: false });
    if (drawn?.status !== 'ok') throw new Error('not drawn');
    grounds = drawn.scene;
    groundString = itemGroups(renderSvg(grounds, { colors: 'page' }));
  });

  it('SceneSvg and both canvases write the grounds as the string does', () => {
    const markup = renderToStaticMarkup(<SceneSvg scene={grounds} />);
    for (const ground of LABEL_FILL_GROUNDS)
      expect(markup).toContain(
        ground.startsWith('#')
          ? `fill="${ground}"`
          : `fill="var(--drawsmith-${ground})"`
      );
    const want = groundString.map(g => less(g, { attrs: LIVE_ONLY }));
    expect(
      groupsOf(<SceneSvg scene={grounds} />).map(g =>
        less(g, { attrs: LIVE_ONLY })
      )
    ).toEqual(want);
    expect(
      groupsOf(
        <SceneItems scene={grounds} group={MarkedGroup} withLinks={false} />
      ).map(g => less(g, { attrs: LIVE_ONLY }))
    ).toEqual(want);
    expect(
      groupsOf(<CanvasItems scene={grounds} shift={() => undefined} />).map(g =>
        less(g, { attrs: LIVE_ONLY })
      )
    ).toEqual(want);
  });
});

/* Fills that fade into a second colour: every writer of items writes the
   string's gradients, each drawing under ids of its own, and the far
   drawing paints a merged gradient as its first colour. */
describe('gradients, in every writer of items', () => {
  let faded: Scene;
  let fadedString: El[];
  const SCOPED = /^(url\(#)?[A-Za-z0-9_-]*?(gradient-[0-9a-f]+)/;
  /** The item groups with each drawing's prefix taken off its gradients'
   *  ids, so writers that scope them differently compare equal. */
  const unscoped = (groups: El[]): El[] =>
    groups.map(g => {
      const copy = structuredClone(g);
      walk(copy, el => {
        for (const key of ['id', 'fill'])
          if (el.attrs[key])
            el.attrs[key] = el.attrs[key].replace(SCOPED, '$1$2');
      });
      return copy;
    });
  const idsIn = (markup: string): string[] =>
    [...markup.matchAll(/<linearGradient id="([^"]+)"/g)].map(m => m[1] ?? '');

  beforeAll(async () => {
    const doc = coerceDoc(gradients().doc).doc;
    const drawn = await drawDiagram({ doc }, { worker: false });
    if (drawn?.status !== 'ok') throw new Error('not drawn');
    faded = drawn.scene;
    fadedString = unscoped(itemGroups(renderSvg(faded, { colors: 'page' })));
  });

  it("SceneSvg and both canvases write the string's gradients", () => {
    expect(GRADIENT_LOSSES.keeps).toEqual(
      expect.arrayContaining(['svg', 'viewer', 'canvas'])
    );
    const want = fadedString.map(g => less(g, { attrs: LIVE_ONLY }));
    expect(JSON.stringify(want)).toContain('"tag":"linearGradient"');
    for (const element of [
      <SceneSvg key='viewer' scene={faded} />,
      <SceneItems
        key='small'
        scene={faded}
        group={MarkedGroup}
        withLinks={false}
      />,
      <CanvasItems key='large' scene={faded} shift={() => undefined} />,
    ])
      expect(
        unscoped(groupsOf(element)).map(g => less(g, { attrs: LIVE_ONLY }))
      ).toEqual(want);
  });

  it('gives each drawing ids of its own that its paths name', () => {
    const markup = renderToStaticMarkup(
      <>
        <SceneSvg scene={faded} />
        <SceneSvg scene={faded} />
      </>
    );
    const ids = idsIn(markup);
    expect(ids).toHaveLength(2 * Object.keys(GRADIENT_LOSSES.stops).length);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^drawsmith-[A-Za-z0-9_-]+-gradient-[0-9a-f]+$/);
      expect(markup).toContain(`fill="url(#${id}) `);
    }
  });

  it('the far drawing paints a merged gradient as its first colour', () => {
    expect(GRADIENT_LOSSES.far).toBe('first-stop');
    const markup = renderToStaticMarkup(
      <FarItems drawing={createFarBuilder().build(faded)} />
    );
    // A frame drawn alone keeps its gradient, defined beside it under an
    // id of the far layer's own, never one the items beside it use.
    expect(idsIn(markup).length).toBeGreaterThan(0);
    for (const id of idsIn(markup)) expect(id).toMatch(/^far-gradient-/);
    for (const m of markup.matchAll(/fill="url\(#([^)]+)\)/g))
      expect(idsIn(markup)).toContain(m[1]);
    const fills = new Set<string>();
    walk(read(markup), el => {
      if (el.tag === 'path' && el.attrs.fill) fills.add(el.attrs.fill);
    });
    for (const [id, [first]] of Object.entries(GRADIENT_LOSSES.stops))
      if (id !== 'zone') expect(fills).toContain(first);
  });
});

describe('line jumps, in every writer of items', () => {
  let jumps: Scene;
  beforeAll(async () => {
    const doc = coerceDoc(lineJumps().doc).doc;
    const drawn = await drawDiagram({ doc }, { worker: false });
    if (drawn?.status !== 'ok') throw new Error('not drawn');
    jumps = drawn.scene;
  });

  it('SceneSvg, both canvases and the far drawing write them as the string does', () => {
    const want = itemGroups(renderSvg(jumps, { colors: 'page' })).map(g =>
      less(g, { attrs: LIVE_ONLY })
    );
    for (const element of [
      <SceneSvg key='svg' scene={jumps} />,
      <SceneItems
        key='items'
        scene={jumps}
        group={MarkedGroup}
        withLinks={false}
      />,
      <CanvasItems key='canvas' scene={jumps} shift={() => undefined} />,
    ]) {
      const markup = renderToStaticMarkup(element);
      for (const d of Object.values(LINE_JUMP_PATHS))
        expect(markup).toContain(`d="${d}"`);
      expect(groupsOf(element).map(g => less(g, { attrs: LIVE_ONLY }))).toEqual(
        want
      );
    }
    // Far away the lines are merged, each jump still in its line.
    const far = renderToStaticMarkup(
      <FarItems drawing={createFarBuilder().build(jumps)} />
    );
    expect(far).toContain('A5 5 0 0 0 190 125');
    expect(far).toContain('A12.5 5 0 0 0 1030 120');
    expect(far).toContain('M610,125');
  });
});
