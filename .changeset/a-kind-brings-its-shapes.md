---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/cli': minor
'@drawsmith/workflow': minor
---

A kind brings its own shapes in `Kind.shapes`. Wherever the kind is given in `kinds` they are drawn, measured, routed to and hit as a host's `shapes` are: in the editor, in `Diagram`, on a server, in `renderDiagram` and its PNG and PDF, and on the command line with `--pack`. A host that gives the kind needs no separate `shapes` for it. When a name is given twice, the host's shape is used, then the first kind's, and the one passed over is said once on the console. `shapesWithKinds(shapes, kinds)` is the joined list, for a host that calls the drawing steps itself. The workflow library's `steps.kind` brings its pack's shapes, and `shapes={steps.pack.shapes}` keeps working.
