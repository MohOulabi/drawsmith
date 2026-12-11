---
'@drawsmith/core': patch
---

A line a host's own layout draws now touches a round or diamond shape: an end the layout leaves on or inside its node's box is moved back along its last stretch to where that stretch meets the shape's outline, as the built-in layouts' ends are, and a straight line between two shapes off axis stays one straight stroke. An end the line fixes with a side and a place, or a named port, and an end outside the box stay where the layout put them. A route the stretch never brings to the outline, such as one drawn to a stem below a shape, is drawn as given.
