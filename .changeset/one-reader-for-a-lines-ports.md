---
'@drawsmith/workflow': minor
---

`stepTypes.lineOf(doc, id)` gives a line with the out it leaves by and the in it arrives at, or null for a line that is not in the flow. A saved line may name its port, a side or nothing, and older files hold all three, so this and `freePorts` are the one way to ask, read as the runner and the rules read it and kept once per document.
