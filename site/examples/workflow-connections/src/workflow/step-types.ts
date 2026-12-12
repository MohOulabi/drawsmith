import { defineSteps, hasStart, type StepTypeMap } from '@drawsmith/workflow';
import type { StepField } from '@/components/lineweight/workflow/step-inspector';

/** Every step is drawn this size, in canvas units. */
const STEP_SIZE = { w: 216, h: 92 };

/** The fields the settings panel shows for a type. */
interface StepTypeData {
  fields: readonly StepField[];
}

export const STEP_TYPES = {
  trigger: {
    outs: [{ name: 'next', maxEdges: 1, type: 'order' }], // [!code highlight]
    settings: { source: 'Shop' },
    data: { fields: [{ key: 'source', type: 'text' }] },
    shape: { size: STEP_SIZE, standIn: 'stadium' },
  },
  action: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'done', maxEdges: 1, type: 'paid' }], // [!note What leaves an action is a paid order.] [!code highlight]
    settings: { service: 'Payments', task: 'Charge the card' },
    data: {
      fields: [
        { key: 'service', type: 'text' },
        { key: 'task', type: 'text' },
      ],
    },
    shape: { size: STEP_SIZE },
  },
  // [!mark condition:6]
  condition: {
    ins: [{ name: 'in', accepts: 'order' }], // [!note A stock check takes an order, so a paid order cannot go back into one.]
    outs: [
      { name: 'yes', maxEdges: 1, required: true, at: 0.42 }, // [!note A required out with no line is a problem the rules find.]
      { name: 'no', maxEdges: 1, required: true, at: 0.72 },
    ],
    settings: { question: 'Is it in stock?', answer: 'yes' },
    data: {
      fields: [
        { key: 'question', type: 'text' },
        { key: 'answer', type: 'choice', choices: ['yes', 'no'] },
      ],
    },
    shape: { size: STEP_SIZE, standIn: 'diamond' },
  },
  end: {
    ins: [{ name: 'in' }],
    data: { fields: [] },
    shape: { size: STEP_SIZE, standIn: 'stadium' },
  },
} as const satisfies StepTypeMap & Record<string, { data: StepTypeData }>;

export type StepTypeName = keyof typeof STEP_TYPES;

export const stepTypes = defineSteps(STEP_TYPES, {
  labels: {
    stepTypes: {
      trigger: 'Trigger',
      action: 'Action',
      condition: 'Condition',
      end: 'End',
    },
  },
});

// [!mark rules] [!note The types' own rules, and one that finds a workflow with no trigger.]
export const RULES = [...stepTypes.pack.rules, hasStart(stepTypes)];
