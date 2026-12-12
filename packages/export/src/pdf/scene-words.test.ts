/**
 * The PDF against the one list of what each output keeps of a scene
 * item's words: it keeps them all, its link, its opacity, its shadow and
 * its turn.
 */
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { describe, expect, it } from 'vitest';
import {
  DASH_STYLE_PATTERNS,
  GRADIENT_LOSSES,
  LABEL_FILL_GROUNDS,
  LINE_JUMP_PATHS,
  OUTLINE_DASHES,
  RICH_TEXT_LOSSES,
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
import { flattenSvg } from '../flatten/flatten';
import { sceneOf, svgOf } from '../flatten/test-corpus';
import { renderPdf } from './index';
import { contentOf, pdfObjects } from './test-dump';
import { readPdf } from './test-read';

describe('the words of a scene item, in a PDF', () => {
  it('keeps every word, as the list says', async () => {
    expect(SCENE_WORD_LOSSES.pdf.loses).toEqual([]);
    const scene = await sceneOf(sceneWords().doc);
    if (!scene) throw new Error('not laid out');
    const { pdf } = await renderPdf(svgOf(scene));
    // the link
    expect((await readPdf(pdf)).links.length).toBeGreaterThan(0);
    // the opacity, as a transparency group
    expect(
      pdfObjects(pdf).some(o =>
        o.dict.includes('/S /Transparency /CS /DeviceRGB /I true')
      )
    ).toBe(true);
    // the shadow, as copies with their own alpha
    expect(contentOf(pdf)).toMatch(/\/GS\d+ gs/);
    // the dashed outlines, each its own dash pattern
    for (const dash of OUTLINE_DASHES)
      expect(contentOf(pdf)).toContain(`[${dash}] 0 d`);
    // the turn
    expect(contentOf(pdf)).toMatch(
      /0\.866 0\.5 -0\.5 0\.866 [-\d.]+ [-\d.]+ cm/
    );
  });

  it('keeps each dotted line and outline, each in its own pattern', async () => {
    const scene = await sceneOf(dashes().doc);
    if (!scene) throw new Error('not laid out');
    const content = contentOf((await renderPdf(svgOf(scene))).pdf);
    const drawn = [...content.matchAll(/\[([\d. ]+)\] [\d.]+ d/g)].map(
      m => m[1]
    );
    expect(drawn).toEqual(DASH_STYLE_PATTERNS);
  });

  it("fills each line's own label ground", async () => {
    const scene = await sceneOf(labelFills().doc);
    if (!scene) throw new Error('not laid out');
    const content = contentOf((await renderPdf(svgOf(scene))).pdf);
    const fills = [...content.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)].map(
      m => [Number(m[1]), Number(m[2]), Number(m[3])]
    );
    for (const ground of LABEL_FILL_GROUNDS) {
      const hex = ground.startsWith('#')
        ? ground
        : DEFAULT_THEME.light.palette[
            ground as keyof typeof DEFAULT_THEME.light.palette
          ];
      const want = [1, 3, 5].map(
        i => Number.parseInt(hex.slice(i, i + 2), 16) / 255
      );
      expect(
        fills.some(f =>
          f.every((v, i) => Math.abs(v - (want[i] as number)) < 0.003)
        ),
        ground
      ).toBe(true);
    }
  });

  it('paints each gradient as an axial shading through its outline', async () => {
    expect(GRADIENT_LOSSES.keeps).toContain('pdf');
    const scene = await sceneOf(gradients().doc);
    if (!scene) throw new Error('not laid out');
    const { pdf } = await renderPdf(svgOf(scene));
    const content = contentOf(pdf);
    const painted = content.match(/W n\n\/Sh\d+ sh/g) ?? [];
    expect(painted).toHaveLength(Object.keys(GRADIENT_LOSSES.stops).length);
    const shadings = pdfObjects(pdf).filter(o =>
      o.dict.includes('/ShadingType 2')
    );
    expect(shadings).toHaveLength(painted.length);
    const rgb = (hex: string): string =>
      [1, 3, 5]
        .map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(v => Number(v.toFixed(3)).toString())
        .join(' ');
    const dicts = shadings.map(o => o.dict).join('\n');
    // The light palette's sky to violet, and two hex colours as given.
    const { sky, violet } = DEFAULT_THEME.light.palette;
    expect(dicts).toContain(`/C0 [${rgb(sky)}] /C1 [${rgb(violet)}]`);
    expect(dicts).toContain(`/C0 [${rgb('#fde68a')}] /C1 [${rgb('#1e293b')}]`);
  });

  it('draws each arc of a line jump as curves and each gap as a break', async () => {
    const doc = lineJumps().doc;
    const plain = {
      ...doc,
      edges: doc.edges.map(({ style: _, ...e }) => e),
    };
    const count = async (d: typeof doc) => {
      const scene = await sceneOf(d);
      if (!scene) throw new Error('not laid out');
      const content = contentOf((await renderPdf(svgOf(scene))).pdf);
      return {
        curves: (content.match(/ c$/gm) ?? []).length,
        moves: (content.match(/ m$/gm) ?? []).length,
      };
    };
    const jumped = await count(doc);
    const straight = await count(plain);
    const arcs = Object.values(LINE_JUMP_PATHS).filter(d => d.includes(' A'));
    expect(jumped.curves).toBeGreaterThanOrEqual(straight.curves + arcs.length);
    expect(jumped.moves).toBe(straight.moves + 1);
  });

  it('turns turned nodes with their text', async () => {
    const scene = await sceneOf(rotated().doc);
    if (!scene) throw new Error('not laid out');
    const content = contentOf((await renderPdf(svgOf(scene))).pdf);
    const turns =
      content.match(
        /^(?!1 0 0 1 )(?!0\.75 )[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ cm$/gm
      ) ?? [];
    expect(turns.length).toBeGreaterThan(2);
    expect(content).toContain('BT');
  });
});

describe('labels in several looks, in a PDF', () => {
  it('keeps every look of every run, as the list says', async () => {
    expect(RICH_TEXT_LOSSES.pdf.loses).toEqual([]);
    const scene = await sceneOf(richText().doc);
    if (!scene) throw new Error('not laid out');
    const { pdf } = await renderPdf(svgOf(scene));
    const content = contentOf(pdf);
    const read = await readPdf(pdf);
    // the node's link and the run's, each its own annotation
    expect(read.links.map(l => l.url).sort()).toEqual([
      'https://example.com/guide?a=1&b=2',
      'https://example.com/node',
    ]);
    // a run in italic leant by its text matrix
    expect(content).toMatch(/^1 0 0\.25 -1 [-\d.]+ [-\d.]+ Tm$/m);
    // lines under and through runs, as filled bars
    const bars = content.match(/^[-\d.]+ [-\d.]+ [\d.]+ [\d.]+ re f$/gm) ?? [];
    expect(bars.length).toBeGreaterThanOrEqual(RICH_TEXT_WORDS_LINES);
    // a run of its own size and a run of its own colour inside the text
    expect(content).toMatch(/\/F\d+ 21\.75 Tf/);
    expect(read.text.join(' ')).toContain('runbook');
    // the flat SVG it was made from holds the same runs
    expect(flattenSvg(svgOf(scene))).toContain('runbook');
  });
});

/** Runs drawing a line under or through them in the rich text document,
 *  each line a bar: one per run with a line, a run with both two. */
const RICH_TEXT_WORDS_LINES = 10;
