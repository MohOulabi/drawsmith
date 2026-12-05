---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

Shift no longer holds a sequence message or a lifeline's tail still while it is dragged further across than down. Shift keeps a drag to one axis, and these two only ever go up and down, so the lock could stop them where the pointer strayed sideways. They now follow the pointer up and down with Shift as without it, as they did before the sequence diagram became a kind. A lifeline still keeps to one axis with Shift.

**Adds.** `Move.oneAxis`: false for a move of any kind that Shift does not keep to one axis. Absent or true, Shift keeps `Pointer.by` to one axis as before.
