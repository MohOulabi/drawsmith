/** The reader of PlantUML component, deployment and use case diagrams,
 *  loaded on its own. */
import { plantBoxesToDoc } from '../boxes';
import type { PlantReader } from '../reader';

export const READER: PlantReader = (walk, _warnings, type) =>
  plantBoxesToDoc(
    walk,
    type === 'deployment' || type === 'usecase' ? type : 'component'
  );
