---
'@drawsmith/core': minor
'@drawsmith/cli': minor
---

Adds the `shape-not-drawn` warning. A node whose shape is `custom:<name>` was drawn as a plain rectangle wherever no definition for that name was given, and nothing said why. `measure` now gives one note for each such name, with the nodes that use it, and it reaches `renderDiagram`'s warnings, the viewer, the editing session and the command line's problems as `icon-not-drawn` does. The node is still drawn as the rectangle.
