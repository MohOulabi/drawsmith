/** The reader of PlantUML class diagrams, loaded on its own. */
import { plantClassToDoc } from '../class';
import type { PlantReader } from '../reader';

export const READER: PlantReader = (walk, warnings) =>
  plantClassToDoc(walk, warnings);
