// Problems a workflow has before it runs, as a rule of the host's own
// (`Rule` in @drawsmith/core): no trigger, a step nothing reaches,
// a condition with a branch missing. A rule reports and never repairs; the
// page lists what it finds and selects the step each one names.

import { type DiagramDoc, type Id, type Rule, runRules } from '@drawsmith/core';
import { KIND_INFO, kindOf } from './kinds';

export type ProblemCode = 'no-trigger' | 'unreached' | 'branch-missing';

export interface Problem {
  code: ProblemCode;
  /** The step it is about; absent for the workflow as a whole. */
  step?: Id;
  /** The branch missing, for `branch-missing`. */
  branch?: string;
}

/** The workflow's rules: one, which finds all three problems. */
export const WORKFLOW_RULES: readonly Rule[] = [
  {
    name: 'custom:workflow',
    check: doc => {
      const out = [];
      const triggers = doc.nodes.filter(n => kindOf(n) === 'trigger');
      if (triggers.length === 0)
        out.push({
          path: '',
          code: 'no-trigger',
          message: 'The workflow has no trigger.',
        });
      // What the triggers reach, along the lines.
      const reached = new Set(triggers.map(n => n.id));
      const queue = [...reached];
      while (queue.length) {
        const at = queue.shift() as Id;
        for (const e of doc.edges)
          if (e.from === at && !reached.has(e.to)) {
            reached.add(e.to);
            queue.push(e.to);
          }
      }
      doc.nodes.forEach((n, i) => {
        const kind = kindOf(n);
        if (!kind) return;
        if (triggers.length && !reached.has(n.id))
          out.push({
            path: `nodes[${i}]`,
            code: 'unreached',
            message: `Nothing reaches ${n.label ?? n.id}.`,
          });
        if (kind === 'condition')
          for (const branch of KIND_INFO.condition.outputs)
            if (!doc.edges.some(e => e.from === n.id && e.fromPort === branch))
              out.push({
                path: `nodes[${i}].${branch}`,
                code: 'branch-missing',
                message: `${n.label ?? n.id} has no ${branch} branch.`,
              });
      });
      return out;
    },
  },
];

/** What the rules find in `doc`, read back into steps and branches. */
export function findProblems(doc: DiagramDoc): Problem[] {
  return runRules(doc, WORKFLOW_RULES).map(r => {
    const [, index, branch] = /^nodes\[(\d+)\](?:\.(\w+))?$/.exec(r.path) ?? [];
    const step = index === undefined ? undefined : doc.nodes[Number(index)]?.id;
    return {
      code: r.code as ProblemCode,
      ...(step ? { step } : {}),
      ...(branch ? { branch } : {}),
    };
  });
}
