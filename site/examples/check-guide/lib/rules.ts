import type { DiagramDoc, Rule } from '@drawsmith/core';

// [!mark rules:32] [!note Plain functions of the diagram, so the browser and your server run the same file.]
export const RULES: readonly Rule[] = [
  {
    name: 'custom:labelled',
    check: doc =>
      doc.nodes.flatMap((node, i) =>
        node.label
          ? []
          : [
              {
                path: `nodes[${i}]`,
                code: 'no-label',
                message: 'A stage has no name.',
              },
            ]
      ),
  },
  {
    name: 'custom:leads-on',
    // [!note A stage with nothing after it must be an end, drawn as a stadium.]
    check: doc =>
      doc.nodes.flatMap((node, i) =>
        node.shape === 'stadium' || leavesFrom(doc, node.id)
          ? []
          : [
              {
                path: `nodes[${i}]`,
                code: 'dead-end',
                message: `${node.label || node.id} leads nowhere.`,
              },
            ]
      ),
  },
];

function leavesFrom(doc: DiagramDoc, id: string): boolean {
  return doc.edges.some(edge => edge.from === id);
}
