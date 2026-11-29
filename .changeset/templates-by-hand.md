---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Diagrams started from a template can now be built on by hand in the way each kind is made.

Adds: `lanesOf`, `LaneSet`, `moveLane` and `MoveLaneArgs`, for swimlanes, which are frames placed edge to edge in line with each other. `frameSelection` with one lane selected adds an empty lane after it, `duplicate` on one lane copies it with its steps as the next lane, deleting a lane closes the gap it leaves, and `moveLane` moves a lane among its lanes, each lane carrying its steps. In the editor a lane dragged by its title moves among the lanes, and its context menu has Add lane, Move lane earlier and Move lane later.

Adds: `DeleteArgs`, with `children`. Deleting a node in the middle of a tree, such as a manager in an org chart, now hangs its children under its own parent in its place. `children: 'roots'` leaves them roots of their own, as before.

A connected copy keeps the kind of the node it comes from: a table or a class with its compartments and no rows, a C4 element with its type, a device with its icon. In a tree placed by position a connection point adds what the tree is made of: a new stage of a user journey with its touchpoint card, a new period of a timeline with its first event, the next event on the same dashed line, a report in an org chart on a line like the chart's. `addSibling` on a root where roots stand side by side adds a root after it built the same way, and `moveSibling` in a placed tree swaps the two places on the canvas. `addChild`, `addSibling`, `frameSelection`, `duplicate` and `deleteElements` take the drawn `boxes`, as the editor gives them.

With one message selected, Left and Right move the end with its arrowhead to the next lifeline, and Shift with Left or Right moves the end it starts from. Labels gain `messageEndMoved`, and `moveLane` among the commands and steps, said in English and Arabic.
