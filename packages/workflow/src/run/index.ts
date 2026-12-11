/* @drawsmith/workflow/run: the runner, and a run shown on the drawing as
   marks. It reaches the step types through the main entry by the package's
   name, and needs no DOM, so a run happens alike in a page, in Node and in
   Bun. Its stylesheet is `@drawsmith/workflow/run.css`. */

export { eventMarks, RUN_MARKS, type RunMark, runMarks } from './marks';
export {
  type FailReason,
  MAX_STEP_RUNS,
  missingHandlers,
  type RunEnded,
  type RunEvent,
  type RunEventBase,
  type RunFrom,
  type RunOptions,
  type RunOutcome,
  runWorkflow,
  type StepCall,
  type StepHandler,
  type StepHandlers,
  type StepResult,
  type WorkflowRun,
  whenAll,
} from './runner';
