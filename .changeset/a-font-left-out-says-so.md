---
'@drawsmith/export': patch
---

A font given to a PNG that cannot be drawn with now says so. In `@drawsmith/export/node`, a `fallbackFonts` path that cannot be read, or a file or bytes that are not a TrueType, OpenType or WOFF font, was passed over without a word and the PNG came out in the bundled fonts. Now each font is read before drawing, and one that cannot be is left out with the warning `font-unreadable`, whose message names the path (or `fallbackFonts[i]` for bytes). A font set's files are checked the same way. The PNG is drawn with the other fonts, as before.

`renderPng` now gives `warnings` beside `png`, `width` and `height`, and `renderDiagramPng` puts the PNG's warnings after `renderDiagram`'s. Each is a `PngWarning`, exported from both entries: `from: 'png'`, a stable `code` and a `message`. In `@drawsmith/export/wasm`, bytes in `fonts` that are not a font are left out with the same warning, where resvg passed over them before. A WOFF2 file given as bytes still throws, as before; given as a path it is now left out with this warning.
