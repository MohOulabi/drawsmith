/* The reader for kanban boards: an entry of its own, which `loadMermaid`
   loads once a header names the type. */
import type { KanbanDiagram } from '../../mermaid-parser/kanban';
import { parseKanban } from '../../mermaid-parser/kanban';
import { kanbanToDoc } from '../kanban';
import type { MermaidReader } from '../reader';

/** Parses and reads kanban boards. */
export const READER: MermaidReader = {
  parse: parseKanban,
  toDoc: (tree, w) => kanbanToDoc(tree as KanbanDiagram, w),
};
