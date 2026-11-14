/**
 * The flattener over the whole corpus, drawn in every `colors` mode, and
 * golden flat SVGs. The goldens flatten core's own golden SVGs, so they
 * change only when drawing or flattening does, never with layout; after a
 * deliberate change run the tests with `-u` and read the diff.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { checkFlatSvg } from './check';
import { flattenSvg } from './flatten';
import { type CorpusScene, corpusScenes, readText, svgOf } from './test-corpus';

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
