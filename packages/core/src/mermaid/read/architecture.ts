/* The reader for architecture diagrams: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { ArchitectureDiagram } from '../../mermaid-parser';
import { parseArchitecture } from '../../mermaid-parser/architecture';
import { architectureToDoc } from '../architecture';
import type { MermaidReader } from '../reader';

/** Parses and reads architecture diagrams. */
export const READER: MermaidReader = {
  parse: parseArchitecture,
  toDoc: (tree, w) => architectureToDoc(tree as ArchitectureDiagram, w),
};
