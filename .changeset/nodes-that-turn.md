---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A node can be turned about its middle, by a round handle in the editor, an Angle field in the inspector or the `rotate` command, and every output draws it turned: the canvas, the viewer, the SVG string, the flat SVG, PNG, Markdown and the command line. Its lines follow it and meet the turned shape.

**Adds.**

- `DiagramNode.angle`: how far a node is turned, in degrees clockwise as drawn, about the middle of its box. It is kept from 0 up to but not 360 at two decimals, absent means 0, and `coerceDoc`, `validateDoc` and the JSON Schema hold it. `x`, `y`, `w` and `h` stay the box before turning. Groups and frames have no angle.
- `NodeBox.angle`: the angle layout stamps on each box it makes, wherever the node may turn, and `Geometry.bounds` takes in the turned corners. A fresh layered layout, the layout keeper and a fresh tree layout give a turned node the room of its bounds and stand its own box in the middle, and ELK's routes end on the turned outline.
- `SceneItem.rotation` with the type `SceneRotation` (`angle`, `x`, `y`): how an item is turned. Every writer draws the item's elements inside one `<g transform="rotate(…)">` inside its link. A drawing with no turned node is written byte for byte as before.
- The note `angle-not-drawn` in `MeasureNote.code` and the layout notes: a turned node drawn upright, once for a document that places its own nodes (a sequence diagram, a mind map or another radial layout, a host's layout whose `editing.byPosition` is false) and once for each fork or join bar. A member of a stack keeps its angle silently, and it comes back when the node leaves the stack.
- `turnRefusal(doc, node, host?, allowed?)` and the type `TurnRefusal` in `@drawsmith/core/svg`: why a person may not turn a node, as a code (`off`, `sequence`, `mindmap`, `host-layout`, `bar`, `stack`, `locked`). A node inside a locked frame answers `locked`.
- `rotate` in `@drawsmith/core/edit` with `RotateArgs` (`ids`, `angle`, `boxes`, `whole`): sets an absolute angle as one undo step, takes the field away at 0, and on a quarter turn moves the place so the box the node is drawn in starts on whole units unless `whole` is false.
- The `rotate` ability, a sixth switch in `ABILITIES` and `AbilitiesInForce`, on unless false. It governs the handle, the Angle field and the `rotate` command (`ABILITY_COMMANDS`).
- `BoxChange.angle` in `@drawsmith/core/routing/edit`: a box handed to the editing router carries its node's angle with the box before turning, and a node that only turns is routed again.
- In the editing session: `RotateHandle` and `Overlay.rotate`, with `GestureOverlay.rotate` for gestures, the round handle 22 pixels off the top right corner of the one selected node (30 for a finger), turned with it. A drag turns the node in whole degrees, pulled onto a quarter turn within 3 degrees (5 for a finger), in steps of 15 with Shift and freely with Cmd or Ctrl, as one live edit and one undo step that Escape takes back. `PointerHint.away` keeps the angle shown by the pointer clear of the node. `Outline.angle`, `ResizeHandle.angle` and `Ghost.angle` say how far a drawn outline, handle or ghost is turned, and `TextField.angle` and `TextField.origin` turn the text field with its node.
- `Labels.hints.angle`, `Labels.commands.rotate` and `Labels.steps.rotate` in the editor's words, in English and Arabic.
- `ContentState.angle` in React: how far a node with content of the host's own is turned. The content is laid out in the node's own frame and turned with it.
- `useBoxes` gives each box with its `angle`, and `useBox` and `useAnchor` give the bounds of a turned node.

**Changed.**

- A named side or port on a turned node is the node's own: a line leaves by the side of the page that side now faces, ends on one side are spread along the node's own side, and a self loop bows out from the node's own side. `PortClickRequest.side` is the node's own side.
- Snapping, the selection rectangle, frame fitting, the selection's box, `align` and `distribute` read a turned node by its bounds.
- A shadow still falls down the page under a turned node.
- The draw.io reader reads a vertex's `rotation` as the node's `angle`. A container's rotation, flips and `direction` are still reported as left out.
- Every Mermaid writer writes a turned node upright and reports its angle with one `dropped` warning. `describeDoc` says how far a turned node is turned.
- The route score and frame clearing of a fresh layout read a turned node by its bounds.
