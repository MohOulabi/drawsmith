/* The reader for mind maps: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { MindmapDiagram } from '../../mermaid-parser';
import { parseMindmap } from '../../mermaid-parser/mindmap';
import { mindmapToDoc } from '../mindmap';
import type { MermaidReader } from '../reader';

/** Parses and reads mind maps. */
export const READER: MermaidReader = {
  parse: parseMindmap,
  toDoc: (tree, w) => mindmapToDoc(tree as MindmapDiagram, w),
};
