/** The reader of PlantUML mind maps and work breakdowns, loaded on its
 *  own. */
import type { PlantReader } from '../reader';
import { plantMindmapToDoc, plantWbsToDoc } from '../tree';

export const READER: PlantReader = (walk, warnings, type) =>
  type === 'wbs' ? plantWbsToDoc(walk) : plantMindmapToDoc(walk, warnings);
