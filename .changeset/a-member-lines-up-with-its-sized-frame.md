---
'@drawsmith/dom': patch
---

A node dragged or resized inside a frame that has bounds of its own now lines up with the frame's edges and its middle, so it can be set in the middle of the frame. Such a frame holds still while its members move, but snapping left it out as it leaves out a frame fitted round its members, which follows them. A frame fitted round its members is still left out.
