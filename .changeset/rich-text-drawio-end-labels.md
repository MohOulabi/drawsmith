---
'@drawsmith/core': patch
---

`fromDrawio` keeps the looks of the labels at a line's ends as `fromLabelRuns` and `toLabelRuns`, and of a middle label that is a cell of its own, where before they were read as plain text. Labels that sit together at one place are still joined into one, keeping only the line's own looks, and the rest are said to be left out.
