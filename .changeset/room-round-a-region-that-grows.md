---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

`makeRoom` makes room round a mind map, a sequence diagram or a stack on a free canvas that grows, as it does below a node that grows taller.

**Changes.**

- When a person's edit makes a region or an outermost stack larger (a topic, a participant, a message or a card added, a label inside it grown), the shapes on each side it grew on move away by as much as that side grew, each keeping its gap, in a chain. A side that did not grow pushes nothing, and two regions side by side push each other as boxes. The region stays where it was put: a mind map keeps its root and grows round it, a sequence diagram and a stack keep their top left corner. Moving a region, a host's edit, undo, redo and a load make no room. A node that grows still pushes only down.
- `RoomMove.by` is now a `Point`, how far right and down the element moves, where it was a number of units down.
- `RoomStretch` now gives how far each side of a frame goes out, as `top`, `right`, `bottom` and `left`, where it had `by`, how much taller.
