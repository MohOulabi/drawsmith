---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A lifeline of a sequence diagram can be dragged anywhere, and the picture follows the pointer as it goes. Across, its tail lands where it is let go and its turn among the lifelines changes as it passes their tails. Down, its header drops below the top row, stopping a little above the first message or activation bar on it with a short bar and the words "Stops at" and that message. Every other lifeline, and anything beside the diagram on the canvas, stays where it is drawn. Near its own place it takes it and gives its room back, and near the top row it goes back onto it, with a guide line. Cmd, or Ctrl elsewhere, lets it land exactly, and Shift keeps it to one axis. The whole drag is one undo step, and Escape takes it back.

`moveLifeline` takes `rooms`, `drop` and `origin` beside `index`, which is now optional, so one step can give a lifeline its turn, the room that puts it and its neighbours where they are wanted, its header's drop and the corner its region is drawn from. `sequenceSnap` answers for a header as well as a tail. The step is named "Moved Orders", or "Moved Orders to another place" when its turn changed.

Resizing a lifeline's header from one side now moves only that side, the other staying where it is drawn, as every other shape resizes. Auto layout, and Auto layout selection, give a sequence diagram back the spacing a person gave it: the room of its lifelines and messages, its headers' drop and its tails' length. A diagram whose every lifeline and message holds a place is spaced by room at its first move by hand, in the same undo step, and is drawn exactly as before.
