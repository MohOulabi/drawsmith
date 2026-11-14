import { type DiagramDoc, type Rule, runRules } from '@drawsmith/core';

// A rule of your own: every node must have a label. A rule reports and
// never repairs, each finding with a path, a code and a sentence.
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
                message: `${node.id} has no label.`,
              },
            ]
      ),
  },
];

export function findings(doc: DiagramDoc) {
  return runRules(doc, RULES);
}
