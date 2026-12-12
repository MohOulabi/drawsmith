# @drawsmith/cli

## 0.4.3

The first published release.

### Added

- A layout belongs to a region, not to the whole document. A group with `layout` lays out what it holds by a rule of its own, so a mind map or a sequence diagram can sit on a free canvas beside a flowchart, and free shapes beside it move, turn and connect as in any diagram.

  **Adds.**

  - `DiagramGroup.layout` (`GroupLayout`: `name`, with `direction`, `oneSided`, `axis` and `gap`), whose `name` is one of `GROUP_LAYOUTS` (`stack`, `layered`, `tree`, `radial`, `sequence`) or `custom:<name>`. A group with one is a region: its rule places its members, and the document's own rule places what no region holds. A region whose rule places every member (`radial`, `sequence`, a layout of the host's that sets every place) stores where its rule starts drawing as its `x` and `y`, the middle of the first topic for a mind map, and the size it was last drawn at as its `w` and `h`. A rule this release does not know is kept under `meta` and the group read as a plain group. `layered` and `tree` are read and kept, and their members placed by the document's rule.
  - `regionOf(doc, id)` in `@drawsmith/core/document`: the region that places an element. `asRegion(doc, host?)` in `@drawsmith/core/edit`: a whole mind map or sequence diagram as one region `region:<n>`, not drawn, on a free canvas, drawing the same picture moved to where the region stands.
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
- A document remembers the notation it was read from, and goes back as it.

  **Adds.**

  - `DiagramDoc.notation` and the type `Notation` (`name`, with `type` and `variant` where the notation has them): where the document was read from. Readers set it and nothing else does. `fromMermaid` and `loadMermaid` give `{ name: 'mermaid', type }` with one of the types `toMermaid` writes, and for C4 the header as `variant`. `fromDrawio` gives `{ name: 'drawio' }`. Each part is a short word and not one of a closed list, so a later reader's word passes through this release whole. It is never drawn and never read by layout or validation. `coerceDoc` reads it, `validateDoc` and the JSON Schema hold its form (`NOTATION_RE`, `LIMITS.notationLength`), and the format page lists it.
  - `toMermaid(doc)` writes the Mermaid type the document was read from. A requirement or C4 diagram, a timeline, a user journey and a kanban board now go back as what they were with no type named, and a C4 diagram under the header it had. `options.type` still wins. A timeline with no notation is still known by its form.
  - When a document has been edited past the type it was read from, so that writing that type would leave out an element or a kind of field the type chosen from the document keeps, `toMermaid` writes the chosen type and says so in one `written-as` warning.
  - `drawsmith convert --to mermaid --type <type>` writes every document as the named Mermaid type. `--type` with `--to json`, or a type that is not one of the twelve, is a usage mistake (exit 2).
  - `Exporter.inputs` in the design system's export dialog: inputs of an exporter's own, beside the four picture options, which stay as they were. An input is a record tagged by `type`. `choice` is the one tag today (`ExportChoiceInput`: an `id`, a `label`, `choices` and `initial`, a value or a function of what is exported), and later tags can join without changing it. The dialog draws each as a row after the picture's rows and keeps what was chosen per exporter for the editor's life. The values reach `create` as `ExportContext.inputs`, typed `string | number | boolean` (`ExportInputValue`). `inputsFor` gives them to a dialog of a host's own. `ExportContext` in `@drawsmith/export/browser` gains `inputs` to stay equal.
  - The Mermaid exporter declares one input, `type`: the twelve Mermaid types by name (`mermaidType` and `mermaidTypes` in the editor's labels, English and Arabic; `EXPORT_MERMAID_TYPES`), starting at the type `toMermaid` would write for the diagram or the selection. The text and the list of what is lost follow the choice. Nothing is written to the document.

  **Changed.**

  - Replacing the diagram with an imported document (`replaceDoc`, `useImportDoc`) now carries `notation` and `oneSided`, which was missing, and clears each when the incoming document has none.
  - A document read from Mermaid or draw.io holds one more field than before, so stored expectations of whole documents gain `notation`.
  - A hand-built `ExportContext` needs `inputs`, `{}` for an exporter that declares none.
- An editor takes your kinds, and a kind brings its commands, its keys and what its things need.

  **Adds.**

  - `kinds` on `createDiagramStore`, `store.setLayouts`, `StoreState`, `createEditor`, `Canvas`, `EditorRoot`, the design system's editor and `session.setDefinitions`. An editor given a kind lays a document of that kind out by the kind's layout and edits it by the kind's `editing`, as a whole document and as a group beside other things. A changed list reaches a running session in place.
  - `Kind.commands`, written as a `KindCommands` from `@drawsmith/core/edit`. A command named `addAfter` in the kind `custom:timeline` is run as `custom:timeline/addAfter` by `runCommand`, `useCommand`, `useRunCommand`, a key or a menu. It is one undo step, `readOnly` refuses it, and it may name the switches it needs in `needs`.
  - `KindCommandContext` and `KindUnit`. A kind's command is given what every command is given, with `unit`: the unit's own document, nodes, lines, selection, region, direction and `newId`. It holds nothing drawn. A command that needs boxes takes them in its arguments, as the built-in commands do.
  - `REPLACEABLE_COMMANDS`: `deleteElements`, `duplicate` and `paste`. A kind's command under one of these names is the kind's own form of that built-in command. It runs in the built-in's place when everything the command acts on lies in one unit of the kind, whoever ran it, under the same switch.
  - `KindEditing.needs(unit, element)`: the ids in its unit an element cannot be without. Delete, cut, paste and text that arrives take away, in the same undo step, what their change would leave without something it needs.
  - `Kind.keys`, with `KindKey` and `KindKeys`: chords for the kind alone, each a command's name or a record with `args`, `repeat`, `when` and `platform`. `kindBindings(kinds)` in `@drawsmith/dom/edit` and `@drawsmith/react/edit` gives them as key bindings. An editor with no keymap of its own joins them after the default bindings, and `EditorRoot` joins them after the defaults and before your own list.
  - `kindCommandProblems(kind)` in `@drawsmith/core/edit`: what is wrong with a kind's commands and keys, as sentences. A key that names no command, a built-in name a kind may not give its own form of, and a command with no `run` are each named. `kindProblems` now also says when `editing.needs` is not a function.
  - The command line's `--pack` reads a pack's `kinds`, and `layout` lays out with them.

  **Changed.**

  - A key binding says where it applies with `kind`, which was `diagram`: `{ keys: 'Tab', command: 'addChild', kind: 'mindmap' }`. `KeyInput` and `KeyEventFields` carry `kind` too. It takes `mindmap`, `sequence`, or the name of a kind or layout of your own. There is no alias for the old name.
  - `commandRegistry` takes the kinds as a second argument.
  - `store.setLayouts` replaces `kinds` with the other two, so pass all three each time.

  **Not yet.** A kind's moves, handles, menus and looks are not read. The mind map and the sequence diagram are not kinds. Ids a kind keeps inside `meta` are not renamed when a copy is pasted, so a pasted element that needs an original names that original.
- A kind brings its own shapes in `Kind.shapes`. Wherever the kind is given in `kinds` they are drawn, measured, routed to and hit as a host's `shapes` are: in the editor, in `Diagram`, on a server, in `renderDiagram` and its PNG and PDF, and on the command line with `--pack`. A host that gives the kind needs no separate `shapes` for it. When a name is given twice, the host's shape is used, then the first kind's, and the one passed over is said once on the console. `shapesWithKinds(shapes, kinds)` is the joined list, for a host that calls the drawing steps itself. The workflow library's `steps.kind` brings its pack's shapes, and `shapes={steps.pack.shapes}` keeps working.
- A layout of your own is given what a built-in is, and can be the layout your documents get.

  **Adds.**

  - `LayoutOptions.previous`: the geometry drawn before, as `layoutDoc` was given it, so a layout of your own can keep what was drawn in place while a diagram grows.
  - `LayoutResult.edges`: routes of the layout's own, each used exactly as given. A line it leaves out is routed by the edge router, as every line was before, and a label box a route leaves out is set on the route. A route that cannot be drawn goes to the router with the new note `custom-route-unusable`.
  - `LayoutResult.notes` and `LayoutEngineNote`: what a layout wants its caller to know, which reaches the layout's notes as the new code `custom-layout-note`.
  - `LayoutEngine.editing` and `LayoutEditing` (`byPosition`, `bends`): what a document drawn by the layout keeps when edited. `editingOf` answers with it, so the editor shows bend, end and label handles and writes places only where the layout keeps them, and the commands that set them do nothing where it does not. A layout that says nothing is edited as before.
  - `defaultLayout` and `DefaultLayout`, a drawing option taken wherever `layouts` is (`renderDiagram`, `Diagram` and its hook, the server entry, `createEditor`, `Canvas`, `EditorRoot`, the Markdown plugins, the command line's `run`): the layout a document that names none gets, one name for every kind of diagram or one for each kind listed. The document is never changed. It is part of the fingerprint a prepared drawing carries, and the steps `measure`, `layoutDoc`, `routeDoc`, `buildScene`, `createDiagramIndex`, `createEditRouter` and `visibility` take it too.
  - `HostLayouts` (`layouts` and `defaultLayout` together), which `layoutOf`, `editingOf`, `placesByPosition`, `createDiagramStore` and a command's context take. `store.setLayouts` replaces them in place, and an editor given either writes it to its store.
  - `layoutOf(doc, host)` is now public in `@drawsmith/core/document`: the layout a document is drawn with, for a layout picker.

  **Changed.**

  - The radial layout is run as a layout engine, on the terms a host's own has. Its places and lines are the same. When a mind map has both a frame that cannot be drawn and a line that is not the tree's, the `empty-group` notes now come after `radial-not-a-tree`.
  - A layout engine's result may leave the nodes a folded branch hides without a position.
  - `setLayout` writes the host's default layout for a document as no layout at all, as it does the engine's own choice.
- Adds the `icon-not-drawn` warning. A node that names an icon no icon set draws, because no set was given, none has the name or its glyph cannot be drawn, was drawn without one and nothing said why. `measure` now gives one note for each such icon name, with the nodes that use it, and it reaches `renderDiagram`'s warnings, the viewer, the editing session and the command line's problems as `font-not-measured` does. A sequence diagram's actor is not reported, since it has a figure of its own. `drawsmith render` and `drawsmith layout` now draw with the built-in icons of `@drawsmith/icons`, as they measure with the bundled fonts, and `icons` given to `run` from code replaces them.
- Adds the `shape-not-drawn` warning. A node whose shape is `custom:<name>` was drawn as a plain rectangle wherever no definition for that name was given, and nothing said why. `measure` now gives one note for each such name, with the nodes that use it, and it reaches `renderDiagram`'s warnings, the viewer, the editing session and the command line's problems as `icon-not-drawn` does. The node is still drawn as the rectangle.
- Auto layout and Tidy up leave swimlanes as they are. A diagram with lanes, or a selection that reaches one, is left exactly as it was, since laying it out would take the lanes apart, and `laneRefusal` in `@drawsmith/core/edit` says why with the note `lanes-kept`. `autoLayoutRequest` gives nothing to lay out, `canTidy` says false, and `drawsmith layout` writes nothing for such a document and reports the note. This holds until a layout for lanes exists.
- The command line reads files of pages (`.drawsmith`, or a `.json` file that holds one). `render` writes a picture for each page, named after the input and the page (`flow.Overview.svg`), or with `--to pdf` one PDF of every page, its links between pages jumping inside it and the page names as bookmarks. `--page` picks one page of `render` and `convert` by its id, its name or its place. `convert` reads a draw.io file of several pages into a file of pages (`flow.drawsmith`), and writes a file of pages to draw.io whole or to Mermaid a text for each page. `check` checks every page and `layout` writes places into each page. Problems about a page name it, in the printed line and as `page` in the `--json` report, whose `reportVersion` stays 1.
- `drawsmith convert` reads draw.io files.

  - `.drawio`, `.drawio.xml` and `.xml` files, and standard input that starts with `<` (or draw.io's clipboard text), are read with `fromDrawio`: `--to json` writes the first page as a document, `--to mermaid` writes it as Mermaid through the document. Every warning names the cell it is about.
  - New problem codes: `not-drawio`, for XML that is not a draw.io diagram, and `convert-first`, which `render`, `check` and `layout` give for a draw.io file.
- A group can stack its members in a column or a row, and a Mermaid kanban board is read as such stacks, so its cards and columns can be reordered, moved and added in the editor and written back in their new order. A mind map line offers no ends.

  **Adds.**

  - The stack rule, `DiagramGroup.layout` named `stack` (`{ name: 'stack', axis, gap }`: `axis`, `down` or `across`, and `gap`, 16 when absent): the group places its members one after another, its nodes in `nodes` order and then the groups in it in `groups` order. `across` runs right to left when the document's `direction` is `RL`. Hidden nodes take no room and a backdrop is never a member. A member carries no place of its own: an `x` or `y` on it is ignored, and the editor writes none. The group's own stored bounds say only where it stands, and its size always follows its members, with an empty stack drawn as an empty frame that takes a drop. The field is optional and coerced, and its axes are `StackAxis` and `STACK_AXES` from `@drawsmith/core`, a list that may grow. There is no second way to order members: the order of the document's lists is the order of the stack.
  - `stackOf(doc, id)` in `@drawsmith/core/document`: the stacking group that directly holds an element, the one answer layout, the session and the commands ask.
  - A document whose every visible node has a place or is a member of a stack is drawn from positions with its stacks seated, and loads no layout engine. In every other layout each outermost stack is seated on its own first and is then one box of its size to that layout, so a board keeps its look inside a tree, a mind map or a layered diagram.
  - `setGroup` takes `index`, a turn among the members of a stacking group. Elements already there move to it too. Going into a stack takes an element's place away, and leaving one gives it the place it is drawn at, read from `boxes`.
  - `setStack` (`SetStackArgs`: `ids`, `axis` and `gap`, with `boxes`) makes groups and frames stack, stop, or change the way they stack, as one undo step. A group that starts stacking takes its direct members in the order they are drawn along the axis, read from `boxes` (top to bottom for `down`, left to right for `across`, right to left in an `RL` diagram, its nodes before its groups as in every stack), takes their places away, and keeps the corner it is drawn at when it has no bounds of its own and no stack holds it. `axis: null` stops it and gives each direct member the place it is drawn at, so nothing moves. A new axis or gap keeps the order. Choosing `down` leaves `axis` unwritten, and `gap: null` gives back the default. Locked groups are left alone, and so is a diagram whose layout sets every place itself (`editingOf(doc).byPosition` false). It belongs to no switch, as `setGroup` does not. The editor's words name its steps in English and Arabic, and the registry's inspector offers it as a Stack row of None, Down and Across with a Gap field.
  - `addNode` takes `index` too: a node added into a stacking group takes that turn with no place. With one card selected, a node added with no point goes right after it, and with a stacking frame selected, at its foot. A node placed by a click, dragged in from a palette or typed with the text tool inside a stacking frame takes the turn under the pointer.
  - `frameSelection` with one column of a row selected adds an empty column after it, stacking as it does, titled Frame.
  - The editing session drags a member of a stack as a gesture of its own: the document holds still while the dragged member's ghost follows the pointer, the stack it would land in is outlined and a short line shows the gap it would take. Let go and it is one `setGroup` with `index`, so a card reorders in its column or goes to another one, and a column goes among the columns. Over no stack it goes onto the canvas where it was let go. Several selected members go together in their document order, a locked one declines, and nothing snaps.
  - `DocEditing.ends`: whether a line's ends are drawn as the document says, its arrowheads and the side and place where each end meets its node. False in a mind map, true everywhere else. The inspector's Ends section and arrowhead choices ask it, so neither is shown for a mind map line.
  - `styleOf(doc, ids, host)` takes the host's layouts as an optional third argument, and leaves a line's `fromHead` and `toHead` out where `editingOf(doc, host).ends` is false. `useStyle` passes the store's.
  - `describeDoc` says a stacking group as a column or a row holding its members in order, and says that places written on stack members are ignored when a document has them.
  - A history step of `setGroup` that left every element in its group and only gave it another turn records the value `reordered`, and the editor's words say "Reordered" in English and Arabic.

  **Changed.**

  - A Mermaid kanban board is read as a group `board` that is not drawn and stacks its columns across, 32 apart. Each column is a frame titled with its name that stacks its cards down, and each card is a plain node in it, 240 wide. There is no header node, no hidden line and no `layout`, so the board is drawn without a layout engine and edited as any document of stacks. A column keeps its Mermaid id, and one with none, or with an id already taken, is `column:<n>`. A card keeps its id or `node:<n>` as before. A column with no card is drawn.
  - `toMermaid` writes a board's columns in the order of their frames and each column's cards in the order of the nodes. A column with no Mermaid id of its own is written by its title. A node in no column is still written as a column of its own. The other Mermaid writers report a group's `layout` as dropped.
  - `drawsmith layout` keeps a stacking group's bounds and writes no place for its members.
  - A group with no place of its own that holds no node with a place is not moved by `moveBy` or a drag, as a node without a place already was. A frame in a mind map can no longer be dragged into another frame.
  - Moving, nudging, `align`, `distribute`, `resize`, `resizeBy`, `matchSize`, `resizeSelection`, `tidy`, auto layout and the paint order commands leave stack members alone, a click stops at a stacking group, and a stack and its members have no resize handles.
  - `useEdgeEnds` gives `from` and `to` as null for a line whose diagram sets no ends (a mind map's).
- A host's own shapes survive an export as far as the format allows, and a format that loses something says what. Nothing is removed or renamed, and a document with no host shape exports exactly as before.

  **Adds.**

  - `ShapeDefinition.standIn`: the built-in shape a node of a host's shape stands in as where the shape itself cannot be, such as Mermaid. Absent: `rect`. A name that is not a built-in shape refuses the list with the definitions' other faults. Nothing is drawn differently: a reader without the definition still draws a rectangle, since the document names only the host's shape (the stand-in is the definition's, not a field of the document).
  - `toMermaid(doc, { shapes })`: `ToMermaidOptions` takes `shapes` as every consumer does (it extends `Pick<DrawingOptions, 'shapes'>`). Each host shape is written as its stand-in's Mermaid shape, with one warning per shape under the new code `stand-in`, whose `hostShape` (`HostShapeLoss`) names the stand-in, the shape's nodes, those whose settings under `meta` are not carried and those whose lines end at the shape's own named points. Those settings and points are said there and no longer as `dropped`.
  - In every type with classes (flowchart, class, ER, state, mind map), the shape's name travels as the class `drawsmith-custom-<name>`, which `fromMermaid` and `loadMermaid` turn back into the shape wherever no `classDef` defines it, so a round trip through Mermaid keeps the shape though not its settings. Sequence and architecture diagrams have no classes, and their `stand-in` warning says the name is lost.
  - `drawsmith convert --to mermaid` writes with the `shapes` given to `run`.
  - `@drawsmith/export/browser`: `ExportGrade` (`whole`, `nearest`, `own`), restating the registry's, and `PngExporter.grade`, which is `whole`: a picture keeps everything drawn. `ExportContext.shapes`, the host's shapes as the editor draws with them, as the registry's context now gives them. The gallery's type check holds the two `ExportGrade`s equal, as it does the contexts.

  Lineweight's editor in `registry/`: `Exporter.grade` says how much of a diagram an exporter keeps (absent: `whole`; the editor's JSON and SVG are `whole`, its Mermaid `nearest`), and for one that is not whole the export dialog heads its warnings as what the format will not keep; a whole one's are Notes. The dialog gives exporters the host's `shapes` in `ExportContext`, and its Mermaid writes each host shape as its stand-in and lists before the download, from the writer's own `stand-in` warnings, at most one line for each kind of loss over all the host's shapes together: the nodes drawn as plain shapes (naming which become which built-in while there are few), and those whose settings, connection points and shape names are not carried (`mermaidLosses`; `EditorLabels.exportLostShape`, `exportLostSettings`, `exportLostPorts` and `exportLostName`, English and Arabic, and `ExportStandInGroup`). `defaultExporters` takes the editor's name for a shape as its second argument.
- Reading a document written as JSON text is `fromJson` in `@drawsmith/core/json`, named for the format it reads as `fromMermaid` and `fromDrawio` are, with `FromJsonOptions`, `FromJsonResult`, `JsonRead`, `JsonEmpty`, `JsonInvalid` and `JsonWarning`.

  Every command of `drawsmith` takes `--from <format>` with the same list, `mermaid`, `json`, `drawsmith` (a file of pages, as a `.drawsmith` file holds), `drawio` or `plantuml`, described once among the options for every command. Before, only `convert` took it. `render`, `check` and `layout` still send draw.io files and PlantUML to `convert` with `convert-first`.
- One word for each thing across the public surface. This breaks code that uses any of the old names below; nothing draws or behaves differently. Lineweight's editor in `registry/` and the four examples are updated with it.

  **Renames.**

  Icons, labels and titles:

  - `EditorRoot iconLibraries` → `icons`, the same `IconSet` every other consumer takes. `IconLibrary` is removed: a set carries its own `label` and `names()`, and `combineIcons(sets)` (from `@drawsmith/react/edit`) makes several into one, which `useIcons` still lists apart. `IconChoices.id` is removed.
  - `CommandEntry.title` → `label`, as every other command's shown words are.
  - `Diagram label`, `Canvas label`, `StaticDiagram label` and `ServerDiagram label` → `title`, the accessible name, as `renderDiagram`, `renderSvg` and the command line call it.
  - `stepTitle` → `stepLabel`, `StepTitle` → `StepLabel`; the registry's `HistoryStep.title` and `HistoryRow.title` → `label`.
  - `CommandValue.labels` → `searchLabels`.

  Colours and fonts in PNG and on the command line:

  - `colorMode` → `colors` as an option of `flattenSvg`, `preparePng`, every entry's `renderPng` and `renderDiagramPng` (still `'light'` or `'dark'`). `getColorMode()` and `ExportContext.colorMode`, which hold a mode already resolved, keep their names.
  - `@drawsmith/export/node`'s `fonts` (drawn after the bundled ones) → `fallbackFonts`. The wasm entry's `fonts`, which are every font it draws with, and the browser entry's `fonts`, the page's faces to embed, keep their names.
  - `drawsmith render --font <file>` → `--fallback-font <file>`.

  Handles, slots and definitions:

  - `HandleMark` → `ResizeHandle`, `PortMark` → `PortHandle`, `EndMark` → `EndHandle`, `BendMark` → `BendHandle`, `ConnectMarks` → `ConnectOverlay`, `RefusedMark` → `RefusedNode`; "mark" is left to a host's words on an element.
  - The registry's `EditorShell mark` and `EditorToolbar mark` (the logo) → `logo`.
  - The measured `NodeText.mark` (`'actor'`) → `figure`.
  - The registry's `ShellPart` → `SlotContent`, and its `partOf(doc, ids)` → `selectionDoc(doc, ids)`; "part" is left to a drawn piece.
  - `EditorParts` → `EditorBaseOptions`, `SessionParts` → `SessionDefinitions`, `session.setParts` → `setDefinitions`, `OverlayParts` → `GestureOverlay`, `PartsError` → `DefinitionsError` (its message says "These definitions cannot be used").

  Shapes, kinds and options:

  - `ShapeDefinition.group` → `category`, and `useShapes()`'s `group` → `category` (its "must be a string" problem names `category`).
  - The registry's `ShapeGroupName` → `ShapeCategoryName`, with the engine's own names (`state`, `custom`) in place of `states` and `own`, and `EditorLabels.shapeGroups` → `shapeCategories`.
  - The registry's `ElementKind` → `ElementKindName`.
  - `@drawsmith/cli`'s `RunOptions` → `CliRunOptions`.

  Exporters:

  - The registry's `ExportFormat` → `Exporter`, `defaultExportFormats` → `defaultExporters`, and the `exportFormats` of `EditorShell` and `Editor` and the `formats` of `ExportDialog` → `exporters`.
  - `@drawsmith/export/browser`'s `pngFormat` → `pngExporter`, `PngExportFormat` → `PngExporter`, `PngFormatOptions` → `PngExporterOptions`, `PngExportContext` → `ExportContext`, `PngExportOption` → `ExportOption`: the same names as the registry's, whose shapes they restate.

  The element list:

  - `useLayers` → `useElementList`, `LayerItem` → `ElementListItem`, `LayersValue` → `ElementListValue` (its `move` → `reorderByOne`), `LayerMemory` → `ElementListMemory`, `LayerTreeOptions` → `ElementTreeOptions`, `layerTree` → `elementTree`.
  - The commands `moveLayer` → `reorderByOne` (`MoveLayerArgs` → `ReorderByOneArgs`) and `reorderLayer` → `reorderElement` (`ReorderLayerArgs` → `ReorderElementArgs`), with their names in `Labels.commands` and `Labels.steps`. "Layer" is kept for the named document layers the format will have.
  - The registry's `EditorLabels.layers` and `noLayers` → `elements` and `noElements`.

  Attributes the engine writes, now all `data-drawsmith-*`:

  - `data-theme` on the viewer's, the canvas's and the server's roots → `data-drawsmith-mode`. `theme.css`, a scoped theme and the session read it beside a page's own `data-theme` and `.dark`, which still work as before.
  - `data-far` → `data-drawsmith-far`, `data-grid` → `data-drawsmith-grid`, `data-focus` → `data-drawsmith-focus`, the canvas's `data-busy` → `data-drawsmith-busy`, the grid's `data-grid-mark` → `data-drawsmith-grid-tick`.
  - The overlay's `data-id` → `data-drawsmith-outline`, `data-handle` → `data-drawsmith-handle`, `data-bend` → `data-drawsmith-bend`, `data-index` → `data-drawsmith-bend-index`, `data-refused` → `data-drawsmith-refused`, `data-port` → `data-drawsmith-port`, `data-node` → `data-drawsmith-port-node`, `data-end` → `data-drawsmith-end`.
  - `data-drawsmith-interactive`, which a host puts on content that takes its own pointer and keys, → `data-drawsmith-own-input`.

  Earlier renames, with no changeset of their own:

  - `connectionRule` → `canConnect`, `ConnectionRule` → `CanConnect`, `ConnectionQuestion` → `CanConnectQuestion`, `ConnectionAnswer` → `Answer`, `setConnectionRule` → `setCanConnect`, `getRefusal` → `getConnectionRefusal`.
  - `ignoreLocked` → `ignorePolicy`, on `store.run` and on a command's context.

  **Removes.**

  - `useCommandValues(calls)`: `useCommands(calls?)` gives many commands with arguments, or every command.
  - The session's `delete` and `nudge` actions, from `EditorAction` and `Labels.actions`: Delete, Backspace and the arrows run the `deleteElements` and `moveBy` commands.
  - `EditorOptions.textEditable` is internal; `abilities.editText` is the switch a host gives.
  - `pngFormat`'s `of`, `margin`, `scale`, `colorMode` and `background`: the export dialog chooses them and gives them in the context.

  **Adds.**

  - `drawsmith render --font-set <module>` and `drawsmith layout --font-set <module>`: a module whose default export, or `fontSet` export, is a font set made with `createFontSet` (the faces `drawsmith font add` writes go into one). Labels are measured and drawn with it, and a PNG draws with its files, as a `fontSet` given to `run` from code now does too.
  - `IconSet.label`, `IconSet.names()` and `IconSet.sets`, and `combineIcons`.
  - On an exporter: `options` (the dialog's choices it takes, as `ExportOption`s: `background`, `colors`, `scale`, `marks`), `maxPixels` and `maxSide`. In its context: `scene` (the picture the dialog's preview is of), `background` and `scale`, beside `colorMode`, which is now the colours the dialog chose.
- PlantUML opens as documents.

  **Adds.**

  - `@drawsmith/core/plantuml`, an entry of its own, with `fromPlantUML(text)`: sequence, class, activity (the current syntax), state, component, deployment, use case and entity relationship diagrams, mind maps (`@startmindmap`) and work breakdowns (`@startwbs`) read into documents of the kinds Drawsmith already draws. It gives `ok` with the PlantUML `type`, the document and its `warnings`, `unsupported` with the type for one that is not read (Gantt charts, JSON, YAML, timing diagrams, wireframes, object diagrams and the rest), or `empty` (`empty`, `not-plantuml`). It never throws. A line it does not understand is a warning with its line and column and is skipped. The document's `notation` is `{ name: 'plantuml', type }`.
  - `@drawsmith/core/plantuml/load`, with `loadPlantUML(text)`: the same result as a promise, loading the reader for one type only when a diagram of that type arrives.
  - Its types and lists: `FromPlantUMLResult`, `PlantUMLImported`, `PlantUMLUnsupported`, `PlantUMLEmpty`, `FromPlantUMLOptions`, `PlantUMLType` with `PLANTUML_TYPES`, and `PlantUMLWarning` with `PlantUMLWarningCode` and `PLANTUML_WARNING_CODES`.
  - Colours written on an element and the fill, outline and text colours of `skinparam` are kept. Other styling gives one warning for each kind of thing. The preprocessor is not run and nothing is fetched: each `!include`, `!define`, `!procedure`, `!theme` and variable is a warning.
  - `drawsmith convert` reads `.puml`, `.plantuml` and `.pu` files, and text with an `@start` line, and takes `--from` to say what every input holds. `render`, `check` and `layout` answer PlantUML with `convert-first`. New problem code: `not-plantuml`.
  - Pasting PlantUML into the editor adds it beside the diagram. `ClipboardResult.format` gains `plantuml`.
- Adds `--pack <module>` to `render`, `layout`, `check` and `convert`. The module's default export, or its export named `pack`, is a pack: an object with any of `shapes`, `layouts`, `rules`, `commands` and `icons`. A render from a shell then draws your own shapes and icons, `layout` lays out with your layouts, `check` runs your rules and `convert --to mermaid` writes each of your shapes as its stand-in, none of which the command line could be given before. The flag may repeat, the packs joined in the order given as `combinePacks` joins them, after any lists given to `run` from code. A pack's icons are drawn before the built-in ones. A module that cannot be loaded or exports no pack is a usage mistake (exit code 2). The module is imported and run with the rights of whoever runs the command, so name only a file you trust.
- A diagram as a PDF with real text, in pages, workers, Node and Bun alike.

  **Adds.**

  - `@drawsmith/export/pdf`, one entry for every place: `renderPdf(svg, options)` gives `{ pdf, width, height, warnings }`, and `renderDiagramPdf(source, options)` gives `renderDiagram`'s statuses with `pdf` in place of the SVG. They mirror `renderPng` and `renderDiagramPng`. Shapes, lines, colours, opacity, shadows and turned items are drawn as vectors, links become links, and text is set in the fonts it was measured in, embedded and cut down to the letters used, so it can be searched and copied. Arabic and mixed directions are ordered by the Unicode bidirectional algorithm and shaped by HarfBuzz, and a line set right to left carries its text in the order it was written.
  - `paper`: `fit` (the diagram's own size), a sheet by name (`a4`, `letter` or `a3`) or `{ size, orientation, margin }`. `PdfPaper` is its one type, and `PAPER_SIZES` the one list of sheets the exporter's paper input and `--paper` offer.
  - `title`, `lang`, `date` and `fontFolder` options, and `fallbackFonts` as the server's PNG takes them.
  - `PdfWarning` with the codes `glyph-missing`, `font-variable` and `font-unreadable`, and `MissingHarfBuzz`.
  - `pdfExporter(options)` for the editor's export dialog, with a paper row of its own whose words are `PDF_PAPER_WORDS` and, in Arabic, `PDF_PAPER_WORDS_AR`.
  - `drawsmith render --to pdf`, with `--paper fit|a4|letter|a3`. `--fallback-font` now applies to PDF as well as PNG.

  **Needs.** `harfbuzzjs`, an optional peer of `@drawsmith/export` (and already one of `@drawsmith/cli`), loaded only by the PDF entry on the first PDF with text. Without it the PDF functions and the command say to install it. `bidi-js` and `fflate` are new dependencies, loaded only by the PDF entry.

  **Not yet.** One page only, RGB only, no tagged PDF or PDF/A, OpenType fonts with PostScript outlines embedded whole, and a variable font drawn at its default instance.
- A document can be written as a draw.io file. Nothing is removed or renamed.

  **Adds.**

  - `@drawsmith/core/drawio/write`, an entry of its own, so a page that only opens draw.io files never loads it: `toDrawio(doc, options)` gives `{ text, warnings }`, one page of uncompressed XML that draw.io opens as it is, and never throws or rejects. The document is laid out first, as a picture of it is, so every node, frame and line is written where the picture draws it, with the bends of each line and where its labels sit. `ToDrawioOptions` takes the drawing options every consumer takes, `measurer`, and `themeColors` (on unless false), which writes the colours the picture draws for everything the document leaves to the theme, so the file looks in draw.io as the picture does. The same document gives the same bytes every time.
  - Shapes, arrowheads and routing are written from the reader's tables turned round (`writeShape`, `writeHead` and `writeRouting` beside the rows in `drawio/tables.ts`), so `fromDrawio(toDrawio(doc).text)` gives the document back, placed, but for what a warning names. Frames and groups are containers with their members inside them, a node with compartments is a class box, a turned node keeps its angle as `rotation`, hidden and locked parts and links are written as draw.io has them, and a host's shape is written as its stand-in.
  - `DrawioWriteWarning`, `DrawioWriteWarningCode` and `DRAWIO_WRITE_WARNING_CODES`: `dropped`, `approximate`, `stand-in`, `not-reimported` and `internal-error`, each naming the element it is about.
  - `drawsmith convert --to drawio` writes Mermaid files and documents as `.drawio` files, laid out as `render` lays them out, with the shapes given to `run`.

  Lineweight's editor in `registry/`: the export dialog offers draw.io (`.drawio`) beside Mermaid, loading the writer only when it is chosen and listing what draw.io will not keep before the download (`EditorLabels.formatDrawio`, English and Arabic).

### Fixed

- A line bent by hand keeps its bends when one of its nodes moves or is resized.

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
- `drawsmith font add --format js` now names the module it writes `.mjs`, such as `atkinson-hyperlegible-400.mjs`. It is an ES module, and as `.js` in a project whose `package.json` does not say `"type": "module"` Node printed a warning about the module type each time a font set imported it. `buildFontModule` in `@drawsmith/cli/font` gives the same `.mjs` name as `fileName`. A name given with `--out` is kept as given. A `.js` file of the same name from before is left as it was, and the command says to import the `.mjs` file in its place.
- `drawsmith --help` and `drawsmith render --help` now say that `render` draws SVG, PNG or PDF, and which file each gives (`flow.svg`, `flow.png` with `--to png`, `flow.pdf` with `--to pdf`). They said it wrote SVG files only. The README's `render` section says the same, with `--paper` and PDF output.
- `render --to png` and `--to pdf` print what the PNG renderer and the PDF writer say about a drawing: `glyph-missing` for characters drawn as empty boxes, `font-unreadable` for a font that could not be read, and the PDF's `font-variable`. They are warnings like the command's others, in the lines, the `--json` report and GitHub annotations, and each is said once for a file drawn in several colour modes.
- A kind of your own now says what the editor and a screen reader show of it. `label` names the kind and `words` holds its other words, its commands' names among them, which a host translates under `labels.kinds`. `nodes` are offered on the tool rail, `menu` rows lead the context menu of the kind's own things, and `panel` rows add typed fields to the inspector (`switch`, `number`, `text` or `choice`), each read with `read(element, unit)` and written through a command as one undo step. `describe` adds sentences to the description, and `rules` run with `runRules(doc, rules, { kinds })` over each unit of the kind. With `extends`, `words`, `nodes` and `rules` are merged by name and `null` takes an entry out. The new hooks are `useKindMenu`, `useKindPanel` and `useKindNodes`. A kind's command no longer takes a `label`: its name comes from the kind's `words`. `createEditor` lays a kind's label and words under the host's labels as `EditorRoot` and `Canvas` do, so an editor with no framework shows them too.
