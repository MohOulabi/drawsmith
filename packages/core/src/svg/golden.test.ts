/**
 * Golden SVGs: each sample document drawn with the grid stand-in for layout
 * and compared byte for byte with the file in __golden__. A change to the
 * drawing shows up here as a diff to read; after a deliberate change, run
 * the tests with `-u` and look at the gallery before committing.
 */
import { describe, expect, it } from 'vitest';
import { samples } from './test-docs';
import { TEST_ICON_SETS } from './test-icons';
import { drawDoc } from './test-setup';
import { TEST_SHAPE_SETS } from './test-shapes';

describe('golden SVGs', () => {
  for (const sample of samples())
    it(sample.name, async () => {
      const { svg } = drawDoc(sample.doc, {
        columns: sample.columns,
        sequence: sample.sequence,
        icons: sample.icons ? TEST_ICON_SETS[sample.icons] : undefined,
        shapes: sample.shapes ? TEST_SHAPE_SETS[sample.shapes] : undefined,
        render: { colors: 'light' },
      });
      await expect(`${svg}\n`).toMatchFileSnapshot(
        `./__golden__/${sample.name}.svg`
      );
    });

  it('labels in dark', async () => {
    const sample = samples().find(s => s.name === 'labels');
    if (!sample) throw new Error('no labels sample');
    const { svg } = drawDoc(sample.doc, {
      columns: sample.columns,
      render: { colors: 'dark' },
    });
    await expect(`${svg}\n`).toMatchFileSnapshot(
      './__golden__/labels-dark.svg'
    );
  });
});
