---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A flow is built a step at a time, as in draw.io.

**Adds.**

- The command `addConnectedNode` (`AddConnectedNodeArgs`) in `@drawsmith/core/edit`: a node beyond one side of another, a copy of it (shape, size and style, no text) unless a node is given, with the room the layered layout leaves between ranks along the flow and between the nodes of a rank across it, further along that one direction when something is in the way, in the frames that can grow to hold it, connected from that side to the facing one with the ends its diagram draws by default; one undo step, the new node selected. The `connect` switch governs it, and `canConnect` is asked with the new node in the document. Its label and step are in `Labels`, and it is bound to Alt+Shift with an arrow off Apple platforms (on them no free chord with an arrow reaches the page, so the command palette runs it). `connectedNodePlan` (internal) says where it would put the node.
- `layerSpacing` (internal) holds the layered layout's room by diagram kind, which the ELK options are written from.
- In the editing session a click (a tap for a finger) on a connection point runs it for that side, and the new node's text field opens once it is drawn, with the view brought to it when it landed outside. While the pointer is on a point, `Overlay.ghost` shows where the node would go and `PortHandle.hovered` marks the point. A double click makes one node.
- Run through the session, `addConnectedNode` leaves by the middle of its side or a point the shape names there, and arrives at the facing side or a point named there, whichever `canConnect` allows first.
- A new line dropped on empty canvas, while someone listens, raises a `NewNodeRequest` (`getNewNodeRequest`, `onNewNodeRequest` on the session; `useNewNodeRequest` in `@drawsmith/react/edit`): the point on screen and on the canvas, the end it was drawn from, `complete(node)` and `cancel()`. The line stays drawn to the point until it is answered. With nobody listening the drop does nothing, as before.
- `GestureContext.addConnected`, `connectedGhost`, `requestNode` and `openField`.
