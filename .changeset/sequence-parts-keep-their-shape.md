---
'@drawsmith/core': patch
'@drawsmith/react': patch
---

`styleSelection` leaves the shape of a sequence diagram's parts as it is, as it already did for a lifeline: a fragment, and an activation bar or a note that names a lifeline or spans messages. Before, a bar could become a rounded rectangle, a note a diamond, and a fragment a plain box parked under the diagram that no longer framed its messages. `useStyle` shows no shape for them, so an inspector offers none to change.
