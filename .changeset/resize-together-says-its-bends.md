---
'@drawsmith/core': patch
'@drawsmith/react': patch
---

Resizing several things together now counts the bends it takes off lines, as moving and resizing one thing do: a `resizeSelection` step's `StepName` carries `bends` and `lines`, and the editor says once in its status region how many bends it took off ("1 bend removed from a line"). The commands that take bends off are one list, `BEND_COMMANDS` (`@internal`), read by the store and the session, and the ops that write kept bends come from one routine, `bendChangeOps` (`@internal`), which the session also uses after the layout keeper makes room.
