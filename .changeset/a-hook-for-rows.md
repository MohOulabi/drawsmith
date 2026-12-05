---
'@drawsmith/react': minor
---

Adds `useRows` to `@drawsmith/react/edit`, the one way to show and change the rows of a table, a class or any other box of rows from a panel. It gives the one selected node that has compartments, each compartment read as cells with its column roles and stored rows, the stereotype, the selected row, and whether rows can be changed now, with setters to select a row, set a cell, add, remove and move a row, start a new part and set the stereotype, each one undo step. It reads the store alone and needs no canvas. New types: `RowsValue`, `RowsCompartment` and `RowTarget`.
