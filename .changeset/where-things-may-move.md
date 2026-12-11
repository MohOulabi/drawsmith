---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Adds `onMove` to the editor's policy, given where `canConnect` and `readOnly` are: `createDiagramStore`, `createEditor`, `EditorRoot`, `Canvas` and the ready-made editor. It is asked about every move of nodes and groups a person makes, on each frame of a drag, each press of an arrow key and each `moveBy` run through the store, after the editor's own snapping. It is told what moves, the box round it where the move started and where the editor would put it (`MoveQuestion`), and answers the place to use or `false` to refuse. A refused drag stays where it last was allowed. A function that throws leaves the editor's own place, with one warning. With none given nothing changes.
