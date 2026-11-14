---
'@drawsmith/cli': minor
---

`drawsmith convert` reads draw.io files.

- `.drawio`, `.drawio.xml` and `.xml` files, and standard input that starts with `<` (or draw.io's clipboard text), are read with `fromDrawio`: `--to json` writes the first page as a document, `--to mermaid` writes it as Mermaid through the document. Every warning names the cell it is about.
- New problem codes: `not-drawio`, for XML that is not a draw.io diagram, and `convert-first`, which `render`, `check` and `layout` give for a draw.io file.
