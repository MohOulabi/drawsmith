/* The geometry of a fixed set of corpus documents as one string, for the
   determinism test. It runs in the test's own runtime and again in a Bun
   process, and both must give the same string. */

import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { isSequence } from './graph';
import { layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

const CORPUS = here('../../../../corpus');

/** Every graph document in `corpus/json`, plus two stress files. */
export function determinismFiles(): string[] {
  return [
    ...listFiles(`${CORPUS}/json`, '.json'),
    `${CORPUS}/stress/cycles-claims-150.json`,
    `${CORPUS}/stress/erd-300.json`,
  ];
}

/** One line per document: its path, then its layout outcome as JSON. */
export async function corpusGeometry(): Promise<string> {
  const lines: string[] = [];
  for (const file of determinismFiles()) {
    const doc = JSON.parse(readText(file)) as DiagramDoc;
    if (isSequence(doc)) continue;
    const out = await layoutDoc(doc, testSizes(doc));
    lines.push(`${file.slice(CORPUS.length + 1)} ${JSON.stringify(out)}`);
  }
  return lines.join('\n');
}
