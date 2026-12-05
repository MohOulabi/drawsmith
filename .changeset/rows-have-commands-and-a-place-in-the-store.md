---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

The rows of a table or a class can be changed one at a time, and the row a person is working on is held by the store beside the selection.

**Adds.**

- `StoreState.row`: the selected row of the one selected node, or one cell of it, as a `RowRef` (`id`, `compartment`, `row`, and `column` for a cell). `store.select(ids, { row })` sets it. It is kept only while the selection is exactly that node and the node has that row, any other select leaves no row selected, and it goes when its node or its row goes. Undo and redo put it back, and a gesture that is cancelled puts it back too. Selecting a row is not an undo step. `SelectionEvent.row` tells it, and `onSelectionChange` is called when it changes.
- `CommandContext.row`, the selected row a command reads, and `CommandResult.row`, where a command says the row is after its change.
- `moveRow` with `MoveRowArgs`: moves a row one place with `dir` (`before` or `after`), crossing into the next compartment at an end, or to `index` among the rows of `toCompartment`. One step, and nothing for a locked node.
- `RowArgs` gains `cells` (the row as cells, written with a tab between them, and a compartment still in the older space form written again in tab form), `copy` (`addRow` copies the row below itself) and `count` (`removeRow` takes that many rows).
- `RowRef` is also exported from `@drawsmith/core/edit`, where the store names it.
- The step names `moveRow` ("Move row") in the dictionary, with what the step did ("Moved a row of Orders up").

**Changed.**

- `RowArgs.section` is now `compartment`, since a sequence fragment's `sections` are something else. `id`, `compartment` and `row` may be left out: the row commands then act on the selected row.
- `addRow` and `moveRow` select the row at its new place, and `removeRow` selects the row that took the removed one's place, else the one before it.
- `removeRow` may take the last row of a node. A box with no rows is drawn as an empty box.
- `moveRow` is governed by `editText`, as the other row commands are, and so is a `patch` that sets `stereotype`. A locked node keeps its stereotype as it keeps its label.
- The step name of `removeRow` is "Delete row", and its sentence "Deleted a row from Orders", so one act has one name.
