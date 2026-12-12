import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import {
  HOST_SHAPE_WORDS,
  OUTLINE_DASHES,
  RICH_TEXT_LOSSES,
  RICH_TEXT_WORDS,
} from '../scene-words.losses';
import { hostShapes, richText, sceneWords } from '../test-docs';
import { drawDoc } from '../test-setup';
import { TEST_SHAPE_SETS } from '../test-shapes';
import { isShadowCopies } from './copies';
import type { SceneElement } from './types';

/** An element's own opacity, which a gradient has none of. */
function opacityOf(el: SceneElement): number | undefined {
  return el.type === 'linearGradient' ? undefined : el.opacity;
}

describe("a node's link in the scene", () => {
  const DOC: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'Docs', link: 'https://example.com/docs?a=1&b=2' },
      { id: 'b', label: 'Plain' },
      { id: 'under', label: 'Area', backdrop: true, link: '/area', w: 300 },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b', label: 'next' }],
  };
  const { scene, svg } = drawDoc(DOC);

  it("is on the node's own item and on no other", () => {
    const linked = scene.items.filter(i => i.href !== undefined);
    expect(linked.map(i => [i.part, i.id, i.href])).toEqual([
      ['node', 'under', '/area'],
      ['node', 'a', 'https://example.com/docs?a=1&b=2'],
    ]);
    expect(
      Object.hasOwn(scene.items.find(i => i.id === 'b') ?? {}, 'href')
    ).toBe(false);
  });

  it("is written as a link round the node's elements", () => {
    expect(svg).toContain(
      'data-drawsmith-id="a"><a href="https://example.com/docs?a=1&amp;b=2"><g class="drawsmith-shape"'
    );
    expect(svg.match(/<a /g)).toHaveLength(2);
    expect(svg.match(/<\/a><\/g>/g)).toHaveLength(2);
  });
});

describe("an element's opacity in the scene", () => {
  const DOC: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    groups: [
      { id: 'f', label: 'Faded frame', style: { opacity: 0.4 } },
      { id: 'full', label: 'Full frame', style: { opacity: 1 } },
      {
        id: 'folded',
        label: 'Folded',
        collapsed: true,
        style: { opacity: 0.3 },
      },
    ],
    nodes: [
      { id: 'a', label: 'Faded', style: { opacity: 0.4 }, group: 'f' },
      { id: 'b', label: 'Full', style: { opacity: 1 }, group: 'f' },
      { id: 'c', label: 'Plain', group: 'full' },
      { id: 'gone', label: 'Unseen', style: { opacity: 0 } },
      { id: 'in', label: 'Inside', group: 'folded' },
    ],
    edges: [
      {
        id: 'ab',
        from: 'a',
        to: 'b',
        label: 'over the frame',
        fromLabel: 'from',
        style: { opacity: 0.5 },
      },
      { id: 'bc', from: 'b', to: 'c', label: 'plain' },
    ],
  };
  const { scene, svg } = drawDoc(DOC);
  const item = (id: string, part: string) =>
    scene.items.find(i => i.id === id && i.part === part);

  it('is on every item of the element, and absent for one drawn in full', () => {
    expect(item('a', 'node')?.opacity).toBe(0.4);
    expect(item('gone', 'node')?.opacity).toBe(0);
    expect(item('ab', 'edge')?.opacity).toBe(0.5);
    expect(item('f', 'frame')?.opacity).toBe(0.4);
    expect(item('folded', 'collapsed')?.opacity).toBe(0.3);
    for (const [id, part] of [
      ['b', 'node'],
      ['c', 'node'],
      ['bc', 'edge'],
      ['full', 'frame'],
    ] as const)
      expect(Object.hasOwn(item(id, part) ?? {}, 'opacity')).toBe(false);
  });

  it('is nowhere inside those items', () => {
    for (const part of ['node', 'edge', 'frame', 'collapsed'])
      for (const i of scene.items.filter(x => x.part === part))
        expect(JSON.stringify(i.elements)).not.toContain('opacity');
  });

  it("fades the words of an edge's labels and leaves their backings whole", () => {
    const labels = item('ab', 'edge-label');
    expect(labels && Object.hasOwn(labels, 'opacity')).toBe(false);
    const kinds = labels?.elements.map(e => [e.type, opacityOf(e)]);
    expect(kinds).toEqual([
      ['path', undefined],
      ['text', 0.5],
      ['path', undefined],
      ['text', 0.5],
    ]);
    expect(JSON.stringify(item('bc', 'edge-label'))).not.toContain('opacity');
  });

  it('gives a backing over a faded frame the colour seen there', () => {
    const backing = item('ab', 'edge-label')?.elements[0];
    expect(backing?.type === 'path' && backing.fill).toBe(
      'color-mix(in srgb, var(--drawsmith-slate-faint) 40%, var(--drawsmith-background))'
    );
  });

  it("treats a frame's title as an edge's label: the words fade on a whole backing", () => {
    const title = item('f', 'frame-title');
    expect(title && Object.hasOwn(title, 'opacity')).toBe(false);
    const [backing, words] = title?.elements ?? [];
    expect(backing?.type === 'path' && backing.fill).toBe(
      'color-mix(in srgb, var(--drawsmith-slate-faint) 40%, var(--drawsmith-background))'
    );
    expect(backing && opacityOf(backing)).toBeUndefined();
    expect(words?.type === 'text' && words.opacity).toBe(0.4);
    const full = item('full', 'frame-title')?.elements[0];
    expect(full?.type === 'path' && full.fill).toBe(
      'var(--drawsmith-slate-faint)'
    );
  });

  it('does not reach what a frame holds', () => {
    expect(Object.hasOwn(item('b', 'node') ?? {}, 'opacity')).toBe(false);
  });

  it("is written on the item's group", () => {
    expect(svg).toContain(
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="a" opacity="0.4">'
    );
    expect(svg).toContain('data-drawsmith-id="gone" opacity="0">');
  });
});

