/** The reader of PlantUML entity relationship diagrams, loaded on its
 *  own. */
import { plantErToDoc } from '../er';
import type { PlantReader } from '../reader';

export const READER: PlantReader = (walk, warnings) =>
  plantErToDoc(walk, warnings);
