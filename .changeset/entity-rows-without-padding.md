---
'@drawsmith/core': patch
---

`toMermaid` reads an entity's rows written with two spaces between cells and no padding, as draw.io files and scripts write them, each by its own runs of spaces. Before, they were cut where other rows had their columns, so `FK  product_id  bigint` under `PK  id  bigint` came out as `uct_id prod FK "bigint"` with no warning. Padded rows are read as before.
