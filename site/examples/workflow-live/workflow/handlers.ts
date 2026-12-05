import type { StepHandlers } from '@drawsmith/workflow/run';
import type { STEP_TYPES } from './step-types';

/** Stands in for the time a real step takes. It ends early when the run
 *  is stopped. */
function work(signal: AbortSignal): Promise<void> {
  return new Promise(done => {
    const timer = setTimeout(done, 800);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      done();
    });
  });
}

export const handlers: StepHandlers<typeof STEP_TYPES> = {
  trigger: ({ initial }) => {
    return { next: initial };
  },
  action: async ({ values, signal }) => {
    await work(signal);
    return { done: values.in };
  },
  // [!mark condition:4]
  condition: async ({ values, settings, signal }) => {
    await work(signal);
    // [!note Your stock service answers here. The stand-in answers as the step is set.]
    return settings.answer === 'no' ? { no: values.in } : { yes: values.in };
  },
  end: async ({ signal }) => {
    await work(signal);
  },
};
