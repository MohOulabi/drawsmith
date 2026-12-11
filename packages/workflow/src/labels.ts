import type { WorkflowLabels } from './types';

/** The package's words in English. */
export const WORKFLOW_LABELS: WorkflowLabels = {
  refusals: {
    itself: () => 'A step cannot connect to itself.',
    'into-start': a => `${a.to} starts the flow, so no line goes into it.`,
    'out-of-final': a => `${a.from} is a final step, so no line leaves it.`,
    direction: () => 'A line goes from an out port to an in port.',
    type: a => `${a.toPort} on ${a.to} does not take what ${a.fromPort} gives.`,
    full: a =>
      a.full === 'to'
        ? `${a.toPort} on ${a.to} takes no more lines.`
        : `${a.fromPort} on ${a.from} takes no more lines.`,
    loop: () => 'That line would close a loop.',
  },
  findings: {
    'no-start': () => 'The flow has no start, a step with no ins.',
    unreachable: a => `Nothing reaches ${a.step}.`,
    'port-unconnected': a => `${a.step} has no line at ${a.port}.`,
  },
  stepTypes: {},
  ports: {},
  kind: 'Workflow',
};

/** `labels` over the English words, key by key in each part. */
export function mergeLabels(
  labels: Partial<WorkflowLabels> | undefined
): WorkflowLabels {
  return {
    refusals: { ...WORKFLOW_LABELS.refusals, ...labels?.refusals },
    findings: { ...WORKFLOW_LABELS.findings, ...labels?.findings },
    stepTypes: { ...WORKFLOW_LABELS.stepTypes, ...labels?.stepTypes },
    ports: { ...WORKFLOW_LABELS.ports, ...labels?.ports },
    kind: labels?.kind ?? WORKFLOW_LABELS.kind ?? 'Workflow',
  };
}
