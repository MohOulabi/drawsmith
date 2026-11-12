/**
 * Text never overflows an auto-sized node, over every JSON document of the
 * corpus and every sample; see `test-fits.ts` for what is checked.
 */
import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { measure } from './measure/measure';
import { samples } from './test-docs';
import { fitProblems } from './test-fits';
import { MEASURER, SHAPES } from './test-setup';

const CORPUS = here('../../../../corpus/json');
const docs: [string, DiagramDoc][] = [
  ...listFiles(CORPUS, '.json').map(
    f =>
      [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
        string,
        DiagramDoc,
      ]
  ),
  ...samples().map(s => [s.name, s.doc] as [string, DiagramDoc]),
];

describe('text fits auto-sized nodes', () => {
  it('reads the corpus', () => {
    expect(docs.length).toBeGreaterThan(25);
  });

  for (const [name, doc] of docs)
    it(name, () => {
      const m = measure(doc, { shapes: SHAPES, measurer: MEASURER });
      expect(fitProblems(doc, m)).toEqual([]);
    });
});
