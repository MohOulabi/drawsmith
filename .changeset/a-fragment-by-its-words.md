---
'@drawsmith/core': patch
---

`createDiagramIndex` counts the words a sequence fragment draws as part of it: its operator tab, its condition beside the tab and each later section's words under its line, placed from the `sizes` it is given. A click on any of them in the editor selects the fragment, and a double click edits its label. Before, only the thin outline was the fragment's, so a click there selected nothing or a frame behind it, and a double click added an empty lifeline.
