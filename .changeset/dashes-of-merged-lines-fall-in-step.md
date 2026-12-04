---
'@drawsmith/core': minor
'@drawsmith/export': patch
'@drawsmith/react': patch
'@drawsmith/dom': patch
---

Dashes of merged lines fall in step. A dashed line merged with others at its `to` end counts its dashes from there (`EdgePath.dashFrom`, written as the path's `stroke-dashoffset`), so lines of different lengths no longer turn the stretch they share nearly solid. The PDF writer reads the offset, and a line cut to the view keeps it.
