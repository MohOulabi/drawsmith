---
'@drawsmith/react': patch
---

`useEdgeEnds` says a message's two ends have no side (`sided: false`), since a message always ends on its lifelines' stems and its sides were never drawn. An inspector built on it no longer offers Start side and End side for a message, where choosing one took an undo step and changed nothing on screen.
