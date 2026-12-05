---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A second answer can add to the diagram on the canvas.

**Adds.**

- `extend` on `createStream` and on `EditorRoot`, which the registry's editor passes on. A host passes it when it sent the diagram on the canvas and asked for more. What the answer repeats of what was on the canvas when the writing opened refers to it and is never changed or removed, and only the rest is added, joined to what is there. For `EditorRoot` that canvas is the one when `streaming` turned true, and for `createStream` the one at the call. A box a person adds after that is never taken for a part of the answer. Boxes and frames are matched by their names, lines the text does not name by their two ends in order and their labels (so a return arrow is new), notes by what they are about and their label, and a frame with no name by where its members sit. Its value is `true`, or `{ names }` with the names `toMermaid` gave with the text the host sent (`StreamExtend`). The matching is loaded only for a writing that extends.
- `names` on what `toMermaid` returns (`ToMermaidResult.names`): the name the text gives each id it could not write as it is, such as `node_3` for `node:3`. Absent when every id is written as it is. Pass it as `extend: { names }`, so an answer that writes `node_3` refers to `node:3` and does not add it again.
- `StreamExtendWarning`, among a writing's warnings: `extend-changes-ignored`, with a `count`, when the answer says otherwise of things already on the canvas, which are left as they were, and `extend-not-matched` for a sequence diagram, a mind map, a timeline, a user journey or a kanban board, whose parts are not matched yet, so the answer is added beside.
