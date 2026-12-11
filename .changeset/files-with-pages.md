---
'@drawsmith/core': minor
---

A file can hold several pages, as draw.io has tabs, each page a whole document. `@drawsmith/core/file` reads any JSON into such a file with `coerceFile`, adds, renames, moves, copies and removes pages, and writes and reads links from one page to another as `#page=<id>`. `validateFile` checks one strictly, and its JSON Schema is `@drawsmith/core/file.schema.json`. `fromDrawioFile` reads every page of a draw.io file with the links between them, and `toDrawio` writes a file of pages back as one draw.io page for each. A document alone is written byte for byte as before.
