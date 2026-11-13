/* The reader for class diagrams: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { ClassDiagram } from '../../mermaid-parser';
import { parseClass } from '../../mermaid-parser/class';
import { classToDoc } from '../class';
import type { MermaidReader } from '../reader';

/** Parses and reads class diagrams. */
export const READER: MermaidReader = {
  parse: parseClass,
  toDoc: (tree, w) => classToDoc(tree as ClassDiagram, w),
};
