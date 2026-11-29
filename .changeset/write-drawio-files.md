---
'@drawsmith/core': minor
'@drawsmith/cli': minor
---

A document can be written as a draw.io file. Nothing is removed or renamed.

**Adds.**

- `@drawsmith/core/drawio/write`, an entry of its own, so a page that only opens draw.io files never loads it: `toDrawio(doc, options)` gives `{ text, warnings }`, one page of uncompressed XML that draw.io opens as it is, and never throws or rejects. The document is laid out first, as a picture of it is, so every node, frame and line is written where the picture draws it, with the bends of each line and where its labels sit. `ToDrawioOptions` takes the drawing options every consumer takes, `measurer`, and `themeColors` (on unless false), which writes the colours the picture draws for everything the document leaves to the theme, so the file looks in draw.io as the picture does. The same document gives the same bytes every time.
- Shapes, arrowheads and routing are written from the reader's tables turned round (`writeShape`, `writeHead` and `writeRouting` beside the rows in `drawio/tables.ts`), so `fromDrawio(toDrawio(doc).text)` gives the document back, placed, but for what a warning names. Frames and groups are containers with their members inside them, a node with compartments is a class box, a turned node keeps its angle as `rotation`, hidden and locked parts and links are written as draw.io has them, and a host's shape is written as its stand-in.
- `DrawioWriteWarning`, `DrawioWriteWarningCode` and `DRAWIO_WRITE_WARNING_CODES`: `dropped`, `approximate`, `stand-in`, `not-reimported` and `internal-error`, each naming the element it is about.
- `drawsmith convert --to drawio` writes Mermaid files and documents as `.drawio` files, laid out as `render` lays them out, with the shapes given to `run`.

Lineweight's editor in `registry/`: the export dialog offers draw.io (`.drawio`) beside Mermaid, loading the writer only when it is chosen and listing what draw.io will not keep before the download (`EditorLabels.formatDrawio`, English and Arabic).
