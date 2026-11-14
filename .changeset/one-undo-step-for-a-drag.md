---
'@drawsmith/react': minor
---

Adds `useUndoStep` (and its type `UndoStep`) to `@drawsmith/react/edit`: one undo step for a control a host builds that changes the document many times in a row, a slider dragged or a number stepped by its arrow keys. It gives the run options that join each change after the first to the step the first made, through the store's `merge`, which `useRunCommand().run`, `useStyle().setStyle` and `store.run` already take; it adds no second way to run a change. A change made after something else changed the document starts a step of its own. The registry's inspector and colour picker use it in place of a helper of their own.
