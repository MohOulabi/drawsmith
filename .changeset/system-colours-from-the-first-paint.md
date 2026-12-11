---
'@drawsmith/core': patch
'@drawsmith/react': patch
'@drawsmith/dom': patch
---

A diagram with `colors='system'` is in the reader's mode from the first paint, with no script. `Diagram`, `ServerDiagram`, `Canvas` and the ready-made editor write `data-drawsmith-mode="system"` until the page is live, and `theme.css` answers it with the light colours, or the dark ones when `prefers-color-scheme` is dark. Nothing changes when the page goes live. A rule of your own on the diagram's element still wins, and `scopedThemeCss` takes `colors` so a theme of your own follows the same setting. `page`, `light` and `dark` are drawn as before.
