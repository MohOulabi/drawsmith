---
'@drawsmith/core': patch
'@drawsmith/dom': patch
'@drawsmith/react': patch
---

A shape added with no place, by `place.add` or `usePlace`, goes to the free spot nearest the middle of the view, clear of every node and frame drawn, so pressing Add twice puts the second shape beside the first instead of almost on top of it. It is still one undo step.
