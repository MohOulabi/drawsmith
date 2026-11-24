/**
 * The flattener over the whole corpus, drawn in every `colors` mode, and
 * golden flat SVGs. The goldens flatten core's own golden SVGs, so they
 * change only when drawing or flattening does, never with layout; after a
 * deliberate change run the tests with `-u` and read the diff.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  HOST_SHAPE_WORDS,
  SCENE_WORD_LOSSES,
} from '../../../core/src/svg/scene-words.losses';
import { sceneWords } from '../../../core/src/svg/test-docs';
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

  it('keeps each shadow: its filter and the reference to it, with a plain colour and plain primitives', async () => {
    expect(SCENE_WORD_LOSSES.flat.loses).toEqual([]);
    const scene = await sceneOf(sceneWords().doc);
    if (!scene) throw new Error('not laid out');
    const source = svgOf(scene);
    const kept = (svg: string): string[] =>
      svg.match(
        /<filter id="[^"]*" x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*"| filter="url\(#[^"]*\)"| data-drawsmith-shadow="[^"]*"/g
      ) ?? [];
    const numbers = (svg: string): string[] =>
      [...svg.matchAll(/<filter[^>]*>(.*?)<\/filter>/g)].map(m =>
        ['dx', 'dy', 'stdDeviation']
          .map(n => new RegExp(` ${n}="([^"]*)"`).exec(m[1] ?? '')?.[1])
          .join(' ')
      );
    for (const [colorMode, colors] of [
      ['light', ['#1915142e', '#19151438']],
      ['dark', ['#000000']],
    ] as const) {
      const flat = flattenSvg(source, { colors: colorMode });
      expect(kept(flat)).toEqual(kept(source));
      expect(kept(flat).filter(m => m.startsWith('<filter'))).toHaveLength(4);
      expect(kept(flat).filter(m => m.startsWith(' filter'))).toHaveLength(4);
      // The same offsets and blur, in primitives every renderer knows.
      expect(numbers(flat)).toEqual(numbers(source));
      expect(flat).not.toContain('feDropShadow');
      expect(flat.match(/<feGaussianBlur /g)).toHaveLength(4);
      expect([...new Set(flat.match(/flood-color="[^"]*"/g))].sort()).toEqual(
        colors.map(c => `flood-color="${c}"`)
      );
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