describe('opacity under what lies on an element', () => {
  it('mixes a faded backdrop, and one with a translucent fill, over what is beneath', () => {
    const doc = (style: object): DiagramDoc => ({
      version: 1,
      nodes: [
        {
          id: 'under',
          label: '',
          backdrop: true,
          x: 0,
          y: 0,
          w: 400,
          h: 200,
          style,
        },
        { id: 'a', label: 'A', x: 20, y: 80 },
        { id: 'b', label: 'B', x: 280, y: 80 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'on it' }],
    });
    const backing = (style: object): string | false => {
      const { scene } = drawDoc(doc(style));
      const el = scene.items.find(i => i.part === 'edge-label')?.elements[0];
      return el?.type === 'path' && el.fill;
    };
    expect(backing({ fill: '#336699', opacity: 0.5 })).toBe(
      'color-mix(in srgb, #336699 50%, var(--drawsmith-background))'
    );
    expect(backing({ fill: '#33669980', opacity: 0.5 })).toBe(
      'color-mix(in srgb, #336699 25.1%, var(--drawsmith-background))'
    );
    // Not seen at all: what is beneath it shows.
    expect(backing({ fill: '#336699', opacity: 0 })).toBe(
      'var(--drawsmith-background)'
    );
    expect(backing({ fill: '#336699' })).toBe('#336699');
  });

  it('keeps the ink of a named fill only while the fill still covers most of what is seen', () => {
    const inks = (opacity: number): (string | false | undefined)[] => {
      const { scene } = drawDoc({
        version: 1,
        groups: [{ id: 'f', label: 'Frame', style: { fill: 'sky', opacity } }],
        nodes: [
          { id: 'a', label: 'A', group: 'f' },
          { id: 'b', label: 'B', group: 'f' },
        ],
        edges: [{ id: 'ab', from: 'a', to: 'b', label: 'on it' }],
      });
      return ['frame-title', 'edge-label'].map(part => {
        const el = scene.items.find(i => i.part === part)?.elements[1];
        return el?.type === 'text' && el.fill;
      });
    };
    expect(inks(0.8)).toEqual([
      'var(--drawsmith-sky-on)',
      'var(--drawsmith-sky-on)',
    ]);
    expect(inks(0.5)).toEqual(['var(--drawsmith-ink)', 'var(--drawsmith-ink)']);
  });

  it("fades a lifeline's stem and a highlighted band with their node", () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'a', label: 'A', shape: 'lifeline', style: { opacity: 0.6 } },
        { id: 'b', label: 'B', shape: 'lifeline' },
        {
          id: 'band',
          label: '',
          shape: 'fragment',
          messageRange: { from: 0, to: 0 },
          style: { fill: 'amber', opacity: 0.5 },
        },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message', label: 'hi' }],
    };
    const { scene } = drawDoc(doc, { sequence: true });
    const parts = scene.items
      .filter(i => i.opacity !== undefined)
      .map(i => [i.part, i.id, i.opacity]);
    expect(parts).toEqual([
      ['band', 'band', 0.5],
      ['stem', 'a', 0.6],
      ['node', 'a', 0.6],
    ]);
    const label = scene.items.find(i => i.part === 'edge-label')?.elements[0];
    expect(label?.type === 'path' && label.fill).toBe(
      'color-mix(in srgb, var(--drawsmith-amber) 50%, var(--drawsmith-background))'
    );
  });
});

