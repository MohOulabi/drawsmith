---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A sequence diagram can now be edited by hand. A drag from a lifeline's stem to another lifeline, or from anywhere on a lifeline with the Connect tool, adds a message at the place in time where it is let go, and a drag back onto the same lifeline adds a message to itself. A selected message shows a handle at each end that moves that end to another lifeline. A message's line dragged up or down moves it in time, and a lifeline's header dragged sideways moves it among the lifelines. With a message selected, Up and Down move it one place, and with a lifeline selected, Left and Right do. Each is one undo step, said in words in English and Arabic, and the same in a sequence region beside other shapes. The new commands `addMessage`, `moveMessage` and `moveLifeline`, with `sequenceOf`, do the same from code, and respect locks and the editor's policy. The design system's inspector gives a selected message its kind.
