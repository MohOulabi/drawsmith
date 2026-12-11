---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

Lines and outlines can be dotted. A node's style, a frame's style and a line take `dashStyle`, either `dashed` or `dotted`, beside `dash`. While the line or outline is dashed, `dotted` draws it in the theme's new dot pattern, `edge.dot` (`1.5 3` by default) or a frame's own `frame.dot`. Left out, it stays dashed, so every document draws as before. The SVG, the flat SVG, PNG and PDF keep the dots, and dotted lines never share a merged end with dashed ones.

Mermaid reads a `stroke-dasharray` of short dashes, such as `1 4`, as dotted and writes dots that way. Its dotted link `-.->` is still read as dashed, since Mermaid draws it in dashes. draw.io reads its own dotted patterns (`dashPattern` of `1 1`, `1 2` or `1 4` on a dashed cell) as dotted and writes `1 2`. `useStyle` reports `dashStyle`, and `styleSelection` and `elementStyle` set and copy it.
