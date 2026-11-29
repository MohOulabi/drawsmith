/**
 * `@drawsmith/core/plantuml/load`: PlantUML text in, a Drawsmith document
 * out, loading the reader for each type only when a text of that type
 * arrives. The front end here finds the diagram and tells its type; the
 * reader for the type is an entry of its own, loaded by dynamic `import()`
 * once and kept, so a page pasted a sequence diagram never loads the
 * class reader. Servers, the command line and tests use `fromPlantUML`
 * from `@drawsmith/core/plantuml`, which holds every reader.
 */
import type {
  FromPlantUMLOptions,
  FromPlantUMLResult,
  PlantReader,
  ReaderName,
} from './reader';
import { READER_OF, readerNotLoaded, startPlantUML } from './reader';

export type {
  FromPlantUMLOptions,
  FromPlantUMLResult,
  PlantUMLEmpty,
  PlantUMLImported,
  PlantUMLType,
  PlantUMLUnsupported,
} from './reader';
export type { PlantUMLWarning, PlantUMLWarningCode } from './warnings';

/* Each import names the reader's source file; built, it names the
   published entry, `@drawsmith/core/internal/plantuml/read/<name>` (see
   bunup.config.ts), so the reader stays a file of its own. */
const LOADERS: Record<ReaderName, () => Promise<{ READER: PlantReader }>> = {
  sequence: () => import('./read/sequence'),
  class: () => import('./read/class'),
  activity: () => import('./read/activity'),
  state: () => import('./read/state'),
  boxes: () => import('./read/boxes'),
  er: () => import('./read/er'),
  tree: () => import('./read/tree'),
};

/** Readers loaded or loading, by name. */
const loaded = new Map<ReaderName, Promise<PlantReader>>();

function loadReader(name: ReaderName): Promise<PlantReader> {
  let reader = loaded.get(name);
  if (!reader) {
    reader = LOADERS[name]().then(m => m.READER);
    loaded.set(name, reader);
    // A reader that failed to load is tried again next time.
    reader.catch(() => {
      if (loaded.get(name) === reader) loaded.delete(name);
    });
  }
  return reader;
}

/**
 * Reads PlantUML text as `fromPlantUML` does, with the same result for the
 * same text, loading the reader for the diagram's type on first use. Text
 * with no diagram, or of a type that is not read, loads nothing. It never
 * throws or rejects: a reader that cannot be loaded gives `empty` with a
 * `reader-not-loaded` warning, and is tried again next time.
 */
export async function loadPlantUML(
  text: string,
  _options: FromPlantUMLOptions = {}
): Promise<FromPlantUMLResult> {
  const started = startPlantUML(text);
  if (started.status !== 'started') return started;
  let reader: PlantReader;
  try {
    reader = await loadReader(READER_OF[started.type]);
  } catch (error) {
    return readerNotLoaded(started.type, error);
  }
  return started.finish(reader);
}
