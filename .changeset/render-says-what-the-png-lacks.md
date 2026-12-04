---
'@drawsmith/cli': patch
---

`render --to png` and `--to pdf` print what the PNG renderer and the PDF writer say about a drawing: `glyph-missing` for characters drawn as empty boxes, `font-unreadable` for a font that could not be read, and the PDF's `font-variable`. They are warnings like the command's others, in the lines, the `--json` report and GitHub annotations, and each is said once for a file drawn in several colour modes.
