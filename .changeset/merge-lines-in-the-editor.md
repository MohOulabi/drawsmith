---
'@drawsmith/react': minor
'@drawsmith/registry': minor
---

Merge lines and Separate lines in the editor. With two lines or more selected the selection bar offers Merge lines, and with one line whose end is shared it offers Separate lines; the context menu and the command palette offer both. The inspector says under each end how many lines it is merged with, with a Separate button, or that it only shares its point and why. `useEdgeEnds` gives each end's `mergedWith`, how many other lines it runs in with.
