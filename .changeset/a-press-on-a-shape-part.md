---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

A path or a line among a host shape's parts may take a `name` (`ShapePart.name`). The node is then hit on that part, outside its outline too, and hit testing says which part in `Hit.shapePart`. A kind's move whose `grip` is that name starts from a press there, as a lifeline's `stem` starts its own moves. A shape whose parts name nothing is hit as before.
