/**
 * PlantUML text to a Drawsmith document, every type's reader at hand.
 */
import { READER as activity } from './read/activity';
import { READER as boxes } from './read/boxes';
import { READER as classes } from './read/class';
import { READER as er } from './read/er';
import { READER as sequence } from './read/sequence';
import { READER as state } from './read/state';
import { READER as tree } from './read/tree';
import type {
  FromPlantUMLOptions,
  FromPlantUMLResult,
  PlantReader,
  ReaderName,
} from './reader';
import { READER_OF, startPlantUML } from './reader';

export type {
  FromPlantUMLOptions,
  FromPlantUMLResult,
  PlantUMLEmpty,
  PlantUMLImported,
  PlantUMLType,
  PlantUMLUnsupported,
} from './reader';
export { PLANTUML_TYPES } from './reader';

const READERS: Record<ReaderName, PlantReader> = {
  sequence,
  class: classes,
  activity,
  state,
  boxes,
  er,
  tree,
};

/**
 * Reads PlantUML text, bare or inside a chat reply, into a Drawsmith
 * document.
 *
 * - It never throws. A line it does not understand is a warning with its
 *   line and column, and is skipped.
 * - The first `@start...` to `@end...` block is read. Under `@startuml`
 *   the type is told by what the lines say, as PlantUML tells it.
 * - The preprocessor is not run: `!include`, `!define`, `!procedure`,
 *   `!theme` and variables are each a warning, and nothing is fetched.
 * - Whatever PlantUML draws that the document cannot express is a
 *   warning, never dropped silently.
 */
export function fromPlantUML(
  text: string,
  _options: FromPlantUMLOptions = {}
): FromPlantUMLResult {
  const started = startPlantUML(text);
  return started.status === 'started'
    ? started.finish(READERS[READER_OF[started.type]])
    : started;
}
