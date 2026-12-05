---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/workflow': minor
---

A workflow is a diagram kind. `defineSteps` gives `steps.kind`, named `custom:workflow`, which an editor takes in `kinds` like any other kind and a host starts from with `extends`. It offers each step type as a node, runs the two rules under the names they already had, and asks the types' connection rule. `joinedDelete` from `@drawsmith/workflow/edit` is the delete that keeps the flow joined as the kind's own delete, so every key, menu row and cut that deletes inside a workflow joins the flow. Any kind may now say which lines may join its things with `canConnect`, asked after the editor's own, and `connectRuleOf` in `@drawsmith/core/edit` gives the two as one rule.
