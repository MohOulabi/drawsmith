---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

A flowchart written as Mermaid text that arrives a little at a time is written into an editor while a person edits it.

**Adds.**

- `createStream(session)` in the new entry `@drawsmith/dom/stream`: one writing into an editing session. The host hands it all the text it has each time it has more (`setSource`), then says the text is all there (`end`) or stops it (`stop`). It reads at most once a frame, and never before the picture of the batch before is shown. `getState()` and `subscribe` report `StreamState`: the reader's status (`StreamStatus`), whether it is still open, how it ended (`StreamEnded`), its warnings, what it has added that is still on the canvas, and the element it wrote last.
- What the text wrote and nobody touched follows the text. What a person moved, renamed, restyled or deleted stays as they left it, and a box or line they deleted does not come back. What a person holds (a drag, a field, a pressed element) waits until they let go. A locked element is never changed.
- The writing is one undo step beneath every step the person takes meanwhile, so Undo takes back only theirs; when an undo or a redo changes what was written, the text is merged again.
- A change of the writing's that the canvas refuses is left out with the warning `stream-op-dropped`, and the writing goes on.
- A load, a trip through the history to beneath the writing, or a Mermaid type it cannot read ends it as stopped.
- `@drawsmith/core/stream`, a new internal entry holding the merge, which `createStream` uses.
