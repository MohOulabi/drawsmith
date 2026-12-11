---
'@drawsmith/workflow': minor
---

A run under way takes a value for a step it holds: `run.arrive({ step, value })` calls the held step with it at once, as a line would, so a page answers a step that waits for a person while a timer or another branch keeps the run going. It says false when the run is over or the step is not held now, and `resumeFrom()` still starts a later run from where an ended one held.
