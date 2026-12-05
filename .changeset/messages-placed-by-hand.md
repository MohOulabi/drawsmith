---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A message of a sequence diagram can be dragged to any height, and the picture follows the pointer as it goes. Every other message stays where it is drawn. It takes another place in time only when it is dragged past another message, never when it is level with one, so a call pulled level with its reply still comes first. Dragged into a fragment's box at its top or bottom it joins the fragment, and dragged out past its edge it leaves it, and the status line says "It joined loop." or "It left loop." after the step's name. Near its own place it takes it and gives its room back, and near another message's line it holds level with it, each with a guide line. Cmd, or Ctrl elsewhere, lets it land exactly. Several selected messages move together. The whole drag is one undo step, and Escape takes it back.

A message drawn from one lifeline to another lands at the height it is let go when there is room for it there, and the messages after it stay where they are. With no room it takes the next row, as before. A self message drawn off its lifeline to the left and back loops to the left.

`moveMessage` takes `rooms`, `fragments`, `others` and `origin` beside `index`, which is now optional, so one step can give a message its turn, the room that puts it and its neighbours where they are wanted, the fragments it joins or leaves at their edges, and other messages moved with it. A step that moves several messages is named "Moved 3 elements". `addMessage` takes `rooms`. `followingSelection` gives the selection grown by every message from the first selected one on and what starts there, which the session's action `selectFollowing` and a context menu row, "Select this and what follows", use. `setMessageY` is removed: nothing called it, and it wrote a place the editor no longer writes.

The design system's inspector has a "Space above" row for a message and a "Loop side" field for a self message.
