---
'@drawsmith/workflow': minor
---

`StepHandlers` asks for a handler for every step kind where the kinds are known to the type system, as `defineStepKinds` gives them, so a missing or misnamed handler is a type error before anything runs. Where the kinds are known only at run time it takes any set as before. `missingHandlers(kinds, doc, handlers)` from `@drawsmith/workflow/run` names each kind a document uses that has no handler, for a host to check before it starts a run.
