/** The reader of PlantUML activity diagrams, loaded on its own. */
import { plantActivityToDoc } from '../activity';
import type { PlantReader } from '../reader';

export const READER: PlantReader = walk => plantActivityToDoc(walk);
