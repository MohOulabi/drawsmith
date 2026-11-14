---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/cli': patch
---

A line bent by hand keeps its bends when one of its nodes moves or is resized.

- `moveBy`, `resize`, `resizeBy`, `matchSize`, `align`, `distribute`, `tidy` and `tidySelection`, and the layout keeper when it makes room, keep the bends of a line with one moved end, and drop, in the same step, only those the line would now turn back at or that the moved box covers (with the router's clearance round it). A line whose two ends move together is carried whole, as before. Locked lines, and the lines of mind maps, trees and sequence diagrams, keep their old rules. `moveBy` and `resize` take `boxes`, the drawn boxes of nodes whose size the document leaves to layout, as `resizeBy` and `matchSize` already did; the editor passes them.
- **Removed:** `moveBy`'s `waypoints` argument and its type `WaypointPolicy`. Nothing used it; a line with one moved end now keeps the bends that still hold.
- `keptBends(edge, moved, boxAt)` and its `MovedBox` (from `@drawsmith/core/edit`) give the bends a line keeps when its ends' boxes change, by the same rule.
- `autoLayout` and `autoLayoutSelection` are a new layout over the lines they lay out: they give back their bends, the places of their ends along their sides (`fromAt`, `toAt`) and their label places (`labelAt`, `labelOffset`), keeping sides, named ports and locked lines. For the whole diagram that is every line with an end laid out; for a selection, the lines with both ends in it.
- `StepName` gains `bends`, `lines` and `places`: for a step that moves, resizes or lays out nodes, how many bends it took off how many lines, and for Auto layout how many places it gave back. `StepWords` gains `bends` and `places`, and Auto layout's history step names them ("Laid out the diagram: 3 bends and 1 place given back").
- `endRuns(edge)` in `@drawsmith/core/routing/edit` gives the straight run the router keeps at each end of a line.
- The editing router keeps a label's centre when its line is routed again because something moved, while that spot is on or beside the line and free; a line whose ends moved together carries its label with it.

In the editor:

- What a drag shows is what the drop gives: kept bends are drawn kept, and bends that go are gone while the drag rests. The session says once in its status region how many bends a move took off (`Labels.bendsRemoved`, "2 bends removed from a line"); undo gives them back with the move.
- A bend or segment drag never leaves an end a stretch shorter than the router's run for it (in place of a fixed 36 units), and an end slid past its node's corner stops at the side's end where the two new bends would make the line turn back.
- A slide that moves an end along its side sets that end's side and place (`reconnect` with `at`) in the same undo step. A straight line slid sideways by its middle handle is held by its two ends' places and writes no bend. With connecting off, or for an end on a group or a named port, the end stays where it was and bends take the line where it was dragged.
- `clearWaypoints` reads "Clear bends" (English and Arabic), and Lineweight's palette offers it, as a line's menu does, only while a selected line has bends.

`drawsmith layout --help` and the command line's README say that `layout` writes places only and never takes bends or places out of a file.
