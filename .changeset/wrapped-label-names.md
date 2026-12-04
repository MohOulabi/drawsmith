---
'@drawsmith/react': patch
---

A node a keyboard reaches in `Diagram` now reads as its words where its label runs over two lines or more: each drawn line after the first has a space before it, outside the line, which draws nothing. A label of one line is written as before. A checker that compares a clickable node's name with the text it shows no longer finds the words of two lines run together, as "link toreset" was.
