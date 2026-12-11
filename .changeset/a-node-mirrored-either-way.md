---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
'@drawsmith/workflow': minor
---

A node can be mirrored left to right with `flipX` and top to bottom with `flipY`, about the middle of its box and before any `angle` turns it. Its outline, a shape's own lines and paths, its named ports and the sides its lines name are mirrored, and its words and icon read as ever. Every drawing, layout, the router and the editor follow it, draw.io files read and write it as `flipH` and `flipV`, and Mermaid, which has no mirror, leaves it out with one warning. Where a node cannot be drawn mirrored the drawing says `flip-not-drawn`. A workflow step is never mirrored, since its sides are its inputs and outputs. The `patch` command sets the flips under the policy's `rotate` switch.
