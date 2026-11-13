/* The reader for flowcharts: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { FlowchartDiagram } from '../../mermaid-parser';
import { parseFlowchart } from '../../mermaid-parser/flowchart';
import { flowchartToDoc } from '../flowchart';
import type { MermaidReader } from '../reader';

/** Parses and reads flowcharts. */
export const READER: MermaidReader = {
  parse: parseFlowchart,
  toDoc: (tree, w) => flowchartToDoc(tree as FlowchartDiagram, w),
};
