/* The reader for state diagrams: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { StateDiagram } from '../../mermaid-parser';
import { parseState } from '../../mermaid-parser/state';
import type { MermaidReader } from '../reader';
import { stateToDoc } from '../state';

/** Parses and reads state diagrams. */
export const READER: MermaidReader = {
  parse: parseState,
  toDoc: (tree, w) => stateToDoc(tree as StateDiagram, w),
};
