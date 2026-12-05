---
'@drawsmith/workflow': minor
---

Add `@drawsmith/workflow`, steps for a workflow people draw. A host describes each step type as data and gets back everything an editor and a runner need. No entry needs a DOM or a framework, so the same step types serve an editor, a server and a script.

Adds, in `@drawsmith/workflow`:

- `defineSteps(stepTypes, options)` and its types (`StepType`, `StepTypeMap`, `StepIn`, `StepOut`, `PortsOf`, `Placed`, `StepPorts`, `StepSettings`, `Json`, `StepTypes`, `DefineStepsOptions`, `StepPack`). Each step type becomes a shape, `custom:<type>` or `custom:<namespace>/<type>`, with its ins on the side the flow comes from and its outs on the side it goes to, by `direction`. The result answers `typeOf`, `portsOf`, `settingsOf`, `newStep`, `freePorts` and `labelOf`, and carries `pack` (the shapes and two rules) and `canConnect`, the connection rule, whose every refusal names its reason (`ConnectRefusal`, `RefusalAbout`). An end that names a side is read by which side it is under the step types' direction: the side a step's own ports sit on is its first port with room, the other ports' side is refused, and the two sides across the flow are its first port.
- `hasStart(stepTypes)`, a third rule a host adds, and `runStepRules(doc, rules)`, which runs any list as `runRules` does and keeps the `step` and `port` each finding names (`StepRule`, `StepFinding`, `StepReport`, `StepFindingCode`, `FindingAbout`). It is the one way to run rules for steps: a check method beside `runRules` would be a second.
- `findLoop(doc, from, to, { without, passes })`, the steps on the loop a line would close, for a host's own loop rule.
- `WORKFLOW_LABELS` and `WorkflowLabels`, every word the package says, in English, merged under a host's own key by key.

Adds `@drawsmith/workflow/run`: `runWorkflow(stepTypes, doc, handlers, options)`, which calls a handler for each step and sends the values it returns along the lines that leave by the outs it names, holds a step that names none, queues the calls of one step, resumes a run `from` given steps, and says what happens as events holding ids only (`RunEvent`, `RunEventBase`, `RunEnded`, `RunOutcome`, `FailReason`, `RunOptions`, `RunFrom`, `WorkflowRun`, `StepCall`, `StepHandler`, `StepHandlers`, `StepResult`, `MAX_STEP_RUNS`). `whenAll(handler)` holds a join until every wired in has a value. `eventMarks(event)` turns an event into marks and `RUN_MARKS` (`RunMark`) styles them with line weight and dash alone. The runner is not a workflow engine: nothing is saved, scheduled, retried or timed out, and it checks no rule.

Adds `@drawsmith/workflow/edit`: `deleteAndJoin` and `DELETE_AND_JOIN`, a delete that joins the flow across the steps it takes out where the store's `canConnect` allows it, opted into in `commands` with `needs: ['delete']`.

Adds `@drawsmith/workflow/run.css`, the motion of a line marked `flowing`, still under reduced motion.

The ready-made editor gains the step parts a host copies: `step-card`, `step-inspector`, `next-step`, `run-panel` and `workflow-labels-ar`.
