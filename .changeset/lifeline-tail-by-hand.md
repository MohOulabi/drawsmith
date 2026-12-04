---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A lifeline in a sequence diagram can be sized by hand. Selected, it shows a square at the end of its tail: drag it down for a longer tail and up for a shorter one. The tail stops at the last thing on its lifeline, where a short bar and the words "Stops at" with that message's words show why. With the grid shown its end takes the nearest grid line, which Cmd (Ctrl elsewhere) turns off. Its header has handles on its sides and bottom: it grows about its middle across and downwards from the top row, and the tail hangs from its new bottom. The resize chord with Down and Up makes the tail longer and shorter, and with Right and Left the header wider and narrower. Each drag is one undo step, "Resized API's tail" or "Resized API". A locked lifeline changes nothing and says so, and `abilities.resize: false` shows no handles.

- `resize` takes `stem`, a lifeline's tail length, or null to give it back to the layout, and `box` is now optional. For a lifeline of a sequence diagram it writes the header's `w` and `h` and the tail's `stem`, never a place. `stem` is now governed by the `resize` ability in `patch`, and a step that set it carries the length as its `value`.
- `sequenceSnap(doc, ask, drawn)` in `@drawsmith/core/edit`, with `TailAsk`, `SequenceDrawn`, `SequenceStop` and `SequenceSnapResult`, says where a tail dragged to a length ends: never above the last thing on its lifeline. The pointer, the keys and the ready-made editor's Tail field all ask it.
- `ResizeHandle.handle` may be `tail`, the gesture target has a `tail` kind, and the overlay has `stop`, the bar where a drag is held, drawn as `drawsmith-stop`.
- The dictionary's `hints` gains `tail(length)` and `stopsAt(name)`, and the `resize` step names a tail when its `value` is set.
