---
'@drawsmith/core': patch
---

Every reader writes the rows of a table one way, with a tab between cells. `fromMermaid` and `fromPlantUML` write an entity's rows as key, name, type and comment parted by tabs, so `int id PK` becomes `"PK\tid\tint"` and a row with no key starts with a tab. The pictures are the same as before. A class member's runs of blanks are made one space, as Mermaid draws them. `fromDrawio` joins a table row's cells with a tab and keeps an empty cell in its place, and a row of a class box keeps a tab at its start or end, so a table written with `toDrawio` comes back with its empty cells. `toMermaid` reads an entity's rows in tab form by their place, and still reads rows padded with spaces.
