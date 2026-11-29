/**
 * A drawing that uses no shadow is written exactly as it was before
 * shadows existed: no `<defs>`, no filter, no shadow variable. Held over
 * every JSON document of the corpus and every sample but the one that is
 * there to use them, in each way a standalone SVG takes its colours.
 */
import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { samples } from './test-docs';
import { TEST_ICON_SETS } from './test-icons';
import { drawDoc } from './test-setup';
import { TEST_SHAPE_SETS } from './test-shapes';

const CORPUS = here('../../../../corpus/json');
const SHADOW = /<defs|<filter|filter=|shadow/;

describe('a drawing with no shadow', () => {
  const files = listFiles(CORPUS, '.json');

  it('reads the corpus', () => {
    expect(files.length).toBeGreaterThan(25);
  });

  it('holds nothing of one, in any corpus document', () => {
    for (const file of files) {
      const doc = JSON.parse(readText(file)) as DiagramDoc;
      // A corpus document that names a shadow would be the first.
      expect(JSON.stringify(doc)).not.toMatch(/"shadow"/);
      for (const colors of ['system', 'light', 'dark', 'page'] as const) {
        const { svg } = drawDoc(doc, { render: { colors } });
        expect(SHADOW.test(svg), `${file} in ${colors}`).toBe(false);
      }
    }
  });

  it('holds nothing of one, in any sample but the scene words and the turned nodes', () => {
    const using: string[] = [];
    for (const sample of samples()) {
      const { svg } = drawDoc(sample.doc, {
        columns: sample.columns,
        sequence: sample.sequence,
        icons: sample.icons ? TEST_ICON_SETS[sample.icons] : undefined,
        shapes: sample.shapes ? TEST_SHAPE_SETS[sample.shapes] : undefined,
      });
      if (SHADOW.test(svg)) using.push(sample.name);
    }
    expect(using).toEqual(['scene-words', 'rotated']);
  });
});
