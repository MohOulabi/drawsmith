---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

The library's sequence diagram is now a kind object, `sequence` in `@drawsmith/core/kinds`, and an editor edits sequence diagrams by it. Give a kind named `sequence` in `kinds` to change it: `defineKind({ extends: sequence, name: 'sequence', ... })` keeps everything you do not name. Its moves are `draw`, `endTo`, `endFrom`, `tail`, `message` and `lifeline`, and `null` takes one out. Layout, drawing, and reading and writing Mermaid and PlantUML stay the library's, so a saved sequence diagram draws the same with no kind given. The sequence commands stay built-in commands. A kind named `sequence` is no longer refused by `kindProblems`.

A kind can now say more, each part optional. A `Move` may name its `cursor`, and its `step` is given how far one press goes as a fifth argument. A `Landing` may give `also`, words said at the drop only and after the name of the step it ran, and `stop.axis`, the axis its stop bar lies across. `Pointer` gains `px`, one screen pixel in the diagram's units, and `grid`, the grid's step where the grid is kept to. `KindContext` gains `after(run)`, the unit's document as it would stand after a run with nothing changed, and `least(node, w)`, the least size a node's words need. A node's box may carry `stem`, the length of a lifeline's tail. `handles` is asked for a selected line too, with the `points` it is drawn through, and a handle's `glyph` may be `square`, drawn and pressed as a resize handle is, or `end`, drawn and pressed as the handle at a line's end is. `editing.order` is given the boxes and lines drawn as a second argument. A locked thing taken by a live move shows where it would have gone and changes nothing.

Removed from `Labels`: `sequenceLocked`, `messageEndMoved`, and `hints.tail`, `hints.stopsAt`, `hints.joined` and `hints.left`. The words are the sequence kind's own, and a host's go under `Labels.kinds.sequence.words` as `locked`, `goesTo`, `comesFrom`, `tailLength`, `stopsAt`, `stopsHere`, `joined`, `joinedOne`, `left` and `leftOne`, each a template with its `{name}` filled in.
