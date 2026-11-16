/* The reader for user journeys: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { JourneyDiagram } from '../../mermaid-parser/journey';
import { parseJourney } from '../../mermaid-parser/journey';
import { journeyToDoc } from '../journey';
import type { MermaidReader } from '../reader';

/** Parses and reads user journeys. */
export const READER: MermaidReader = {
  parse: parseJourney,
  toDoc: (tree, w) => journeyToDoc(tree as JourneyDiagram, w),
};
