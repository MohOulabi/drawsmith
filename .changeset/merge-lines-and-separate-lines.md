---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

`mergeEnds` and `separateEnds`. Merge lines puts the ends of the selected lines that are on one node on one point of it, the first line's side and place, so lines that look alike run in as one; an end with no place takes the middle of its side, and one with no side the side that faces its line's other end. Separate lines gives a shared end its place back and keeps its side. Both are governed by the `connect` ability, ask `canConnect` where an end moves, and are one undo step. `mergeRefusal` and `separateRefusal` give the first reason either would change nothing, as a `MergeRefusal` code, and the editor says it (`mergeRefused`). A drop that merges is named as Merge lines in the history.
