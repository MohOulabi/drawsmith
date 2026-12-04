---
'@drawsmith/core': patch
---

`toMermaid` keeps an entity's columns when a cell of its key column holds something that is not a key. The first column is read as keys when at least half of its filled cells are `PK`, `FK` or `UK`. A cell there that is none of them is left out with a `dropped` warning that names the row and the entity. Before, one such cell turned the whole table one column over, so `x  id  int` among keyed rows came out as `id PK "int"` with no warning.
