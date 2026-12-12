/**
 * The flattener over the whole corpus, drawn in every `colors` mode, and
 * golden flat SVGs. The goldens flatten core's own golden SVGs, so they
 * change only when drawing or flattening does, never with layout; after a
 * deliberate change run the tests with `-u` and read the diff.
 */
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DASH_STYLE_PATTERNS,
  GRADIENT_LOSSES,
  HOST_SHAPE_WORDS,
  LABEL_FILL_GROUNDS,
  LINE_JUMP_PATHS,
  OUTLINE_DASHES,
  RICH_TEXT_LOSSES,
  RICH_TEXT_WORDS,
  ROTATED_WORDS,
  SCENE_WORD_LOSSES,
} from '../../../core/src/svg/scene-words.losses';
import {
  dashes,
  gradients,
  labelFills,
  lineJumps,
  richText,
  rotated,
  sceneWords,
} from '../../../core/src/svg/test-docs';
import { TEST_SHAPE_SETS } from '../../../core/src/svg/test-shapes';
import { leansRuns } from '../fonts/files';
import { checkFlatSvg } from './check';
import { flattenSvg } from './flatten';
import {
  type CorpusScene,
  corpusScenes,
  readText,
  sceneOf,
  svgOf,
} from './test-corpus';

let scenes: CorpusScene[] = [];
beforeAll(async () => {
  scenes = await corpusScenes();
});

const MODES = ['light', 'dark'] as const;
const COLORS = ['system', 'page', 'light', 'dark'] as const;

describe('the corpus, flattened', () => {
  it('reads every hand-written diagram', () => {
    expect(scenes.length).toBeGreaterThanOrEqual(70);
  });

  it('leaves nothing a strict renderer would draw wrongly', () => {
    const problems: string[] = [];
    for (const { name, scene } of scenes)
      for (const colors of COLORS)
        for (const colorMode of MODES) {
          const flat = flattenSvg(svgOf(scene, { colors }), {
            colors: colorMode,
          });
          for (const p of checkFlatSvg(flat))
            problems.push(`${name} (${colors}, ${colorMode}): ${p}`);
        }
    expect(problems).toEqual([]);
  });

  it('gives the same picture whatever colors mode drew the SVG', () => {
    for (const { name, scene } of scenes)
      for (const colorMode of MODES) {
        const flat = (colors: (typeof COLORS)[number]): string =>
          flattenSvg(svgOf(scene, { colors, idPrefix: 'd' }), {
            colors: colorMode,
          });
        const system = flat('system');
        expect(flat('page'), name).toBe(system);
        expect(flat(colorMode), name).toBe(system);
      }
  });

  it('leaves the background out when asked', () => {
    for (const { name, scene } of scenes) {
      const flat = flattenSvg(svgOf(scene), { background: false });
      expect(flat, name).not.toContain('data-drawsmith-kind="background"');
      expect(checkFlatSvg(flat), name).toEqual([]);
    }
  });
});

const GOLDEN = [
  'fills',
  'labels',
  'labels-dark',
  'sequence-rtl',
  'class-and-er',
  'scene-words',
  'host-shapes',
  'rotated',
  'sequence-free',
  'dashes',
  'label-fills',
  'gradients',
  'line-jumps',
];

describe('golden flat SVGs', () => {
  for (const name of GOLDEN)
    it(name, async () => {
      const source = readText(`../../../core/src/svg/__golden__/${name}.svg`);
      const flat = flattenSvg(source.trimEnd());
      expect(checkFlatSvg(flat)).toEqual([]);
      await expect(`${flat}\n`).toMatchFileSnapshot(`./__golden__/${name}.svg`);
    });
});

/* The document that uses each word a scene item carries: its link,
   every opacity and every shadow must come through flattening, in every
   mode. */
