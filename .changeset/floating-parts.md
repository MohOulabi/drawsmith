---
'@drawsmith/react': minor
---

A part of the host's can float by the selection or by one element and keep there as the view and the drawing move.

**Adds.**

- `useAnchor(options)` in `@drawsmith/react/edit` (`AnchorOptions`, `AnchorValue`, `AnchorSide`): gives a `ref` for the host's floating element and places it `by` the selection or an element's id, on a `side` (`top`, `bottom`, `start`, `end`) with a `gap` from the box and an `inset` from the canvas's edges, flipping to the other side when there is no room and staying inside the canvas. The element is moved by its transform outside React, so panning, zooming, dragging and a tidy's glide (which it glides with) render nothing; it is hidden while what it sits by is not drawn or out of view, and with `hideWhileEditing` while something is dragged, a text field is open or a node is being placed. Placing a part by hand from `useViewport` and `useBox` took the session's drag state, which no hook gave, and three subscriptions; this is the one way to do it.
- `Overlay.dragging`: true while a press moves something (a drag, a resize, a bend, a new line or the selection rectangle; not a pan), which the anchor reads.
