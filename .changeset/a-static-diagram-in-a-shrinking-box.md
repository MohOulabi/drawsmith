---
'@drawsmith/react': patch
---

A `StaticDiagram` inside a box that shrinks to its content (an inline block, a flex item or a grid column with no width) is drawn at its natural width, as an image would be, and still gives way to a narrower box. It drew nothing before, because its picture was as wide as a box that had no width of its own. The viewer's own check now also draws a `Diagram` in such boxes from the start.
