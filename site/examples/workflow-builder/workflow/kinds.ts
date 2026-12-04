import { defineStepKinds, type StepKindMap } from '@drawsmith/workflow';

/** Every step is drawn this size, in canvas units. */
const STEP_SIZE = { w: 216, h: 92 };

// [!mark kinds:15]
export const STEP_KINDS = {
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
} as const satisfies StepKindMap;

// [!mark define:3]
export const kinds = defineStepKinds(STEP_KINDS, {
  labels: { kinds: { trigger: 'Trigger', action: 'Action', end: 'End' } },
});
