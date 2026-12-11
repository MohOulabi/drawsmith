---
'@drawsmith/workflow': minor
---

`runWorkflow` checks every step type the drawing uses before any call, and a run that lacks handlers fails with a message naming every such type and with them as `missing` on its `ended` event. `checkHandlers: false` lets a run start anyway, and a step reached without a handler then fails with `no-handler` where it was held before.
