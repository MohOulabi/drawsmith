---
'@drawsmith/workflow': patch
---

The registry's run panel holds a question a step puts and goes on with its answer. `createRunner` takes `ask`, the question and answers for a held step, and `answer(step, value)`, which the run still going takes at once or which starts a run from where an ended one held. `RunLog` shows each question with a button per answer, and a handler setup is given `say` and `asking` for lines of its own and the questions waiting. The approvals example runs on it and keeps no run session of its own.
