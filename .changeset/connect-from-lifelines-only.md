---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

With the connect tool, a press on an activation bar, a note or a fragment of a sequence diagram starts nothing again, as before the sequence diagram became a kind. It had started a line that could land nowhere.

**Adds.** `KindEditing.connectsFrom(ctx, id)`: whether a line may be drawn from a node of a kind. False leaves the press to the editor, which does what it does where the kind connects nothing. Absent, a line may be drawn from every node, as before. The sequence kind draws lines from lifelines only.
