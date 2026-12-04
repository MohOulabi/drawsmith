---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

`mergeOnDrop`: an arrow's end dropped on another arrow's end lands on the same point. A ring marks the point with a short hint ("Merges with 2 lines", or why the lines only share it), and every line the drop moves is previewed. The option is off unless given, on `createEditor` and `Canvas`; the design system's editor turns it on. The dictionary gains `hints.mergesWith`, `hints.samePoint` and `mergeReasons`.
