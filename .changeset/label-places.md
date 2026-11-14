---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A line's middle label can be placed by hand, and every drawer draws it there.

**Drawing.** An edge's `labelAt` and `labelOffset` are drawn: the label's centre sits at that fraction of the line as drawn (along the curve for a curved line), moved that far to the side, positive to the left of the direction of travel. Its box keeps 10 units clear of each end along the line, and where it would cover a node it is drawn further aside at the same fraction, on the side that needs the least movement; the stored values are never changed by that. The label placer draws set labels first and places the automatic ones round them. The router's routes, ELK's, the plain straight and curved lines, the editing router and the lines carried unrouted in large diagrams all use one rule, so the SVG string, the PNG and the command line agree. Both fields leave `NOT_DRAWN`; sequence diagrams, mind maps and trees still place their labels by their layouts. The Mermaid writer still warns that it cannot keep a label's place.

**Adds.**

- The command `setLabelAt` (`LabelAtArgs`: `id`, `at`, `offset`; `at: null` gives the label back to the placer), governed by `move`, refused on a locked line and on a message, with its history step ("Placed the label of X", "Gave the label of X back"), `StepName.value` holding the place or `null`.
- `labelCentre`, `labelPlaceAt`, `LabelPlace` and `routingOf` in `@drawsmith/core/routing/edit`: the one rule, its inverse for a pointer, and how a line is drawn when it does not say. `layoutOf` in `@drawsmith/core/edit`, tagged internal.
- In the editor, a press and drag on a line's middle label moves it along and off its line, snapping to the line and to its automatic spot (a drop there gives it back) unless Cmd or Ctrl is held, no further from the line than three times its height, as one undo step; Escape puts it back. `Overlay.labelPlace` (`LabelPlaceMark`) marks a set label of the one selected line and, while dragging, the automatic spot; the canvas draws it as `drawsmith-label-place` with `data-drawsmith-label-place`. `GestureContext.labelAfter`, and `drawPaths` takes `labelsAsGiven`.
- The registry's inspector has a Label place row (Automatic, or Set with Reset), and the line's context menu and the command palette offer Reset label place while the label is set (`EditorLabels.labelPlace`, `labelPlaceAutomatic`, `labelPlaceSet`, `reset`, `resetLabelPlace`).
