/* The reader for ER diagrams: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { ErDiagram } from '../../mermaid-parser';
import { parseEr } from '../../mermaid-parser/er';
import { erToDoc } from '../er';
import type { MermaidReader } from '../reader';

/** Parses and reads ER diagrams. */
export const READER: MermaidReader = {
  parse: parseEr,
  toDoc: (tree, w) => erToDoc(tree as ErDiagram, w),
};
