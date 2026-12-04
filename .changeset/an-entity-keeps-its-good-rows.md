---
'@drawsmith/core': patch
---

`toMermaid` writes every row of an entity it can. A row with no name is left out alone with a `skipped` warning that names the entity and the row. A row with a name and no type is written with the type `unknown`, which Mermaid needs, with a `not-reimported` warning. Before, one such row left the whole entity with no rows and said only that its rows were not in columns.
