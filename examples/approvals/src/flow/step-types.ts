// The approval flow's eight step types, as data for `defineSteps`, kept
// under the namespace `approvals`: their shapes are
// `custom:approvals/<type>`, the flow is a document of the kind
// `custom:workflow/approvals`, and its rules are named under it. Lines
// carry one of three types, so a line can only go where its value is
// taken: a `request` to the steps that work on one, a `decision` and a
// budget `check` into the join that waits for both, and a decision or a
// request into the record.

import type { DiagramNode } from '@drawsmith/core';
import {
  defineSteps,
  type StepType,
  type StepTypes,
  type WorkflowLabels,
} from '@drawsmith/workflow';
import type { StepField } from '@/components/workflow/step-inspector';
import type { StepTypeName } from './words';

/** Every step is drawn this size, in canvas units. */
export const STEP_SIZE = { w: 144, h: 64 } as const;
/** How every step is drawn: core's rectangle, at that size, as a card
 *  with the type's icon before the step's name. */
const SHAPE = { size: STEP_SIZE };

/** What the page keeps about each type: the fields its inspector shows. */
interface StepData {
  fields: readonly StepField[];
}

/** The types as data. */
const APPROVAL_STEP_TYPES = {
  // Where the flow starts: one request, with who asks, for how much and
  // what for.
  request: {
    outs: [{ name: 'out', type: 'request', maxEdges: 1 }],
    settings: { who: 'Huda', amount: 2400, what: 'a laptop' },
    shape: SHAPE,
    icon: 'file',
    data: {
      fields: [
        { key: 'who', type: 'text' },
        { key: 'amount', type: 'number', min: 0, max: 1_000_000 },
        { key: 'what', type: 'text' },
      ],
    },
  },
  // The rule: a request under the limit goes one way, one at or over it
  // the other. Both ways must lead somewhere.
  route: {
    ins: [{ name: 'in', accepts: 'request', maxEdges: 1 }],
    outs: [
      // Under the limit leaves level with the middle, so its line runs
      // straight along the top to the record; over leaves lower, towards
      // the branches below.
      { name: 'under', type: 'request', maxEdges: 1, required: true, at: 0.5 },
      { name: 'over', type: 'request', maxEdges: 1, required: true, at: 0.82 },
    ],
    settings: { limit: 1000 },
    shape: SHAPE,
    icon: 'flow:route',
    data: {
      fields: [{ key: 'limit', type: 'number', min: 0, max: 1_000_000 }],
    },
  },
  // Sends the request along every line that leaves it, at once.
  parallel: {
    ins: [{ name: 'in', accepts: 'request', maxEdges: 1 }],
    outs: [{ name: 'branches', type: 'request', required: true }],
    shape: SHAPE,
    icon: 'flow:split',
    data: { fields: [] },
  },
  // Waits for a person: the run holds here until the page answers.
  approve: {
    ins: [{ name: 'in', accepts: 'request', maxEdges: 1 }],
    outs: [{ name: 'decision', type: 'decision', maxEdges: 1, required: true }],
    settings: { approver: 'Omar' },
    shape: SHAPE,
    icon: 'user',
    data: { fields: [{ key: 'approver', type: 'text' }] },
  },
  // Looks the amount up against what is left in the budget.
  check: {
    ins: [{ name: 'in', accepts: 'request', maxEdges: 1 }],
    outs: [{ name: 'result', type: 'check', maxEdges: 1 }],
    settings: { budget: 5000 },
    shape: SHAPE,
    icon: 'shield',
    data: {
      fields: [{ key: 'budget', type: 'number', min: 0, max: 1_000_000 }],
    },
  },
  // Waits on a timer, then reminds the approver if nobody has answered.
  reminder: {
    ins: [{ name: 'in', accepts: 'request', maxEdges: 1 }],
    settings: { seconds: 2, to: 'Omar' },
    shape: SHAPE,
    icon: 'clock',
    data: {
      fields: [
        { key: 'seconds', type: 'number', min: 0, max: 60 },
        { key: 'to', type: 'text' },
      ],
    },
  },
  // Holds until both a decision and a budget check have reached it.
  join: {
    ins: [
      { name: 'decision', accepts: 'decision', maxEdges: 1, required: true },
      { name: 'check', accepts: 'check', maxEdges: 1, required: true },
    ],
    outs: [{ name: 'out', type: 'decision', maxEdges: 1 }],
    shape: SHAPE,
    icon: 'flow:join',
    data: { fields: [] },
  },
  // Writes the result down: a decision, or a request small enough to
  // need none.
  record: {
    ins: [{ name: 'in', accepts: ['decision', 'request'] }],
    settings: { ledger: 'Expenses' },
    shape: SHAPE,
    icon: 'database',
    data: { fields: [{ key: 'ledger', type: 'text' }] },
  },
} as const satisfies Record<StepTypeName, StepType & { data: StepData }>;

export type ApprovalTypes = typeof APPROVAL_STEP_TYPES;
export type ApprovalStepTypes = StepTypes<ApprovalTypes>;

/** The namespace the shapes, the kind and the rules are kept under. */
export const NAMESPACE = 'approvals';
/** The name of the flow's kind, which its documents carry. */
export const KIND = `custom:workflow/${NAMESPACE}`;

/**
 * The types for a page in one language, made once for it. Lines arrive on
 * the side the words start from and leave from the other, so an Arabic
 * flow runs from the right.
 */
export function approvalStepTypes(
  rtl: boolean,
  labels: Partial<WorkflowLabels>
): ApprovalStepTypes {
  return defineSteps(APPROVAL_STEP_TYPES, {
    namespace: NAMESPACE,
    direction: rtl ? 'RL' : 'LR',
    labels,
  });
}

/** A type's fields, for the inspector. */
export function fieldsOf(
  stepTypes: ApprovalStepTypes,
  stepType: string
): readonly StepField[] {
  return stepTypes.byName[stepType as StepTypeName]?.data.fields ?? [];
}

/** A step's name as drawn, or its id. */
export function nameOf(node: DiagramNode | undefined, id: string): string {
  return node?.label || id;
}
