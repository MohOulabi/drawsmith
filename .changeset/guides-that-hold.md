---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A drag shows every guide that holds, a resize can take a neighbour's size, and a host chooses how snapping behaves.

**Adds.**

- `snapping` on `createEditor`, `Canvas`, `EditorRoot` and the design system's editor (`EditorBaseOptions`): `{ distance, align, spacing, sameSize }`, or `false`. `distance` is the reach in screen pixels (6 when absent, kept between 1 and 32) and each switch is on unless false. `false` turns all of it off, the grid included, as holding Cmd or Ctrl does for one drag. There was no way for a host to choose any of this before.
- `SnappingOptions`, the type of that object, picked from the snap module's `SnapOptions` so the fields are defined once.
- `session.setSnapping(value)`: another choice for a running session, from the next pointer move, for a drag in progress and a shape being placed as well. `Canvas` and `EditorRoot` call it when the prop says something new, comparing it by value.
- `sameSize` in `SnapOptions`, `size` in `SnapKind`, and `SizeGuide` with `SnapSized` in `SnapGuide`: a resized box stops at the width or height of a still box in its own row or column, and the guide names the resized box and the nearest match each way. On a tie lining up wins, then a size, then a gap, then the grid. It is off when several boxes are resized together.
- `data-drawsmith-guide` on each path inside `drawsmith-guides`, with the kind of guide the path draws: `align`, `gap` or `size`. Every guide of one kind is one path.

**Changes.**

- While dragging, every guide of an axis that lining up, a size or a gap decided is in `Overlay.guides`, where there was one alignment line per axis, the one nearest the pointer. Where a box lands is unchanged. `AlignGuide`, `GapGuide` and the order of the guides are as before, with a size guide between the lines and the gaps of its axis.
- A moving set of no length, such as a bend, gets no end line on top of its start line.
- Resizing and bending a line no longer snap to a node folded into a collapsed frame, which a move already left out.
