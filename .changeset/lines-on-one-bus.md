---
'@drawsmith/core': minor
---

Line ends of one kind at one point of a node are drawn as one line until each turns off to its own end: a bus.

**Changes.**

- An arrow's tails, UML triangles and diamonds, and an org chart parent's lines, at one point a document names (the middle of a side with no place, a named port of the shape, or equal places on one side), with one dash and one stroke width, now leave that point as one line: a lead as long as the end's run, a bar square to it, and each line turning off the bar to its own end. A member that cannot reach the bar turns at its own depth, a spacing from it. Arrowheads that arrive, cardinality marks, bars, crosses, lollipops, and lines with no head at either end outside an org chart are spread about the middle of their side as before. An end label at the end, bends set by hand, a hidden line, a message, a self-loop or an end on a group keep an end off a bus, and so do two lines to the same far node. Colour is not read.
- Straight and curved lines on a named side are placed as the router places its own ends: the ends of a bus at one point, the others spread about the middle. They all sat at the middle before.
- A line whose two ends are each alone on facing named sides, with middles out of line by less than twice the corner radius, is drawn straight, each end giving way by half (a lone end facing a bus gives way the whole step).
- A fresh layered layout uses the router's routes when a bus exists, as it does for a fixed end. Above 300 edges, where only ELK's routes exist, a bus's ends meet at its point and part as a fan.

Nothing is added to the format or to any geometry record: whether ends ride a bus is worked out from the document each time it is drawn.
