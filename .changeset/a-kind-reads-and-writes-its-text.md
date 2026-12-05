---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A kind of your own can read and write text of its own. Give it `read(text, { streaming })`, which returns a document of the kind or null for text that is not its own, and `write(doc)`, which returns the text. Reading a text and then a longer text that starts with it gives every element the same id, so text that arrives a little at a time is merged element by element. Paste and the import dialog ask the kinds given after our own copies and JSON and before draw.io, PlantUML and Mermaid, the export dialog offers a kind's `write` for a document of that kind, and `createStream(session, { read: kind.read })` writes a kind's text into an editor as it arrives. `readKindText` and `writeKindText` do the same from code.

An app can step in on what comes in and what goes out. `onImport` is asked about every paste and import once it is read, and `onExport` about every copy, cut and export: each returns the document to use, or `false` to refuse, which changes nothing and says so. Give them to `EditorRoot`, `Canvas`, `createDiagramStore` or the ready-made editor, beside `readOnly`. The ready-made editor's props that open an app's own import and export are now `openImport` and `openExport`.
