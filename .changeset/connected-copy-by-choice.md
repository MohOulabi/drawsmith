---
'@drawsmith/react': minor
---

A click on a connection point is the host's choice. The connected copy it made in every editor is now an extension a host passes, and is off until one does.

**Adds.**

- `PortClickRequest` (`from`, the node and the point clicked; `side`; `client`; `at`; `input`) and `EditorSession.onPortClick(listener, { ghost })`: a click (a tap for a finger) on a node's connection point is reported once the press has ended, so a listener may perform a command at once, and only while someone listens; every listener is told. With `ghost`, while the pointer is on a point `Overlay.ghost` shows where a connected copy of the node would go. `PortClickOptions` is the second argument.
- `ExtensionContext.onPortClick`, the same for an extension.
- `connectedCopy`, an `EditorExtension` in `@drawsmith/react/edit` that answers each click by performing `addConnectedNode` for that node and side, with the ghost: the copy, its line, its field opening, the view gliding to it, a double click making one node, and `canConnect` asked with its refusal said, as the built-in click did. To turn it on, pass it in `extensions` to `createEditor`, `Canvas`, `EditorRoot` or the registry's `Editor` and `EditorShell` (`extensions={[connectedCopy]}`, kept as one array).
- `extensions` reaches a running session in place: `SessionDefinitions` takes it, and `setDefinitions` takes off the extensions no longer in the list and attaches the new ones, by identity, keeping the selection, the history and the view. `Canvas` and `EditorRoot` pass a changed list on without starting a new session.

**Changes.**

- With no listener a click on a connection point does nothing and no ghost is worked out. `PortHandle.hovered` still draws the point under the pointer larger in every editor, since it is how a person aims a drag. The command `addConnectedNode`, its keys and palette rows, and the request for a node where a line is dropped on empty canvas are unchanged.

**Removes.**

- `GestureContext.addConnected` and `connectedGhost` (internal), in favour of `portClicked` and `portGhost`.
