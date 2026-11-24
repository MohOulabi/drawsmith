---
'@drawsmith/icons': minor
---

Adds `svgIconSet` in the new entry `@drawsmith/icons/svg`, the plain way to draw with your own SVG files. It takes each icon's SVG text by name with a `prefix`, a `label` for a picker and `glyphColors`, and gives a set whose icons are named `prefix:name`, with `explain(name)` saying why one is not drawn. `cloudIconSet` is now built on it and behaves as before.
