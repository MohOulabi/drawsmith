---
'@drawsmith/workflow': minor
---

An entry given with `answer: true`, to a live run's `arrive` or in a later run's `from`, is an answer: its handler has `answered` true and the value as `answer`, and the step's `values` keep what reached its ins. A step put back by `resumeFrom()` with what it held has `resumed` true and `answered` false, so a handler tells the two apart without looking at the value.
