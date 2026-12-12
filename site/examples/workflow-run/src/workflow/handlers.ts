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

// [!mark handlers:12] [!note One handler for each type. A type with no handler stops the run before it starts.]
export const handlers: StepHandlers<typeof STEP_TYPES> = {
  trigger: ({ initial }) => {
    // [!note What a handler returns names the out the run leaves by, and the value it carries.]
    return { next: initial };
  },
  action: async ({ values, signal }) => {
    // [!note Your payment service is called here.]
    await work(signal);
    return { done: values.in };
  },
  end: async ({ signal }) => {
    // [!note An end has no outs, so it returns nothing.]
    await work(signal);
  },
};
