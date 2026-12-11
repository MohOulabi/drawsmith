---
'@drawsmith/core': patch
---

A line from outside a region to one of its members is drawn on a page as the editor draws it. It was routed alone once the region was placed, so it could leave a node at the same point as another line there; it is now routed among every other line and shares the side with them. Where the rest of the drawing is drawn from its places, its other lines are routed in the same pass.
