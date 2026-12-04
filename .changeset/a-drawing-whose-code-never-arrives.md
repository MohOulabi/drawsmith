---
'@drawsmith/core': patch
'@drawsmith/react': patch
---

A diagram whose code cannot load now says so instead of drawing for ever. A part loaded on demand (a layout, the edge router, ELK, the viewer's engine, the Mermaid reader, a font set's entry) that has not arrived within 20 seconds counts as not loaded, and the drawing ends as an error: "The diagram could not be drawn: its code did not arrive within 20 seconds. Reload the page; if it happens again, check that the page can load its own script files." The layout worker now says when it has started, and one that says nothing within 20 seconds counts as one that could not start, so ELK runs on the main thread with the `main-thread` note.
