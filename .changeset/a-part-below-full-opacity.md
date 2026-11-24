---
'@drawsmith/core': minor
---

A part of a shape can be drawn below full opacity. `ShapePart` takes `opacity` on its path, line and text parts, a share from 0 to 1 with absent meaning 1, so a shape of your own can draw a tinted band or a faint rule. `shapeElements` puts it on the part's record (`SvgPath`, `SvgLine` and `SvgText` gain `opacity`), so `shapeSvg`, `renderSvg`, the live views, the far drawing and a PNG all draw it. It is the part's own, on top of the node's `style.opacity`. A value that is not a number from 0 to 1 is read as absent.
