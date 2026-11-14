---
'@drawsmith/core': minor
---

draw.io (diagrams.net) files open as documents.

**Adds.**

- `@drawsmith/core/drawio`, an entry of its own that a page loads only when it opens such a file, with `fromDrawio(text, { page })`: a `.drawio` file, compressed or not, one page of one, or draw.io's clipboard text, read into a document with every node placed as the page had it. It gives `ok` with the document, its `warnings`, the `page` read and every one of the file's `pages`; `unsupported` naming the XML's first element (a shape library, another program's file); or `empty` (`empty`, `not-drawio`). It never throws or rejects, and reads in linear time. It answers with a promise because a compressed page is inflated with the platform's `DecompressionStream`; there is no second, synchronous form.
- Its types: `DrawioOptions`, `DrawioResult`, `DrawioImported`, `DrawioUnsupported`, `DrawioEmpty`, `DrawioPage`, `DrawioWarning` (a stable `code`, a `severity`, a `message` and the `id` of the cell it is about) and `DrawioWarningCode` with `DRAWIO_WARNING_CODES`.
- Vertices become nodes in the nearest built-in shape, containers and swimlanes frames, draw.io's groups groups that are not drawn, class and entity boxes (a stack of rows, or a table) nodes with compartments, and lines lines with their labels along them, heads, dash, routing, bends and fixed connection points as a side and a place along it. Style, HTML labels, layers and pages are carried as far as the document holds them, each loss a warning.
