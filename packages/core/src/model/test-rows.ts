/* The documents of the corpus that hold rows, for tests only: JSON as
   written, and Mermaid and PlantUML as read. */

import { coerceDoc } from '../coerce/coerce';
import { fromMermaid } from '../mermaid/from-mermaid';
import { fromPlantUML } from '../plantuml/from-plantuml';
import { here, listFiles, readText } from '../schema/test-files';
import type { DiagramDoc } from './types';

const CORPUS = here('../../../../corpus');

/** A corpus document with at least one node that has compartments. */
export interface BoxDoc {
  /** The file, from the corpus folder. */
  name: string;
  doc: DiagramDoc;
}

let known: BoxDoc[] | undefined;

/** Every corpus document that has a node with compartments, in path
 *  order. Read once. */
export function corpusBoxDocs(): BoxDoc[] {
  if (known) return known;
  const out: BoxDoc[] = [];
  const add = (file: string, doc: DiagramDoc | undefined) => {
    if (doc?.nodes.some(n => n.compartments))
      out.push({ name: file.slice(CORPUS.length + 1), doc });
  };
  for (const dir of ['json', 'stress'])
    for (const file of listFiles(`${CORPUS}/${dir}`, '.json'))
      add(file, coerceDoc(JSON.parse(readText(file))).doc);
  for (const dir of ['mermaid', 'stress'])
    for (const file of listFiles(`${CORPUS}/${dir}`, '.mmd')) {
      const r = fromMermaid(readText(file));
      add(file, r.status === 'ok' ? r.doc : undefined);
    }
  for (const file of listFiles(`${CORPUS}/plantuml`, '.puml')) {
    const r = fromPlantUML(readText(file));
    add(file, r.status === 'ok' ? r.doc : undefined);
  }
  known = out;
  return out;
}
