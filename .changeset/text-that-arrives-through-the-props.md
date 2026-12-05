---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A React editor takes text that arrives as two props, as the viewer does: `source` and `streaming`.

**Adds.**

- `source` and `streaming` on `EditorRoot`, which the registry's editor passes on. `source` is the answer that is arriving: Mermaid text, or a document, each time there is more. It is read only while `streaming` is true and written in as one undo step beneath the person's own while they go on editing. Absent or blank text is nothing new. `streaming` turning false ends the writing as complete, reading its last line too, from that render's value or from the last text read, so a host that clears its text when the answer is done loses nothing. `source={null}` says the answer was stopped or failed: the writing ends where it is and an unfinished last line stays out. After a stop the rest of that answer is ignored until `streaming` has been false in one render, so a host slow to end its request writes nothing more. `@drawsmith/dom/stream` is loaded the first time `streaming` is true, so an editor that never streams loads none of it. The writing goes to the first canvas under the root and waits for one, and a root that leaves the page ends it with nothing called, so React's strict mode writes once.
- `read` on `EditorRoot`: a reader of the host's own for `source`, such as a kind's `read`, as `createStream` takes it.
- `onStreamingEnd(doc, info)`, called once when a writing ends, with `StreamingEndInfo` (`ended`, `status`, `added`, `warnings`), and `onStopStreaming`, called when the action `stopStreaming` ran, before the writing ends, so the host can end its request.
- `useStreaming()` in `@drawsmith/react/edit`: the state of the root's newest writing (`status`, `streaming`, `ended`, `warnings`, `added`, `newest`), with `StreamState`, `StreamStatus`, `StreamEnded`, `StreamWarning` and `StreamOpDropped` passed on as types.
- The action `stopStreaming` (`SessionActionName`), through `useAction`, which stops the open writing. No key is bound to it.
- `Labels.steps.stream`, the step's name ("Writing…" while it is open, "Wrote 14 elements" once it ended), `Labels.actions.stopStreaming` ("Stop writing"), and `Labels.streamStarted`, `streamComplete` and `streamStopped`, the lines a screen reader is told, in English and in the registry's Arabic dictionary.
- In the registry, `WritingBar`: what the writing has added so far and a Stop button, shown at the top of the editor's canvas while a writing is open (`writingBar` on the shell replaces or removes it), with a status region that says the three lines.

**Changes.**

- A controlled `EditorRoot` keeps the documents it reported through `onChange` since it last took a `doc`, up to 32, and a `doc` equal to one of them is the host passing it back late, not a load. Any other is a load as before, a revert to an older document included.
