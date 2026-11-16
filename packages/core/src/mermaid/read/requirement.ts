/* The reader for requirement diagrams: an entry of its own, which
   `loadMermaid` loads once a header names the type. */
import type { RequirementDiagram } from '../../mermaid-parser';
import { parseRequirement } from '../../mermaid-parser/requirement';
import type { MermaidReader } from '../reader';
import { requirementToDoc } from '../requirement';

/** Parses and reads requirement diagrams. */
export const READER: MermaidReader = {
  parse: parseRequirement,
  toDoc: (tree, w) => requirementToDoc(tree as RequirementDiagram, w),
};
