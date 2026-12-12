/* The geometry of a fixed set of corpus documents as one string, for the
   determinism test. It runs in the test's own runtime and again in a Bun
   process, and both must give the same string. */

import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { layoutDoc } from './layout-doc';
import { mindMap, radialFixtures } from './radial/test-maps';
import { erdWithTen } from './test-arranged';
import { testSizes } from './test-sizes';
import { makeTree, treeFixtures } from './tree/test-trees';

const CORPUS = here('../../../../corpus');

/** Every document in `corpus/json`, the sequence fixtures, and two stress
 *  files. */
export function determinismFiles(): string[] {
  return [
    ...listFiles(`${CORPUS}/json`, '.json'),
    ...listFiles(here('../layout/sequence/fixtures'), '.json'),
    `${CORPUS}/stress/cycles-claims-150.json`,
    `${CORPUS}/stress/erd-300.json`,
  ];
}

/** One line per document: its path, then its layout outcome as JSON. The
 *  radial fixtures and a made-up 500-node mind map follow the files, then
 *  the tree fixtures and a made-up tree, with leaves in rows and stacked,
 *  then
 *  the graph documents of `corpus/json` again with the router's routes in
 *  place of ELK's, and last a laid-out ERD with ten tables added. */
export async function corpusGeometry(): Promise<string> {
  const lines: string[] = [];
  for (const file of determinismFiles()) {
    const doc = JSON.parse(readText(file)) as DiagramDoc;
    const out = await layoutDoc(doc, testSizes(doc));
    const name = file.startsWith(CORPUS)
      ? file.slice(CORPUS.length + 1)
      : (file.split('/').pop() as string);
    lines.push(`${name} ${JSON.stringify(out)}`);
  }
  for (const [name, doc] of [
    ...radialFixtures(),
    ['map-500', mindMap(500)] as const,
  ]) {
    const out = await layoutDoc(doc, testSizes(doc));
    lines.push(`radial/${name} ${JSON.stringify(out)}`);
  }
  for (const [name, doc] of [
    ...treeFixtures(),
    ['mixed-400', makeTree({ n: 400, mixed: true, seed: 3 })] as const,
  ]) {
    for (const stackLeavesOver of [undefined, 2]) {
      const out = await layoutDoc(
        doc,
        testSizes(doc),
        stackLeavesOver === undefined ? {} : { stackLeavesOver }
      );
      lines.push(`tree/${name}/${stackLeavesOver} ${JSON.stringify(out)}`);
    }
  }
  for (const file of listFiles(`${CORPUS}/json`, '.json')) {
    const doc = JSON.parse(readText(file)) as DiagramDoc;
    const out = await layoutDoc(doc, testSizes(doc), { routes: 'router' });
    lines.push(
      `router/${file.slice(CORPUS.length + 1)} ${JSON.stringify(out)}`
    );
  }
  const erd = erdWithTen();
  lines.push(
    `arranged/erd-300-and-10 ${JSON.stringify(await layoutDoc(erd, testSizes(erd)))}`
  );
  return lines.join('\n');
}
