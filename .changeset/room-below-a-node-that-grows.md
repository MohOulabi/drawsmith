---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Shapes below a node that grows can move down to keep their gap. It is an extension a host passes, and without it nothing changes.

**Adds.**

- `makeRoom`, an `EditorExtension` in `@drawsmith/dom/make-room`, passed on by `@drawsmith/react/edit`. When a person's edit makes a node taller (a longer label from the canvas field or an inspector, a row added to a table, an icon or a text setting), every shape whose box lies below the node's old bottom edge and overlaps it from side to side moves down by as much as keeps its gap, and so in turn does whatever lies below those. Shapes beside it stay. Lines follow as they do in a drag. A frame moves with what it holds and grows round a member that grew, and a frame with bounds of its own is made taller by as much as its contents went down. The moves join the undo step of the edit. Resizing by handle, moving and laying out make no room, and nothing moves back when a label gets shorter. Members of a stack or of a region whose rule seats them, documents a layout places, locked shapes and what lies behind them, hidden shapes and backdrops never move. The work is done once, when the edit ends. Pass it in `extensions` to `createEditor`, `Canvas`, `EditorRoot` or the registry's `Editor`.
- `makeRoomPlan(doc, geometry, grown, host?)` in `@drawsmith/core/make-room`, with `Grown`, `RoomPlan`, `RoomMove` and `RoomStretch`: what moves and by how much, as a plain function with no DOM.
- `ExtensionContext.onShown(listener)` and `ShownPicture`: an extension is told of each picture the session shows, with its document and geometry.
