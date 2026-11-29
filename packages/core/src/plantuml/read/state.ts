/** The reader of PlantUML state diagrams, loaded on its own. */
import type { PlantReader } from '../reader';
import { plantStateToDoc } from '../state';

export const READER: PlantReader = (walk, warnings) =>
  plantStateToDoc(walk, warnings);
