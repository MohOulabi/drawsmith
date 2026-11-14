---
'@drawsmith/core': minor
---

Adds `editingOf(doc)` to `@drawsmith/core/edit`, the one answer to how a document is edited, as a `DocEditing`: `byPosition` (whether the places a person gives nodes are written and drawn), `model` (an `EditingModel`: `'mindmap'`, `'sequence'` or a host layout's `custom:<name>` whose own commands and keys apply, or null for a plain diagram) and `bends` (whether a line's bends and label place can be set). `placesByPosition(doc)` answers from it, and the commands that add at a point, tidy, resize together and keep bends ask it.
