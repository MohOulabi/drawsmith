---
'@drawsmith/react': minor
'@drawsmith/core': patch
---

Adds `inner` to `ContentState`, typed `ContentInner`: the area inside a node's shape that its label would use, as a box within the node's box from its top left, in canvas units. A renderer given to `renderNode` places its content there to keep it inside a diamond, an ellipse, a circle, a cylinder, a hexagon or a parallelogram. It is the label box of a host's shape, and the whole box for a rectangle and for edge labels and frame titles.
