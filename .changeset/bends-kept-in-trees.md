---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A bend a person sets is offered exactly where it is kept, and kept wherever it is offered.

- Trees and org charts keep a line's bends, the places of its ends along their sides and its label's place, as a plain diagram does: `editingOf(doc).bends` is now true for a document laid out as a tree. Moving, resizing and moving several together keep the bends by the same rule as elsewhere (`keptBends`), with the same words in the status region and the same undo. A line with bends leaves the parent's shared stem and is drawn through them; the other lines are drawn as the tree draws them. Auto layout gives bends and places back and says how many, as it does elsewhere.
- `setWaypoints` (and `moveWaypoint` and `addWaypoint`, which go through it) and `setLabelAt` set nothing in a mind map or a sequence diagram, whose layouts draw every line. Clearing bends and giving a label back still work everywhere.
- The editor offers bend and middle handles only where `editingOf(doc).bends` is true, so no handle sets a bend the next move would drop.
