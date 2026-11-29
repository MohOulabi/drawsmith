/**
 * Shared by the PlantUML tests only; nothing in the entry imports this.
 */
import { expect } from 'vitest';

import { coerceDoc } from '../coerce';
import type { ManifestEntry } from '../mermaid/test-helpers';
import { CORPUS, manifest } from '../mermaid/test-helpers';
import type { DiagramDoc } from '../model/types';
import { validateDoc } from '../schema';
import { listFiles, readText } from '../schema/test-files';
import type { FromPlantUMLResult, PlantUMLImported } from './from-plantuml';
import { fromPlantUML } from './from-plantuml';

export { CORPUS };

/** The PlantUML entries of the corpus manifest. */
export function plantumlEntries(): (ManifestEntry & { id?: string })[] {
  return manifest().filter(e => e.format === 'plantuml');
}

/** Every PlantUML file under `corpus/plantuml/<folder>`, as
 *  `[path relative to corpus, text]`. */
export function plantumlFiles(folder: string): [string, string][] {
  return listFiles(`${CORPUS}/plantuml/${folder}`, '.puml').map(f => [
    f.slice(CORPUS.length + 1),
    readText(f),
  ]);
}

/** Asserts the result is a document that is valid as it stands. */
export function expectValidDoc(r: FromPlantUMLResult): DiagramDoc {
  expect(r.status, JSON.stringify(r.warnings.slice(0, 3))).toBe('ok');
  const doc = (r as PlantUMLImported).doc;
  const c = coerceDoc(doc);
  expect(c.notes).toEqual([]);
  expect(c.doc).toEqual(doc);
  const v = validateDoc(doc);
  expect(v.ok, JSON.stringify(v)).toBe(true);
  return doc;
}

/** Reads text that must give a valid document. */
export function readDoc(text: string): {
  doc: DiagramDoc;
  r: PlantUMLImported;
} {
  const r = fromPlantUML(text);
  const doc = expectValidDoc(r);
  return { doc, r: r as PlantUMLImported };
}

/** The codes of a result's warnings. */
export function codes(r: FromPlantUMLResult): string[] {
  return r.warnings.map(w => w.code);
}

/** `@startuml` and `@enduml` round some lines. */
export function uml(body: string): string {
  return `@startuml\n${body}\n@enduml\n`;
}
