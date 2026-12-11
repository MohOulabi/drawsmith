---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Adds `onResize` to the editor's policy, beside `onMove` and given in the same places: `createDiagramStore`, `createEditor`, `EditorRoot`, `Canvas` and the ready-made editor. It is asked about every resize of nodes and frames a person makes, on each frame of a drag of a resize handle, each press of a key that sizes, and each `resize`, `resizeBy`, `matchSize` and `resizeSelection` run through the store (the inspector's width and height among them), after the editor's own snapping and least sizes. It is told the ids, the box each had where the resize started and the box each would have (`ResizeQuestion`), and answers a box for each or `false` to refuse, so a host can hold a least or most size, a fixed aspect or sizes in whole steps of its own. While a handle is held the outline shows the size kept. A refused drag stays at the last size allowed, and a refused drag or key says so once in the editor's status region. A function that throws leaves the editor's own sizes, with one warning. Layout, frames fitted round what they hold and the sizes a diagram gives its own parts are not asked. With none given nothing changes.
