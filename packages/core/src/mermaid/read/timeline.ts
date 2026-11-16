/* The reader for timelines: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { TimelineDiagram } from '../../mermaid-parser/timeline';
import { parseTimeline } from '../../mermaid-parser/timeline';
import type { MermaidReader } from '../reader';
import { timelineToDoc } from '../timeline';

/** Parses and reads timelines. */
export const READER: MermaidReader = {
  parse: parseTimeline,
  toDoc: (tree, w) => timelineToDoc(tree as TimelineDiagram, w),
};
