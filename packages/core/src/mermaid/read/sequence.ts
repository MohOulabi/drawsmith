/* The reader for sequence diagrams: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { SequenceDiagram } from '../../mermaid-parser';
import { parseSequence } from '../../mermaid-parser/sequence';
import type { MermaidReader } from '../reader';
import { sequenceToDoc } from '../sequence';

/** Parses and reads sequence diagrams. */
export const READER: MermaidReader = {
  parse: parseSequence,
  toDoc: (tree, w, streaming) =>
    sequenceToDoc(tree as SequenceDiagram, w, streaming),
};
