import { defineSteps, type StepTypeMap } from '@drawsmith/workflow';

/** Every step is drawn this size, in canvas units. */
const STEP_SIZE = { w: 216, h: 92 };

// [!mark types:15]
export const STEP_TYPES = {
  trigger: {
    outs: [{ name: 'next', maxEdges: 1 }], // [!note No ins, so a trigger starts the flow.]
    shape: { size: STEP_SIZE, standIn: 'stadium' },
  },
  action: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'done', maxEdges: 1 }], // [!note At most one line leaves by done.]
    shape: { size: STEP_SIZE },
  },
  end: {
    ins: [{ name: 'in' }], // [!note No outs, so an end finishes the flow.]
    shape: { size: STEP_SIZE, standIn: 'stadium' },
  },
} as const satisfies StepTypeMap;

// [!mark define:3]
export const stepTypes = defineSteps(STEP_TYPES, {
  labels: { stepTypes: { trigger: 'Trigger', action: 'Action', end: 'End' } },
});
