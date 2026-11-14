---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

The modifiers while dragging mean what they mean in Figma, draw.io and tldraw. This breaks a host, a test or a habit that relied on the old meanings; nothing is removed.

**Changed meanings.**

- Alt no longer turns snapping off. Alt and drag moves copies and leaves the originals, as one undo step (`duplicate` with no offset, then the move); Alt on a resize handle sizes from the centre; Alt held as the selection rectangle is let go takes what it touches; Alt and a click on a selected element selects the one beneath it, going round.
- Cmd (Ctrl elsewhere) means exactly where it is put: no snapping, no guides, no grid, and no joining or leaving a frame, for a move, a resize, a bend or segment drag, an end being moved (no snapping to a point either) and a node being placed. Before, it only kept frame membership on a move.
- Shift on a move keeps it to one axis.
- A press and drag on a line only selects it; before, it moved the rest of the selection.
- A click on a drawn frame's body, where no member is, selects the frame; before, it cleared the selection. A drag from the body still draws the selection rectangle. `Target`'s `empty` gains `frame` for it, and a context menu asked for there is the frame's.
- `bringForward` and `sendBackward` pass the nearest element whose box overlaps the selection's (`boxes`, the drawn boxes with lines by their paths, or the document's own; without either every element counts as overlapping), and a selection with nothing overlapping it that way crosses the lines at once. They take `ArrangeArgs`, as `bringToFront` and `sendToBack` do.
- The registry's inspector offers Group or Frame as a choice of two in place of the "Draw as a frame" switch: `EditorLabels.drawAsFrame` is replaced by `groupOrFrame`, and `groupNote` and `frameNote` are one line each.

**Adds.**

- Commands `reverseEdge` (every end field swapped through `END_PAIRS`, bends reversed), `matchSize` (`MatchSizeArgs`) and `resizeBy` (`ResizeByArgs`; Ctrl with an arrow, Alt+Shift with one on a Mac), with their labels, steps and places in `ABILITY_COMMANDS`; Alt+Shift+R runs `clearWaypoints`.
- The session's actions `selectNodes` and `selectEdges`, over `kindSelection`.
- Shift+Mod+V pastes at the copied elements' own places.
- `Labels.frameChanged`, said in the status region when a group becomes a frame or back.
- `GestureContext.redraw` and `GestureContext.stackAt`.
- The registry's `DRAWIO_BINDINGS` (exported beside `Editor`, listed in `registry.json` as `drawio-bindings`), off by default, and the host action `fit` the shell listens for.
