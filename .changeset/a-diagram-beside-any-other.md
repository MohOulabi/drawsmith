---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
'@drawsmith/cli': minor
---

A layout belongs to a region, not to the whole document. A group with `layout` lays out what it holds by a rule of its own, so a mind map or a sequence diagram can sit on a free canvas beside a flowchart, and free shapes beside it move, turn and connect as in any diagram.

**Adds.**

- `DiagramGroup.layout` (`GroupLayout`: `name`, with `direction`, `oneSided`, `axis` and `gap`), whose `name` is one of `GROUP_LAYOUTS` (`stack`, `layered`, `tree`, `radial`, `sequence`) or `custom:<name>`. A group with one is a region: its rule places its members, and the document's own rule places what no region holds. A region whose rule places every member (`radial`, `sequence`, a layout of the host's that sets every place) stores where its rule starts drawing as its `x` and `y`, the middle of the first topic for a mind map, and the size it was last drawn at as its `w` and `h`. A rule this release does not know is kept under `meta` and the group read as a plain group. `layered` and `tree` are read and kept, and their members placed by the document's rule.
- `regionOf(doc, id)` in `@drawsmith/core/svg`: the region that places an element. `asRegion(doc, host?)` in `@drawsmith/core/edit`: a whole mind map or sequence diagram as one region `region:<n>`, not drawn, on a free canvas, drawing the same picture moved to where the region stands.
- `Geometry.regions`: the box and origin of every region whose rule places its members, drawn or not.
- `layoutDoc` lays each such region out on its own, innermost first, and places it as one box by the rule round it. Lines between members are the region's own and drawn by its rule. A line with one end inside is routed once more over the final boxes and ends on its member, and a sequence diagram's messages are kept clear of it. A region whose members, lines and sizes have not changed keeps its last layout.
- `EdgeRoutes` gains `'none'`: boxes and the lines regions draw, with the rest left to an editor that routes them itself.
- The editing session opens a mind map or a sequence diagram as one region on a free canvas, in the same step that writes its places, so it is no undo step. A shape placed inside a region becomes what its rule makes of it (a subtopic, a participant), and anywhere else a free shape. Tab and the other keys of a model act when the whole selection lies in one region of that model.
- The overlay shows a region under the pointer, or holding the selection, with a hairline and a chip above its top corner (`RegionMark`, `REGION_CHIP`, `Overlay.regions`, `Outline.kind` `region`, the classes `drawsmith-regions`, `drawsmith-region` and `drawsmith-region-chip`). A press on the chip selects the region, a drag moves it by its origin, and a double click names it. A rectangle wholly round a region selects it, not its members or the lines that end in it, and Escape from its members selects it.
- `regionWords(group, labels?)` in `@drawsmith/dom/edit`, passed on by `@drawsmith/react/edit`: what a region is called, its name or label, else `Labels.mindMapRegion`, `sequenceRegion` or `layoutRegion`. The selection's words, the element list and the registry's inspector heading use it, with `Labels.regionSelected`.
- The registry's inspector shows a selected region's Direction (`DirectionField`), and no group or frame choice and no stack for it.
- `toMermaid` writes a document that is one mind map or sequence region and nothing else as that type, so a map opened in an editor goes back as a map. With other things beside it, the region is written as its type when the document was read from that type, with one `skipped` warning.
- `describeDoc` tells the canvas's own elements, counts the regions in its summary, then tells each region as the diagram it is. A canvas holding one region and nothing else is told, and its picture titled, as that diagram.
- Five corpus documents with regions, laid out by layout itself in the drawing determinism bundle.

**Changed.**

- A stack is one of a group's layouts: `layout: { name: 'stack', axis, gap }`. `DiagramGroup.stack` and `GroupStack` are gone, and `coerceDoc` reads a group written with `stack` as the stack rule, with a `converted` note. A kanban board is read and written with the new field. A stack inside a tree, a mind map or a layered diagram is seated on its own and laid out as one box of its size, and the layout note `stack-ignored` is gone.
- `editingOf(doc, id, host?)` and `directionsOf(doc, id, host?)` ask about an element, `null` being the canvas: a node or group answers by the region that holds it, a line by the region that draws it, a region's group by its own rule.
- `setDirection` sets the direction of the selected region, or of the region round the whole selection, else the document's. `setStack` leaves a region alone.
- `addBeside`, a paste and an import bring a mind map or a sequence diagram as a region, so either goes beside any diagram. A pasted region gets the next `region:<n>`, and pasted message indices count past the document's own.

**Removed.**

- `besideRefusal`, `BesideRefusal`, `picture.editable` and the words `templateNotBeside`, `diagramNotBeside` and `toolNotHere`. The template dialog and the tool rail offer every template beside any diagram.
