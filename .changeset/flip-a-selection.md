---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

The `flip` command mirrors the selection left to right (`axis: 'h'`) or top to bottom (`axis: 'v'`) as one picture and one undo step. A single node stays where it is and is drawn mirrored. Several nodes swap places about the middle of the box round them, each turn negated and each flip given or taken away, with the bends and label sides of the lines between them mirrored. Ends on frames, bars and nodes that show nothing mirrored swap sides so the picture stays a true mirror, and running it twice gives the document back. It is governed by the `rotate` switch and has no default keys. The editor's words name it Flip and its steps Flipped.

The store holds the host's own `shapes` beside its layouts and kinds (`createDiagramStore({ shapes })`, `setLayouts`, `StoreState.shapes`, a command's `ctx.shapes`), written by the editor wherever it writes its kinds, so a command can read a shape's definition. `flip` reads it, and a shape that says `flips: false` is moved with the picture and never flagged.
