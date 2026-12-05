---
'@drawsmith/workflow': minor
---

`StepHandlers` asks for a handler for every step type where the step types are known to the type system, as `defineSteps` gives them, so a missing or misnamed handler is a type error before anything runs. Where the step types are known only at run time it takes any set as before. `missingHandlers(stepTypes, doc, handlers)` from `@drawsmith/workflow/run` names each step type a document uses that has no handler, for a host to check before it starts a run.
