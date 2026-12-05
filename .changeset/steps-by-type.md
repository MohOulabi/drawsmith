---
'@drawsmith/workflow': minor
---

A workflow's sorts of step are step types, since a kind is a diagram's own. `defineSteps(stepTypes, options)` makes them ready and gives back `StepTypes`, whose `typeOf(node)` names a step's type. A step type is a `StepType` in a `StepTypeMap`, the options are `DefineStepsOptions`, and each type's words are in `labels.stepTypes`. A run's calls and events name the step's type in `stepType`.
