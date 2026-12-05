---
'@drawsmith/core': minor
---

Tables whose rows do not line up are drawn with each cell in its own column. A row of a class or entity box may part its cells with a tab, `"PK\tid\tbigint"`, and rows padded with runs of spaces are still read: cut where the columns start when they line up, and row by row when they do not. Only `PK`, `FK` and `UK` are drawn as keys. `readRows` and `writeRows` in `@drawsmith/core/svg` read a part's rows as cells and write them back, `readMember` and `writeMember` read a class member's visibility, and `rowBoxes` and `rowAtPoint` give where each row and cell is drawn.
