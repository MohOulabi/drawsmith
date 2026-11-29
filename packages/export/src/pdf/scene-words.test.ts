/**
 * The PDF against the one list of what each output keeps of a scene
 * item's words: it keeps them all, its link, its opacity, its shadow and
 * its turn.
 */
import { describe, expect, it } from 'vitest';
import { SCENE_WORD_LOSSES } from '../../../core/src/svg/scene-words.losses';
import { rotated, sceneWords } from '../../../core/src/svg/test-docs';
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
    // the turn
    expect(contentOf(pdf)).toMatch(
      /0\.866 0\.5 -0\.5 0\.866 [-\d.]+ [-\d.]+ cm/
    );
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