/* The one document every output is held to. Its goldens and each
   writer's test follow from what the builder puts on these items. */
describe('the scene words document', () => {
  it('carries each word once, on the item it belongs to', () => {
    const sample = sceneWords();
    const { scene } = drawDoc(sample.doc);
    const worded = scene.items.flatMap(i =>
      i.href !== undefined || i.opacity !== undefined
        ? [[i.part, i.id, i.href, i.opacity]]
        : []
    );
    expect(worded).toEqual([
      ['frame', 'faded', undefined, 0.5],
      ['edge', 'half', undefined, 0.5],
      ['node', 'linked', 'https://example.com/docs?page=1&tab=2', undefined],
      ['node', 'over', undefined, 0.4],
      ['node', 'low-faded', undefined, 0.5],
    ]);
    const parts = scene.items.flatMap(i =>
      i.elements.flatMap(el =>
        opacityOf(el) !== undefined
          ? [[i.part, i.id, el.type, opacityOf(el)]]
          : []
      )
    );
    expect(parts).toEqual([
      ['frame-title', 'faded', 'text', 0.5],
      ['edge-label', 'half', 'text', 0.5],
    ]);
    // The line with no heads is its path and nothing else.
    expect(
      scene.items.find(i => i.id === 'bare')?.elements.map(e => e.type)
    ).toEqual(['path']);
  });
});

describe('the dashed outlines of the scene words document', () => {
  const sample = sceneWords();
  const { scene, svg } = drawDoc(sample.doc);

  it("are the outline paths of the frame and the node, in the theme's dash", () => {
    const dashes = (svg.match(/<path [^>]*stroke-dasharray="[^"]*"/g) ?? [])
      .filter(p => !p.includes('fill="none"'))
      .map(p => /stroke-dasharray="([^"]*)"/.exec(p)?.[1]);
    expect(dashes).toEqual(OUTLINE_DASHES);
    const frame = scene.items.find(i => i.part === 'frame' && i.id === 'cast');
    expect(JSON.stringify(frame)).toContain('"strokeDasharray":"4 4"');
    const plain = scene.items.find(i => i.id === 'plain');
    expect(JSON.stringify(plain)).toContain('"strokeDasharray":"4 4"');
  });

  it("leave the shadow's copies solid", () => {
    const frame = scene.items.find(i => i.part === 'frame' && i.id === 'cast');
    const copies = frame?.elements[0];
    expect(copies && isShadowCopies(copies)).toBe(true);
    expect(JSON.stringify(copies)).not.toContain('strokeDasharray');
  });
});

