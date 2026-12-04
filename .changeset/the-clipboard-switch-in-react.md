---
'@drawsmith/dom': patch
'@drawsmith/react': minor
---

`EditorRoot` and `Canvas` take `clipboard`, as `createEditor` does: false turns the built-in copy, cut and paste off, for an app that attaches a clipboard of its own in `extensions`. It is one of the options every editor takes, so a root gives it to the canvases inside, and it is read when the editor starts.
