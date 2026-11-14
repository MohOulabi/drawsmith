---
'@drawsmith/react': minor
---

A line's end can be set, seen and given back by a person.

**Adds.**

- The handle at each end of the selected line slides along the side of the node the end is on, or onto another side of it, and the drop runs `reconnect` with that side and the place (`fromAt`, `toAt`) as one undo step. Marks at the side's middle and at the place that makes the line straight snap the end (Cmd or Ctrl turns them off); a drop on the middle gives the place back and keeps the side. The handle shows the end where every drawer will draw it. Ends on frames, groups and locked nodes, the ends of a loop and the stems of a tree keep the handle they had.
- `EndHandle.setting` (an `EndSetting`: `automatic`, `side` or `fixed`) and `EndHandle.side`, which the canvas draws: hollow, with a bar along its side, or filled with a mark at its place (`data-drawsmith-end-setting`, `drawsmith-end-side`, `drawsmith-end-tick`).
- `ConnectOverlay.slide` (`EndSlide`, `SlideTick`): the side an end slides on and its marks, drawn as `drawsmith-slide` with `data-drawsmith-slide-tick`.
- `BendHandle.set`: a bend a person set, drawn solid (`data-drawsmith-bend-set`); the router's own corners are drawn hollow.
- `Overlay.hint` (`PointerHint`): words near the pointer over an end or bend handle naming how it is held, with the way back beside it, drawn still as `drawsmith-hint`. The words are `Labels.hints` (`HintWords`), in English and in the registry's Arabic.
- `useEdgeEnds`: the selected line's ends (`EdgeEndValue`: target, side or port, place, setting, the shape's ports) and its count of bends, with `setPort`, `setPlace` and `giveBack`, each running `reconnect`.
- The registry's inspector has an Ends section for one selected line: each end's side (Automatic, the four sides and the shape's ports) and, on a side, its place in percent, empty for the middle; and a Bends row with Clear bends when the line has bends. The line's context menu offers Give the ends back. `EditorLabels` gains `lineEnds`, `startSide`, `endSide`, `startPlace`, `endPlace`, `endSides`, `placeAutomatic`, `bends`, `bendCount` and `giveEndsBack`.
