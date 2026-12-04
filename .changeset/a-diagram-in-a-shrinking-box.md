---
'@drawsmith/react': patch
---

A `Diagram` inside a box that shrinks to its content (an `inline-flex` or `fit-content` parent, or a flex item with no basis) is drawn at its natural width, as an image would be, and still gives way to a narrower box. It drew nothing before.