describe('the scene words document, flattened', () => {
  it('leaves nothing a strict renderer would draw wrongly, in every mode', async () => {
    const scene = await sceneOf(sceneWords().doc);
    if (!scene) throw new Error('not laid out');
    for (const colors of COLORS)
      for (const colorMode of MODES) {
        const flat = flattenSvg(svgOf(scene, { colors }), {
          colors: colorMode,
        });
        expect(checkFlatSvg(flat), `${colors}, ${colorMode}`).toEqual([]);
      }
  });

  it('keeps the link and each opacity', async () => {
    expect(SCENE_WORD_LOSSES.flat.loses).toEqual([]);
    const scene = await sceneOf(sceneWords().doc);
    if (!scene) throw new Error('not laid out');
    const source = svgOf(scene);
    const flat = flattenSvg(source);
    const words = (svg: string): string[] =>
      svg.match(/<a href="[^"]*">| opacity="[^"]*"/g) ?? [];
    expect(words(flat)).toEqual(words(source));
    expect(words(flat)).toEqual([
      ' opacity="0.5"',
      ' opacity="0.5"',
      ' opacity="0.5"',
      ' opacity="0.5"',
      '<a href="https://example.com/docs?page=1&amp;tab=2">',
      ' opacity="0.4"',
      ' opacity="0.5"',
    ]);
  });

  it('keeps each dashed outline', async () => {
    const scene = await sceneOf(sceneWords().doc);
    if (!scene) throw new Error('not laid out');
    const source = svgOf(scene);
    const dashes = (svg: string): string[] =>
      [...svg.matchAll(/ stroke-dasharray="([^"]*)"/g)].map(m => m[1] ?? '');
    expect(dashes(source)).toEqual(OUTLINE_DASHES);
    for (const colors of MODES)
      expect(dashes(flattenSvg(source, { colors }))).toEqual(OUTLINE_DASHES);
  });

  it('keeps each dotted line and outline', async () => {
    const scene = await sceneOf(dashes().doc);
    if (!scene) throw new Error('not laid out');
    const source = svgOf(scene);
    const patterns = (svg: string): string[] =>
      [...svg.matchAll(/ stroke-dasharray="([^"]*)"/g)].map(m => m[1] ?? '');
    expect(patterns(source)).toEqual(DASH_STYLE_PATTERNS);
    for (const colors of MODES)
      expect(patterns(flattenSvg(source, { colors }))).toEqual(
        DASH_STYLE_PATTERNS
      );
  });

  it("keeps each line's own label ground, in the mode drawn", async () => {
    const scene = await sceneOf(labelFills().doc);
    if (!scene) throw new Error('not laid out');
    const source = svgOf(scene);
    for (const colors of MODES) {
      const flat = flattenSvg(source, { colors });
      expect(checkFlatSvg(flat)).toEqual([]);
      for (const ground of LABEL_FILL_GROUNDS) {
        const hex = ground.startsWith('#')
          ? ground
          : DEFAULT_THEME[colors].palette[
              ground as keyof typeof DEFAULT_THEME.light.palette
            ];
        expect(flat).toContain(`fill="${hex}"`);
      }
    }
  });

  it('keeps each gradient, its stops worked out in the mode drawn', async () => {
    expect(GRADIENT_LOSSES.keeps).toContain('flat');
    const scene = await sceneOf(gradients().doc);
    if (!scene) throw new Error('not laid out');
    const resolve = (c: string, mode: 'light' | 'dark'): string => {
      const key = /^var\(--drawsmith-([a-z]+)\)$/.exec(c)?.[1];
      return key
        ? DEFAULT_THEME[mode].palette[
            key as keyof typeof DEFAULT_THEME.light.palette
          ]
        : c;
    };
    for (const colors of COLORS)
      for (const mode of MODES) {
        const flat = flattenSvg(svgOf(scene, { colors }), { colors: mode });
        expect(checkFlatSvg(flat), `${colors}, ${mode}`).toEqual([]);
        const ids = [...flat.matchAll(/<linearGradient id="([^"]+)"/g)].map(
          m => m[1]
        );
        expect(ids).toHaveLength(Object.keys(GRADIENT_LOSSES.stops).length);
        for (const id of ids) expect(flat).toContain(`fill="url(#${id}) `);
        for (const [a, b] of Object.values(GRADIENT_LOSSES.stops))
          if (!a.includes('-soft'))
            expect(flat).toContain(
              `<stop offset="0" stop-color="${resolve(a, colors === 'page' || colors === 'system' ? mode : colors)}"/><stop offset="1" stop-color="${resolve(b, colors === 'page' || colors === 'system' ? mode : colors)}"/>`
            );
      }
  });

  it('names a gradient the drawing does not hold', () => {
    expect(
      checkFlatSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="url(#none) #ffffff"/></svg>'
      )
    ).toEqual(['<path>: fill names a gradient the drawing does not hold']);
  });

  it('keeps each line jump as it is drawn', async () => {
    const scene = await sceneOf(lineJumps().doc);
    if (!scene) throw new Error('not laid out');
    for (const colors of MODES) {
      const flat = flattenSvg(svgOf(scene), { colors });
      expect(checkFlatSvg(flat)).toEqual([]);
      for (const d of Object.values(LINE_JUMP_PATHS))
        expect(flat).toContain(`d="${d}"`);
    }
  });

  it('keeps each shadow: its copies, their own opacities and a plain colour', async () => {
    expect(SCENE_WORD_LOSSES.flat.loses).toEqual([]);
    const scene = await sceneOf(sceneWords().doc);
    if (!scene) throw new Error('not laid out');
    const source = svgOf(scene);
    const kept = (svg: string): string[] =>
      svg.match(
        / data-drawsmith-shadow(-copies)?="[^"]*"| (fill|stroke)-opacity="[^"]*"| stroke-width="[^"]*"/g
      ) ?? [];
    for (const [colorMode, colors] of [
      ['light', ['#1915142e', '#19151438']],
      ['dark', ['#000000']],
    ] as const) {
      const flat = flattenSvg(source, { colors: colorMode });
      expect(kept(flat)).toEqual(kept(source));
      expect(flat.match(/ data-drawsmith-shadow-copies="/g)).toHaveLength(3);
      expect(flat).not.toContain('filter');
      // The colour's alpha stays in the colour, and the copies' own
      // opacities multiply it, as in a browser.
      const painted = new Set(
        (flat.match(/<path [^>]*-opacity="[^>]*\/>/g) ?? []).flatMap(
          path => path.match(/ (fill|stroke)="#[0-9a-f]+"/g) ?? []
        )
      );
      expect(
        [...new Set([...painted].map(p => p.replace(/^ \w+=/, '')))].sort()
      ).toEqual([...colors].map(c => `"${c}"`).sort());
    }
  });
});

