---
'@drawsmith/core': patch
---

A theme's selection and guide colours are written into its scope only where they differ from the default theme's. A page's own `--drawsmith-selection` and `--drawsmith-guide`, as Lineweight sets them from `--lw-hand`, now reach an editor drawn in a theme that chooses none, so a brand colour set on the editor's token recolours the selection on the canvas with no theme of its own.
