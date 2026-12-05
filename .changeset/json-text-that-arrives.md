---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A document written as JSON text can arrive a little at a time, as a model's reply does, in the viewer and in an editor, the same way Mermaid text does.

**Adds.**

- `fromDocText(text, { streaming })` in a new entry, `@drawsmith/core/json`, with `FromDocTextResult`, `DocTextRead`, `DocTextEmpty`, `DocTextWarning`, `DocTextInvalid` and `FromDocTextOptions`. It reads a Drawsmith document written as JSON text into a valid document through `coerceDoc`, and gives `ok` with the document or `empty`, each with `partial` and `warnings`, as the Mermaid readers do. It never throws. While the text arrives, the last element of `nodes`, `edges` and `groups` and any other field still being written wait until they are whole, so each element arrives once and keeps its id and its fields as the text grows. A line waits for its ends, and a `group` that names a group the text has not reached yet is given once that group arrives. Text that stops being JSON is read up to the last part that was whole, with an `invalid-json` warning that gives the line and column, and text read as complete that ends before the document does is read as far as it is whole, with `unfinished-json`.

**Changes.**

- `Diagram`, `useDiagramScene`, `drawDiagram` and the server entries read a `source` that starts with `{` as a document written as JSON, with `fromDocText`, which they load the first time they meet one. It streams as Mermaid does: with `streaming`, or with no flag while it only grows at its end, each element is drawn once it is whole and each drawing grows from the one on screen. JSON text that stops being JSON is an `error`, as a `doc` that is not JSON is.
- `createStream`, and so `EditorRoot`'s `source`, reads text that starts with `{` as a document written as JSON, with `fromDocText`, loaded the first time a writing needs it. `StreamWarning` gains `DocTextWarning`.