/* A host's shape whose parts have an opacity of their own: the golden
   above is flattened from the drawing made with its definition. */
describe('the host shapes document, flattened', () => {
  it("keeps each part's opacity", () => {
    const source = readText('../../../core/src/svg/__golden__/host-shapes.svg');
    const words = (svg: string): string[] =>
      (svg.match(/ opacity="[^"]*"/g) ?? []).map(m => m.slice(10, -1));
    expect(words(source)).toEqual(HOST_SHAPE_WORDS.opacities);
    expect(words(flattenSvg(source.trimEnd()))).toEqual(
      HOST_SHAPE_WORDS.opacities
    );
  });
});

/* Turned nodes: each turn and each shadow's offset, turned back so that
   the shadow falls down the page, come through flattening in every mode. */
describe('the turned nodes document, flattened', () => {
  it('keeps every turn and every shadow, and leaves nothing a strict renderer would draw wrongly', async () => {
    const sample = rotated();
    const scene = await sceneOf(
      sample.doc,
      undefined,
      TEST_SHAPE_SETS[sample.shapes as string]
    );
    if (!scene) throw new Error('not laid out');
    const turns = (svg: string): string[] =>
      (svg.match(/ transform="rotate\([^ ]+/g) ?? []).map(m => m.slice(19));
    const offsets = (svg: string): string[] =>
      (
        svg.match(
          / data-drawsmith-shadow-copies="[^"]*"[^>]* transform="translate\([^)]*\)"/g
        ) ?? []
      ).map(m => m.replace(/.*translate\((.*)\)"$/, '$1'));
    for (const colors of COLORS)
      for (const colorMode of MODES) {
        const flat = flattenSvg(svgOf(scene, { colors }), {
          colors: colorMode,
        });
        expect(checkFlatSvg(flat), `${colors}, ${colorMode}`).toEqual([]);
        expect(turns(flat)).toEqual(ROTATED_WORDS.turns);
        expect(offsets(flat)).toEqual(ROTATED_WORDS.offsets);
      }
  });
});

/* Labels in several looks: every run must come through flattening flat,
   never one run inside another, with its look, its joiners and its link,
   and a run in italic left to the oblique face rather than skewed. */
describe('the rich text document, flattened', () => {
  it('keeps every run, as the list says, and nothing a strict renderer draws wrongly', async () => {
    expect(RICH_TEXT_LOSSES.flat.loses).toEqual([]);
    const scene = await sceneOf(richText().doc);
    if (!scene) throw new Error('not laid out');
    for (const colors of COLORS)
      for (const colorMode of MODES) {
        const flat = flattenSvg(svgOf(scene, { colors }), {
          colors: colorMode,
        });
        expect(checkFlatSvg(flat), `${colors}, ${colorMode}`).toEqual([]);
      }
    const source = svgOf(scene);
    const flat = flattenSvg(source);
    const runs = flat.match(/<tspan[^>]*>/g) ?? [];
    expect(runs.length).toBeGreaterThanOrEqual(RICH_TEXT_WORDS.runs);
    expect(flat.match(/‍/g)).toHaveLength(RICH_TEXT_WORDS.joiners);
    expect(flat.match(/<a href="https:\/\/example.com\/guide/g)).toHaveLength(
      RICH_TEXT_WORDS.links
    );
    expect(flat.match(/"underline/g)).toHaveLength(RICH_TEXT_WORDS.underlines);
    expect(flat.match(/line-through/g)).toHaveLength(RICH_TEXT_WORDS.strikes);
    // A line holding a run of its own slant is not skewed; its runs keep
    // the slant they ask for.
    expect(flat).toContain('<tspan font-style="normal"');
    expect(flat).toContain('font-style="italic"');
    expect(leansRuns(flat)).toBe(true);
  });
});
