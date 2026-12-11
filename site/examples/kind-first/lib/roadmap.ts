import { type DiagramNode, defineKind, type Kind } from '@drawsmith/core';
import { placed } from '@drawsmith/core/kind-kit';

/** One week of a stage, in the diagram's units. */
const WEEK = 60;

/** How many weeks a stage takes: its `meta.weeks`, at least one. */
function weeksOf(node: DiagramNode): number {
  const weeks = node.meta?.weeks;
  return typeof weeks === 'number' && weeks >= 1 ? Math.round(weeks) : 1;
}

/** A roadmap: its stages in a row, in the order the document lists
 *  them, each as long as its weeks. */
export const roadmap: Kind = defineKind({
  // [!mark name:2] [!note A document of this kind says so in its kind field.]
  name: 'custom:roadmap',
  label: 'Roadmap',
  // [!mark layout:14]
  layout: {
    async run(doc, { sizes }) {
      const size = new Map(sizes.nodes.map(s => [s.id, s]));
      const places: Record<string, { x: number; y: number; w: number }> = {};
      let x = 0;
      for (const node of doc.nodes) {
        if (node.hidden) continue;
        // [!note Never narrower than its name needs.]
        const w = Math.max(weeksOf(node) * WEEK, size.get(node.id)?.w ?? 0);
        places[node.id] = { x, y: 0, w };
        x += w + 12;
      }
      // [!note placed gives the document back with these places on its nodes.]
      return { doc: placed(doc, places) };
    },
  },
  // [!mark editing:3] [!note The layout sets every place, so the editor lays the roadmap out again after each change.]
  editing: {
    byPosition: false,
  },
});
