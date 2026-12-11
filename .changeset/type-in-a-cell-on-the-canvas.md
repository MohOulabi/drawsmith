---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

The cells of a table or a class box are typed in on the canvas. With a row selected, F2 or a double click on a cell opens a field over that cell, in its font and on its side, and a typed character starts the first cell. Enter keeps the cell as one undo step through `setRow`, the row staying selected, Escape cancels, and Tab and Shift+Tab go cell by cell and row by row, Tab past the last cell adding a row. The field is plain text, its record has `part: 'cell'` and `cell`, and the ready-made text bar stays away. A locked box or a read only editor opens no cell and says so with the new word `cellClosed`, beside `editCell` and `cellOpened`.
