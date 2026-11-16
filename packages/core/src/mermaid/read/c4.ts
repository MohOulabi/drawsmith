/* The reader for C4 diagrams: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { C4Diagram } from '../../mermaid-parser';
import { parseC4 } from '../../mermaid-parser/c4';
import { c4ToDoc } from '../c4';
import type { MermaidReader } from '../reader';

/** Parses and reads C4 diagrams, under all five headers. */
export const READER: MermaidReader = {
  parse: parseC4,
  toDoc: (tree, w) => c4ToDoc(tree as C4Diagram, w),
};
