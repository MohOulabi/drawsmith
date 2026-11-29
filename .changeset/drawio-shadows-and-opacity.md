---
'@drawsmith/core': minor
---

`fromDrawio` reads more of how a draw.io shape looks. `shadow=1` on a shape or a container is the theme's `low` shadow, the whole cell's `opacity` is the opacity of the node, frame or line, and draw.io's label inset (`spacing` and its four sides) is the node's padding. None of these is named in a warning any more. A shadow on a line, which the document cannot hold, still is. `toDrawio` writes an inset given side by side over a `spacing` of 0, so it reads back as written, and a written file now reads back with its shadows, opacity and insets.
