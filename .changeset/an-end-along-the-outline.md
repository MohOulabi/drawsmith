---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A line's end slides along a node's drawn outline, whatever its shape.

**Adds.**

- `fixedEndNear(shapes, node, box, point, reach, { side, outline })` and `EndPlace` in `@drawsmith/core/routing/edit`, beside `fixedEnd`: the inverse of the fixed-end rule. It gives the side and the place (`at`, rounded to four places) that `fixedEnd` draws nearest a point, with where it is drawn and the way the outline runs there, or nothing beyond `reach`. Each side's place is the one in line with the point square to that side; the side whose place is drawn nearest wins, the top and bottom before the left and right on a tie, so a stretch of outline belongs to the side it faces within 45 degrees.

**Changed.**

- Sliding an end handle follows the outline: on a diamond's slanted edge, a circle or any host shape, the handle, the marks and the preview's end are where the end will be drawn. A rectangle is as before.
- A segment slid by its middle handle gives its end the place in line with it on the side its first stretch leaves by, through `fixedEndNear`, in place of a place worked out from the box and kept only when it came out within a unit.
- `EndSlide` gives the side as drawn (`line`, the places from 0 to 1 on the outline) in place of the box's corners `a` and `b`, and `ConnectOverlay.side` is null while an end slides. `SlideTick` and `EndHandle` gain `along`, the way the outline runs there, which the canvas draws the marks across and the bar of an end on a side along.
