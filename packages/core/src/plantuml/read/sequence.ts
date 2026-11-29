/** The reader of PlantUML sequence diagrams, loaded on its own. */
import type { PlantReader } from '../reader';
import { plantSequenceToDoc } from '../sequence';

export const READER: PlantReader = (walk, warnings) =>
  plantSequenceToDoc(walk, warnings);
