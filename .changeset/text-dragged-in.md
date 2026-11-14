---
'@drawsmith/react': minor
---

Text dragged in from a palette, and a double click that places what the host says.

**Adds.**

- `PlaceControls.begin(spec, event, options)` and `usePlace().begin` take `{ field }`, as `add` does: the node dragged in opens its text field once it is let go, the drop and the typing one undo step, and a text element left with no words goes again with no step.
- The registry's tool rail drags its text tool in as it drags its shapes: a press and a drag onto the canvas places a text element where it is let go, in the frame there, with its field open, by pointer or finger; a click still arms the tool. It is not offered where the text tool is off.

**Changed.**

- The registry shell's `placeOnDoubleClick` says what a double click on empty canvas places (`DoubleClickPlacing`): `true` (the default) the shape last added, now including text placed with the text tool or dragged in; `'text'` always a text element; a function from the `DoubleClickRequest` to a node, or nothing to place nothing that time; `false` nothing. `rememberedShape` and `doubleClickNode` are the two rules, exported for a host that builds its own.
