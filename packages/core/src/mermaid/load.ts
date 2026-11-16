/**
 * `@drawsmith/core/mermaid/load`: Mermaid text in, a Drawsmith document
 * out, loading the reader for each type only when a text of that type
 * arrives. The front end here finds the diagram and its header; the reader
 * for the type it names is an entry of its own, loaded by dynamic `import()`
 * once and kept, so a page that draws only flowcharts never loads the
 * others. Servers, build steps and tests use `fromMermaid` from
 * `@drawsmith/core/mermaid`, which holds every reader and needs no waiting.
 */
import { readScanned, scanText } from '../mermaid-parser/front';
import type { FromMermaidOptions, FromMermaidResult } from './from-mermaid';
import type { MermaidReader, ReadType } from './reader';
import { readerNotLoaded, readParsed } from './reader';

export type {
  FromMermaidOptions,
  FromMermaidResult,
  MermaidEmpty,
  MermaidImported,
  MermaidTree,
  MermaidUnsupported,
} from './from-mermaid';
export type {
  ImportWarningCode,
  MermaidWarning,
  MermaidWarningCode,
} from './warnings';

/* Each import names the reader's source file; built, it names the
   published entry, `@drawsmith/core/internal/mermaid/read/<type>` (see
   bunup.config.ts), so the reader stays a file of its own. */
const LOADERS: Record<ReadType, () => Promise<{ READER: MermaidReader }>> = {
  flowchart: () => import('./read/flowchart'),
  sequence: () => import('./read/sequence'),
  architecture: () => import('./read/architecture'),
  class: () => import('./read/class'),
  er: () => import('./read/er'),
  state: () => import('./read/state'),
  mindmap: () => import('./read/mindmap'),
  requirement: () => import('./read/requirement'),
  timeline: () => import('./read/timeline'),
  c4: () => import('./read/c4'),
  journey: () => import('./read/journey'),
  kanban: () => import('./read/kanban'),
};

/** Readers loaded or loading, by type. */
const loaded = new Map<ReadType, Promise<MermaidReader>>();

function isReadType(type: string | undefined): type is ReadType {
  return type !== undefined && type in LOADERS;
}

function loadReader(type: ReadType): Promise<MermaidReader> {
  let reader = loaded.get(type);
  if (!reader) {
    reader = LOADERS[type]().then(m => m.READER);
    loaded.set(type, reader);
    // A reader that failed to load (a dropped connection) is tried again
    // next time rather than failing every later text of its type.
    reader.catch(() => {
      if (loaded.get(type) === reader) loaded.delete(type);
    });
  }
  return reader;
}

/* With no parser, a text gives no tree to turn into a document. */
function noDoc(): never {
  throw new Error('no reader for this type');
}

/**
 * Reads Mermaid text as `fromMermaid` does, with the same result for the
 * same text, loading the reader for the diagram's type on first use. Text
 * with no header, or of a type that is not read, needs no reader and loads
 * none. It never throws or rejects: a reader that cannot be loaded gives
 * `empty` with a `reader-not-loaded` warning, and is tried again next time.
 */
export async function loadMermaid(
  text: string,
  options: FromMermaidOptions = {}
): Promise<FromMermaidResult> {
  const streaming = options.streaming === true;
  const scanned = scanText(text, { streaming });
  const type = scanned.type;
  if (!isReadType(type))
    return readParsed(readScanned(scanned, undefined), noDoc, streaming);
  let reader: MermaidReader;
  try {
    reader = await loadReader(type);
  } catch (error) {
    return readerNotLoaded(type, error);
  }
  return readParsed(
    readScanned(scanned, reader.parse),
    reader.toDoc,
    streaming
  );
}
