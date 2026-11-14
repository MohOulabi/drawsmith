---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

Several selected elements can be resized together, as in draw.io, Figma and tldraw.

- `resizeSelection` (`ResizeSelectionArgs`) in `@drawsmith/core/edit` scales the selection's boxes from the box round them (`from`, else worked out) to `to`, about the point the change holds still: places and sizes in whole units, frames with bounds of their own as nodes, frames fitted round their members fitted again, a group that is not drawn standing for its members, locked nodes and frames holding one left alone, nodes sized by layout given the box they are drawn at (`boxes`), bend points of lines with both ends resized scaled, and those of lines with one end resized kept as a move of that end keeps them. `least` stops the whole box along an axis at the first part to reach its least size, and `grid` puts the moved edges on the grid. `boxes` and `waypoints` give the arrangement as it was, so a drag runs it once a frame from where it started and a second run of the same box changes nothing. It is governed by the `resize` ability and listed in `ABILITY_COMMANDS`; its step reads "Resized 4 elements".
- `resizeParts(doc, ids)` says what such a resize takes in (`ResizeParts`: `units`, `scaled`, `fitted`).
- The editor shows one box of eight handles round two or more selected nodes, frames and groups, or one group that is not drawn, with lines selected alongside carried and one node with lines keeping its own handles. Dragging a handle runs `resizeSelection` inside one live edit, with one node's modifiers (Shift keeps the proportions, Alt sizes from the centre, Cmd or Ctrl turns off snapping and the grid), snapping of the moving edges with guides, least sizes, Escape and one undo step, and with a finger. `Overlay.resizeBox` (and `GestureOverlay.resizeBox`) holds the box; its handles are the usual `ResizeHandle` records in `Overlay.handles`. The canvas draws the box as `drawsmith-resize-box`.
