import { defineStepKinds, type StepKindMap } from '@drawsmith/workflow';
import type { StepField } from '@/components/lineweight/workflow/step-inspector';

/** Every step is drawn this size, in canvas units. */
const STEP_SIZE = { w: 216, h: 92 };

/** The fields the settings panel shows for a kind. */
interface KindData {
  fields: readonly StepField[];
}

export const STEP_KINDS = {
  trigger: {
    outs: [{ name: 'next', maxEdges: 1 }],
    // [!mark settings:2] [!note What a new step of this kind starts with. A step keeps its own in its meta.]
    settings: { source: 'Shop' },
    data: { fields: [{ key: 'source', type: 'text' }] },
    shape: { size: STEP_SIZE, standIn: 'stadium' },
  },
  action: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'done', maxEdges: 1 }],
    settings: { service: 'Payments', task: 'Charge the card' },
    data: {
      fields: [
        { key: 'service', type: 'text' },
        { key: 'task', type: 'text' },
      ],
    },
    shape: { size: STEP_SIZE },
  },
  // [!mark condition:15]
  condition: {
    ins: [{ name: 'in' }],
    outs: [
      { name: 'yes', maxEdges: 1, at: 0.42 }, // [!note Where each out sits down the side, beside its name on the card.]
      { name: 'no', maxEdges: 1, at: 0.72 },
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
} as const satisfies StepKindMap & Record<string, { data: KindData }>;

export type StepKindName = keyof typeof STEP_KINDS;

export const kinds = defineStepKinds(STEP_KINDS, {
  labels: {
    kinds: {
      trigger: 'Trigger',
      action: 'Action',
      condition: 'Condition',
      end: 'End',
    },
  },
});
