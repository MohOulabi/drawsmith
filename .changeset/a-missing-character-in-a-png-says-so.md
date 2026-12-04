---
'@drawsmith/export': patch
---

A PNG drawn on a server or in wasm now says which characters no font given has, as the PDF does. Japanese text drawn with no font for it came out as empty boxes with nothing said. Now `renderPng` and `renderDiagramPng` in `@drawsmith/export/node` and `renderPng` in `@drawsmith/export/wasm` give the warning `glyph-missing`, naming up to twelve of those characters with their code points and the option a font for them goes in. Each font's character map is read before drawing, so nothing is added to install. On the server with `systemFonts` the warning is not given, since the machine's fonts may have the characters.