describe('the shadows of the scene words document', () => {
  const sample = sceneWords();
  const { scene, svg, measured } = drawDoc(sample.doc);

  it('are on the three items with an outline that cast one, each drawn by copies of it', () => {
    expect(
      scene.items.flatMap(i =>
        i.shadow
          ? [[i.part, i.id, i.shadow.name, isShadowCopies(i.elements[0])]]
          : []
      )
    ).toEqual([
      ['frame', 'cast', 'high', true],
      ['node', 'low-faded', 'low', true],
      ['node', 'small', 'high', true],
    ]);
    // The glyph names one, and has no outline: only an outline casts.
    const glyph = scene.items.find(i => i.id === 'glyph');
    expect(glyph && Object.hasOwn(glyph, 'shadow')).toBe(false);
    expect(svg.match(/data-drawsmith-shadow-copies="/g)).toHaveLength(3);
    expect(svg).not.toContain('filter');
  });

  it('are not on the node that names one the theme lacks, which is said once', () => {
    const unknown = scene.items.find(i => i.id === 'unknown');
    expect(unknown && Object.hasOwn(unknown, 'shadow')).toBe(false);
    expect(svg).not.toContain('nowhere');
    expect(measured.notes).toEqual([
      {
        code: 'shadow-not-drawn',
        severity: 'warning',
        message:
          'The theme defines no shadow "nowhere" (unknown), so none is drawn.',
        id: 'unknown',
      },
    ]);
  });

  it("do not reach a frame's member or its title", () => {
    for (const [part, id] of [
      ['node', 'held'],
      ['frame-title', 'cast'],
    ])
      expect(
        Object.hasOwn(
          scene.items.find(i => i.part === part && i.id === id) ?? {},
          'shadow'
        )
      ).toBe(false);
  });

  it("make the picture take in the frame's reach at its right and bottom", () => {
    const bare = {
      ...sample.doc,
      groups: sample.doc.groups?.map(({ style, ...g }) => {
        const { shadow: _shadow, ...rest } = style ?? {};
        return { ...g, style: rest };
      }),
    };
    const without = drawDoc(bare).scene.viewBox;
    const view = scene.viewBox;
    // 24 to the right and 30 down, and nothing on the sides other
    // things already reach further.
    expect(view.x).toBe(without.x);
    expect(view.y).toBe(without.y);
    expect(view.w - without.w).toBe(24);
    expect(view.h - without.h).toBe(30);
  });
});

/* A host's shape with its definition and one without, in one document. */
describe('the host shapes document', () => {
  const sample = hostShapes();
  const notDrawn = (notes: { code: string; message: string }[]): string[] =>
    notes
      .filter(n => n.code === 'shape-not-drawn')
      .map(n => /"(custom:[^"]+)"/.exec(n.message)?.[1] ?? '');

  it('draws the shape it is given, each part at its own opacity', () => {
    const { scene, svg, measured } = drawDoc(sample.doc, {
      shapes: TEST_SHAPE_SETS.card,
    });
    const shapes = scene.items.flatMap(i =>
      i.elements.flatMap(el =>
        el.type === 'g' && el['data-drawsmith-shape']
          ? [
              [
                i.id,
                el['data-drawsmith-shape'],
                i.opacity,
                el.children.map(c => opacityOf(c)),
              ],
            ]
          : []
      )
    );
    expect(shapes).toEqual([
      ['card', 'custom:fixture-card', undefined, [undefined, 0.25, 0.5]],
      ['faint', 'custom:fixture-card', 0.5, [undefined, 0.25, 0.5]],
      ['stray', 'rect', undefined, [undefined]],
    ]);
    expect(svg.match(/ opacity="[^"]+"/g)?.map(m => m.slice(10, -1))).toEqual(
      HOST_SHAPE_WORDS.opacities
    );
    expect(notDrawn(measured.notes)).toEqual(HOST_SHAPE_WORDS.notDrawn.given);
    expect(measured.notes.find(n => n.code === 'shape-not-drawn')?.id).toBe(
      'stray'
    );
  });

  it('draws rectangles and names both shapes when given no definition', () => {
    const { scene, svg, measured } = drawDoc(sample.doc);
    expect(svg).not.toContain('custom:');
    expect(svg).not.toContain(' opacity="0.25"');
    expect(scene.items.filter(i => i.kind === 'node')).toHaveLength(3);
    expect(notDrawn(measured.notes)).toEqual(HOST_SHAPE_WORDS.notDrawn.bare);
  });
});

describe('labels in several looks', () => {
  const sample = richText();
  const { svg, measured } = drawDoc(sample.doc);

  it('writes each run with its look, as the losses list says', () => {
    expect(RICH_TEXT_LOSSES.svg.loses).toEqual([]);
    const tspans = svg.match(/<tspan[^>]*>/g) ?? [];
    expect(tspans).toHaveLength(RICH_TEXT_WORDS.runs);
    for (const [name, count] of Object.entries(RICH_TEXT_WORDS.attributes))
      expect(
        tspans.filter(t => t.includes(` ${name}=`)),
        name
      ).toHaveLength(count);
    expect(svg.match(/"underline/g)).toHaveLength(RICH_TEXT_WORDS.underlines);
    expect(svg.match(/line-through/g)).toHaveLength(RICH_TEXT_WORDS.strikes);
    expect(svg.match(/‍/g)).toHaveLength(RICH_TEXT_WORDS.joiners);
  });

  it("writes a run's link outside its node's own", () => {
    // The node's link and the run's, never one inside the other.
    expect(svg.match(/<a href/g)).toHaveLength(1 + RICH_TEXT_WORDS.links);
    expect(svg).not.toMatch(/<a href[^>]*>(?:(?!<\/a>).)*<a href/);
    expect(svg).toContain(
      '<a href="https://example.com/guide?a=1&amp;b=2"><tspan text-decoration="underline">guide</tspan></a>'
    );
  });

  it('measures the font a run names that no face measures, and says so', () => {
    expect(measured.notes.map(n => n.code)).toEqual(['font-not-measured']);
  });
});
