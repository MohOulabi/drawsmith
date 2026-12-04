# Compatibility

What a program built on Drawsmith can rely on from one release to the next, and what it cannot.

## Today: before 1.0

Every package is private and at version `0.0.0`; nothing is on npm. Until 1.0 anything on this page may change in any commit: names, options, the document format and the drawn output. What follows is the promise that starts with 1.0. It is written down now so that the code is held to it before the first release, and `scripts/compatibility.test.ts` already holds this page to the code (see the end).

Fields whose meaning has changed before 1.0, for documents written earlier:

- **`locked` on a group** now locks everything the group holds, at any depth. A member inside a locked frame, plain group, stack or region is refused in the editor as a locked node is, whatever its own `locked` says, and nothing can be added to such a group, dragged into it or out of it, or put in another order in it. A line a locked region draws is locked with it. Before, a locked group held only itself, and its members could still be renamed, moved and deleted one by one. `lockedBy` in `@drawsmith/core/svg` gives the answer. Ops and a program's own edits are still not held back by it.

## Version numbers

Each package has its own version, and from 1.0 each follows semantic versioning:

- A **major** release may break code written against the one before. Its changelog lists every rename and removal.
- A **minor** release adds and never breaks: new exports, new optional options and fields, new commands, and new values in the closed lists below.
- A **patch** release fixes faults and changes nothing a program is meant to rely on.

What "break" covers: the exported names and their types, the options a function or component takes and what they mean, the document format, the attributes, classes and variables listed under the drawn output, and the codes of warnings and notes. It does not cover:

- **Where things are drawn.** A fresh layout, an edge's route and a label's place may improve in any release, minor and patch included. A document that holds its own positions keeps them; only what the engine works out may move.
- **The bytes of an SVG, PNG or PDF.** Within one release the same input gives the same bytes in Node, Bun and the browsers the checks run; between releases they may differ.
- **Wording.** Messages, descriptions for screen readers and the editor's default words may be reworded in any release. Codes are what a program reads; a message is for a person.
- **Sizes and timings,** which are budgets the repository keeps, not promises.

## The document format

A document is at format version 1 (`version: 1`). Its types and their comments, in `packages/core/src/model/types.ts`, are the definition of the format, and the published JSON Schema (`@drawsmith/core/schema.json`) carries the same comments.

**Adding to it.** Later 1.x releases add fields and closed-list values without changing `version`:

- A new field is optional, and leaving it out means exactly what the document meant before the field existed. Its default is its absence.
- A field's type is never widened. Where a field needs more than its type allows, a sibling field is added beside it.
- A new value in a closed list (a shape, an arrowhead, a routing) is added in a minor release and listed below.
- Only a change to what an existing field means gets a new format version, with a step that carries version 1 documents across.

**Reading what you do not know.** Strict validation (`validateDoc` in `@drawsmith/core/validate`) refuses any key or value it does not know, so it is for documents your own code wrote. A document that may come from a newer release is read with `coerceDoc`, which never throws, always returns a valid document, and keeps what it cannot read:

- An unknown field, or an unknown value in a closed list, is kept under the element's `meta.$drawsmith` in the element's own shape (`{ "meta": { "$drawsmith": { "shape": "blob" } } }`), and the field takes its default meanwhile: a node of an unknown shape is drawn as a `rect`.
- When an item of a list (`waypoints`, `branches`, `compartments`) holds something unknown, the whole list is kept there once, as written, beside the list read from it.
- An edge whose end names another edge is left out of the drawing and kept under the document's `meta.$drawsmith.edges` with its place in the list.
- A value of the wrong type for a field it knows is dropped. That is why fields are never widened.

**A node's icon and its label are one block.** The icon stands above the label, or before or after it (`style.iconPlace`, added since the first release), `style.iconGap` apart, and the block is placed in the node by `style.align` and `style.valign`, in the middle both ways by default. `style.iconGap` is the room between the icon and the label. A shape whose definition says `icon: false` (words alone, the parts of a sequence diagram, a figure with its label under it) draws no icon, and a node of such a shape that names one is drawn without it.

**Like arrows on one point merge.** Ends of like lines (the same mark at that end, dash, stroke width and routing) written on the same side and place of one node (`toPort` with `toAt`, or `fromPort` with `fromAt`), or on the same named port, are drawn as one line into the node with one mark. Before this, only arrow tails, triangles, diamonds and an org chart's lines did so, and other arrowheads on one point were drawn on top of each other with their own corners. No field was added: an older release draws the same ends on one point, heads on each other.

**A text element keeps a height it was given.** A node of shape `text` is as tall as its words, or as tall as its `h` when that is more, and its words are placed in that room by both alignments.

**Icons a document carries.** `icons` on the document (added since the first release) is a list of glyphs as checked path data, never SVG markup: each has an `id`, a `viewBox`, one to 64 `paths` and, for a logo, `colors: 'keep'`. A node draws one by naming it `doc:<id>`, so the diagram draws the same on a page, on a server and in every export with no icon set given. A document carries at most 256, each path's data is at most 32,768 characters of SVG path commands and numbers, and ids are unique among them. The editor names an icon it adds by its content, so the same glyph is kept once however many nodes draw it, takes out icons no node draws when another is added, and brings the icons copied nodes draw into the document they are pasted into. A reader from before the field keeps it under `meta.$drawsmith` and draws those nodes without an icon.

What is kept travels through every edit and is written back on save, so a document survives being opened, edited and saved by an older release. A release that knows a kept field puts it back (`lifted-kept-value`); when the element has since been given a value of its own, that value wins and the kept one goes (`dropped-kept-value`). The rules are in `packages/core/src/coerce/lift.ts`, and the core package's README says them in full.

`coerceDoc` returns only values the running release knows. A program that keeps documents in a database of its own and reads the fields itself meets newer values only through documents it did not pass through `coerceDoc`.

## Closed lists that may grow

A closed list is a set of values a type allows: a union of string or number literals, or a tuple of them written `as const`. Some are values a program gives (an option); others are values the engine hands back (a status, a warning code, a part of a drawing). Every closed list a published entry reaches is in the tables below.

**May grow** means a minor release may add a value. Then:

- A list you give from: nothing changes for you. You never pass the new value until you choose to.
- A list you read from: your code meets a value it was not written for. Give every `switch` and lookup over it a branch for a value it does not know, as each row says, and do not end it with a check that the value is `never`: that turns a minor release into a compile error.

**Fixed** means the list is complete as it is (the four sides of a box, the two ends of an edge), and a new value would be a major release.

Each list is named by its type or constant, or, where it is written in place, by where it is written: `Owner.member` for a property and `function(param)` for a parameter.

### The document

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `BuiltinShape`, `BUILTIN_SHAPES` | `packages/core/src/model/types.ts`, `constants.ts` | May grow | Draw it as `rect`, which is what `coerceDoc` reads it as. A shape of a host's own is `custom:<name>` and is never in this list. Added since the first release: `text`, words with no box, which a reader before it draws as a rectangle round the same words: the words still read, with a box the author did not draw; and `initial`, a start drawn as a filled disc, which a reader before it draws as a small rectangle. |
| `ArrowHead`, `ARROW_HEADS` | same | May grow | Treat it as the field's default: `none` at `fromHead`; at `toHead`, `solid`, or `open` for async and return messages. These are the built-in heads. A later release may also let a host name heads of its own as `custom:<name>` (see Reserved names), so read `fromHead` and `toHead` as a name that may be neither in this list nor known to you. |
| `Routing`, `ROUTINGS` | same | May grow | Treat it as `orthogonal` (`curved` in a radial document). These are the built-in routings. A later release may also let a host name routings of its own as `custom:<name>` (see Reserved names), so read `routing` as a name that may be neither in this list nor known to you. |
| `EdgeVariant`, `EDGE_VARIANTS` | same | May grow | Treat it as `flow`. |
| `MessageType`, `MESSAGE_TYPES` | same | May grow | Treat it as `sync`. |
| `DiagramKind`, `DIAGRAM_KINDS` | same | May grow | Treat it as `free`. The kind is a hint and never changes what is valid. |
| `BuiltinLayout`, `LAYOUTS` | same | May grow | Lay the document out as `layered`. A layout of a host's own is `custom:<name>`. |
| `PaletteKey`, `PALETTE_KEYS` | same | May grow | Use the theme's default colour for the element. A new key brings its own `--drawsmith-<key>` variables. |
| `FontKey`, `FONT_KEYS` | same | May grow | Use `sans`. |
| `FontWeight`, `FONT_WEIGHTS` | same | May grow | Use the nearest weight you have. |
| `Direction`, `DIRECTIONS` | same | Fixed | |
| `Side`, `SIDES` | same | Fixed | |
| `Align`, `ALIGNS`, `VAlign`, `VALIGNS` | same | Fixed | |
| `LoopSide`, `LOOP_SIDES`, `NoteSide`, `NOTE_SIDES` | same | Fixed | |
| `GROUP_LAYOUTS` | same | May grow | Treat the group as a plain group: lay its members out as you lay out any node without a position. `coerceDoc` keeps a group's whole `layout` under `meta` when it does not know the name. A rule of a host's own is `custom:<name>`. |
| `StackAxis`, `STACK_AXES` | same | May grow | The `axis` of a stack (`layout: { name: 'stack', axis }`). Treat the group as not stacking: lay its members out yourself. A stack's members carry no `x` and `y`, so a reader that does not know the axis places them as it places any node without a position. A group written with the older `stack: { axis, gap }` is read by `coerceDoc` as `layout: { name: 'stack', axis, gap }`, with a `converted` note. |
| `IconPlace`, `ICON_PLACES` | same | May grow | Draw the icon above the label, the default. |
| `IconPath.paint` | `packages/core/src/model/types.ts` | May grow | Fill the path. It is the paint of one path of a glyph, in an icon set and in an icon a document carries. |
| `GridStyle` | `packages/core/src/commands/document.ts` | May grow | No grid, as the editor reads `meta.editor.grid`. |
| `OpName` | `packages/core/src/ops/types.ts` | May grow | An op of a kind your code does not know: pass it on, or store it, as it is. |

A document's `notation` (`Notation` in `@drawsmith/core`) says where it was read from, in words and not in a list: `name`, `type` and `variant` may each be any short word a reader gives, so the test below does not see them. The readers of this release give the name `mermaid` with one of the `MermaidWriteType` names as `type` (and for C4 the header as `variant`), the name `drawio`, and the name `plantuml` with the PlantUML type read as `type` (`sequence`, `class`, `activity`, `state`, `component`, `deployment`, `usecase`, `er`, `mindmap` or `wbs`). A later reader may give other words, and a host's reader its own. Treat a name, a type or a variant you do not know as absent, and keep it when you write the document. The record may gain fields in a minor release, each optional.

### Warnings and notes

Every warning and note carries a `code` from one of these lists and a `message` in words. Codes are stable: one is never renamed or reused for something else. New ones arrive in minor releases.

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `MermaidWarningCode`, `ImportWarningCode`, `IMPORT_WARNING_CODES`, `ParseWarningCode` | `packages/core/src/mermaid/warnings.ts`, `mermaid-parser/types.ts` | May grow | Show its `message` with its `severity`. A `too-many-warnings` warning also carries `count`, how many more were found and not listed. |
| `WriteWarningCode`, `WRITE_WARNING_CODES` | `packages/core/src/mermaid/write/common.ts` | May grow | Show its `message`. A `stand-in` warning (a host's shape written as the built-in it stands in as) also carries `hostShape`, for an interface that says it in its own words. |
| `PlantUMLWarningCode`, `PLANTUML_WARNING_CODES` | `packages/core/src/plantuml/warnings.ts` | May grow | Show its `message`; every warning carries the line and column it is about. A `too-many-warnings` warning also carries `count`. |
| `DrawioWarningCode`, `DRAWIO_WARNING_CODES`, `DrawioWarning.severity` | `packages/core/src/drawio/warnings.ts` | May grow | Show its `message`; a severity you do not know, as `warning`. A warning about one cell also carries its draw.io `id`. For an interface that says a warning in its own words, some also carry plain values: `given`, what the file wrote (the shape, the arrowhead, the line style, the key and value not read, the style keys left out); `drawnAs`, the built-in drawn instead; `count`, how many pages, layers, labels or warnings not listed; `page`, the page's name. Which codes carry which is said on each field. |
| `DrawioWriteWarningCode`, `DRAWIO_WRITE_WARNING_CODES` | `packages/core/src/drawio/write/warnings.ts` | May grow | Show its `message`. A warning about one element also carries its `id`. A `stand-in` warning also carries `given`, the host's shape, and `drawnAs`, the built-in it is written as. |
| `LayoutCode`, `LAYOUT_CODES` | `packages/core/src/layout/notes.ts` | May grow | Show its `message`. |
| `MeasureNote.code` | `packages/core/src/svg/measure/not-drawn.ts` | May grow | Show its `message`. `icon-not-drawn` and `shape-not-drawn` (an icon no set given draws, a `custom:` shape no definition given draws) are each given once for a name, with the first node that uses it as `id`. `shadow-not-drawn` (a `style.shadow` the theme does not draw) is given once for a name, with the first node or group that uses it as `id`, and says what the theme lacks. `angle-not-drawn` (a node's `angle` drawn unturned) is given once for a document that places its own nodes (a sequence diagram, a radial layout, a tree), with the first turned node as `id`, and once for each fork or join bar; a member of a stack gets none. |
| `CoerceCode`, `COERCE_CODES` | `packages/core/src/coerce/notes.ts` | May grow | Show its `message`; the document returned is valid whatever the note. |
| `IssueCode`, `ISSUE_CODES` | `packages/core/src/schema/issues.ts` | May grow | Treat it as a reason the document is not valid, with its `message`. |
| `OpCode`, `OP_CODES` | `packages/core/src/ops/result.ts` | May grow | Treat it as a reason the ops were refused, with its `message`. |
| `FontBuildError.code` | `packages/core/src/text/build/index.ts` | May grow | Treat it as a font that could not be read, with its message. |
| `RenderWarning.from` | `packages/core/src/render/render.ts` | May grow | Show the warning without saying where it came from. |
| `RenderWarning.severity`, `Severity` | `packages/core/src/render/render.ts`, `packages/cli/src/report.ts` | May grow | Treat it as `warning`. |
| `PdfWarning.code` | `packages/export/src/pdf/index.ts` | May grow | Show its `message`. `glyph-missing` (a character no font given has, drawn as an empty box), `font-variable` (a variable font, drawn at its default instance) and `font-unreadable` (a font file passed over) are each given once for a PDF. |
| `PngWarning.code` | `packages/export/src/png/fonts.ts` | May grow | Show its `message`. `font-unreadable` (a font file or bytes passed over, named in the message) and `glyph-missing` (characters no font given has, drawn as empty boxes) are each given once for a PNG. |

The command line's own problem codes (`unsupported-diagram` and the rest) are strings in its report, with the same promise: stable codes, messages that may be reworded. Its `--json` report carries `reportVersion`, which changes only when a field changes meaning or goes away.

### Results and statuses

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `RenderResult.status`, `PrepareRenderResult.status`, `RenderEmpty.reason` | `packages/core/src/render/render.ts` | May grow | Treat it as nothing drawn, as `error` is. |
| `DiagramPngResult.status` | `packages/export/src/node/index.ts` | May grow | The same. |
| `DiagramPdfResult.status` | `packages/export/src/pdf/index.ts` | May grow | The same. |
| `FromMermaidResult.status`, `MermaidEmpty.reason` | `packages/core/src/mermaid/from-mermaid.ts` | May grow | Treat it as no document. |
| `FromPlantUMLResult.status`, `PlantUMLEmpty.reason` | `packages/core/src/plantuml/reader.ts` | May grow | Treat it as no document. |
| `DrawioResult.status`, `DrawioEmpty.reason` | `packages/core/src/drawio/start.ts` | May grow | Treat it as no document. |
| `MermaidType` | `packages/core/src/mermaid-parser/types.ts` | May grow | A Mermaid type the reader recognises by its header. Show the type's name as written. |
| `PlantUMLType`, `PLANTUML_TYPES` | `packages/core/src/plantuml/reader.ts` | May grow | A PlantUML type read into a document. Show the type's name as written. |
| `MermaidWriteType`, `MERMAID_WRITE_TYPES` | `packages/core/src/mermaid/write/to-mermaid.ts` | May grow | A type `toMermaid` can write. |
| `NotLaidOut.reason`, `LaidOut.routes`, `EdgeRoutes`, `LayoutDocOptions.positions` | `packages/core/src/layout/layout-doc.ts` | May grow | A reason: treat it as `failed`. A route source: it says only which router drew the lines. `EdgeRoutes` is an option you give; `none` leaves a drawing from positions without the lines no region draws itself, for an editor that routes them. |
| `DiagramResult.status`, `DiagramEmpty.reason`, `DiagramProgress.step` | `packages/react/src/diagram/draw.ts` | May grow | A status: treat it as nothing drawn. A step: show no step. |
| `DiagramProps.settle`, `DiagramSceneOptions.settle` | `packages/react/src/diagram/use-diagram-scene.ts` | May grow | An option you give. |
| `EditorStatus` | `packages/dom/src/session/session.ts` | May grow | Treat it as `loading`. |
| `DiagramEvent.status`, `DiagramLanguage`, `DrawsmithMarkdownOptions.failure` | `packages/markdown/src/draw.ts` | May grow | A status: treat the block as not drawn. The others are options you give. |
| `FileStatus` | `packages/cli/src/report.ts` | May grow | Treat the file as not written. |
| `ClipboardResult.format`, `ClipboardResult.operation`, `ClipboardResult.status` | `packages/dom/src/clipboard/clipboard.ts` | May grow | A status: treat it as nothing changed. |
| `ClipboardSummary.operation`, `ClipboardSummary.status` | `packages/dom/src/labels/labels.ts` | May grow | The same, as the editor's words are told it. |
| `InsertResult.status` | `packages/dom/src/clipboard/insert.ts` | May grow | Treat it as nothing inserted. |
| `FontFileFormat` | `packages/core/src/text/build/sfnt.ts` | May grow | A font file a newer release can read. |
| `IgnoredEdge.reason` | `packages/core/src/graph/read-graph.ts` | May grow | An edge `readGraph` left out for a reason it did not have before: treat it as not part of the graph, as every value there is. |

### The scene and the drawing

A renderer of its own draws what it is given. The scene's records name SVG tags and attributes; a renderer that meets one it does not know draws it in the order given, as the scene's comments say.

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `ScenePart` | `packages/core/src/svg/scene/types.ts` | May grow | Draw the item in the order given. Every item keeps its `kind`, `id` and `part` tags. |
| `SceneKind` | same | May grow | Draw the item in the order given. |
| `SceneElement.type` | same | May grow | An SVG tag. Write it as the tag it names, or leave it out, as the engine's own writers do: `renderSvg`, the viewer, the canvas and the selection's measuring draw and measure nothing for a type they do not know. |
| `ScenePath.strokeLinecap`, `SceneText.textAnchor` | same | May grow | An SVG attribute value. Write it as given. |
| `MarkPiece` | `packages/core/src/theme/marks.ts` | May grow | A piece a mark style reaches. Leave it unstyled; `PIECE_PAINT` beside it says what each piece takes. |
| `LabelPlacement` | `packages/core/src/svg/measure/measure.ts` | May grow | Draw the label inside the box. |
| `NodeText.look` | `packages/core/src/svg/measure/measure.ts` | May grow | A part of a mind map's look a topic is drawn in. Draw the node as its shape says. |
| `ShapePaint`, `ShapePart.type`, `ShapePart.anchor` | `packages/core/src/shapes/types.ts` | May grow | A shape's paint, tag or anchor. A host's shape names only those it knows. |
| `SvgElement.type`, `SvgText.textAnchor` | `packages/core/src/svg/shapes/elements.ts` | May grow | An SVG tag or attribute value. Write it as given. |
| `IndexKind`, `IndexPart`, `RectOptions.mode` | `packages/core/src/geometry/diagram-index.ts` | May grow | What a hit test found: treat an unknown part as its element (`kind` and `id`). |
| `Colors` | `packages/core/src/theme/css.ts` | May grow | An option you give. |
| `ColorMode` | `packages/core/src/theme/theme.ts` | Fixed | |
| `SceneFocus.role`, `SceneFocus.tabIndex` | `packages/react/src/diagram/scene.tsx` | May grow | Written as the ARIA role and tab index they name. |
| `ContentUnder` | `packages/react/src/diagram/content.tsx` | May grow | An option you give. |

The records layout gives (`Geometry` and the boxes in it, in `packages/core/src/geometry/types.ts`) may gain optional fields in a minor release. A reader of a geometry reads the fields it knows and leaves the rest. `Geometry.regions` is one: the box and origin of every region whose rule places its members (a group with a `layout` of `radial`, `sequence` or a host's own), drawn as a frame or not, absent for a document with none. A renderer of its own draws nothing for it; the region's frame, when it is drawn, is among `groups` as any frame is.

### Editing

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `Ability`, `ABILITIES` | `packages/core/src/commands/policy.ts` | May grow | A new ability is on unless given as `false`, as every ability is. An editor that must change nothing uses `readOnly`, which turns every ability off, later ones included. |
| `PolicyRefusal.by` | `packages/core/src/store/gate.ts` | May grow | Treat it as refused. |
| `TurnRefusal` | `packages/core/src/model/angle.ts` | May grow | The node may not be turned; say so without naming why. |
| `MergeRefusal` | `packages/core/src/model/ends.ts` | May grow | The lines cannot be merged; say so without naming why. |
| `EndName` | same | Fixed | One end of a line, `from` or `to`. Every place that names an end takes it: the end a `RenderEndLabel` draws, the end `CanConnectQuestion.dragging` and `ReconnectArgs.end` move, the end `Labels.messageEndMoved` says, the end under a point (`Target.end`) and of an end handle (`EndHandle.end`), the end `EdgeEndsValue.setPort` and `setPlace` change, and in `@drawsmith/workflow` the end of a refused line that is full (`RefusalAbout.full`). |
| `OpSource`, `ChangeEvent.source`, `ApplyOptions.source`, `RunOptions.source` | `packages/core/src/store/store.ts` | May grow | A change from somewhere else: treat it as `host`. `layout` is an editor writing the places it drew what the document left unplaced: a host that saves on a change skips it. |
| `ElementKind` | `packages/core/src/commands/types.ts` | May grow | Leave the element alone. |
| `AlignEdge` | `packages/core/src/commands/geometry.ts` | May grow | Options you give. |
| `DistributeArgs.axis` | same | Fixed | |
| `MatchSizeArgs.size` | `packages/core/src/commands/geometry.ts` | Fixed | |
| `kindSelection(kind)` | `packages/core/src/commands/connected.ts` | Fixed | |
| `EndPair.from`, `EndPair.to` | `packages/core/src/commands/ends.ts` | May grow | The fields of an edge that belong to one end, in pairs (`END_PAIRS`). Swap a pair you do not know as you swap the rest. |
| `ReorderByOneArgs.dir`, `ElementListValue.reorderByOne(dir)` | `packages/core/src/commands/structure.ts`, `packages/react/src/hooks/use-element-list.ts` | Fixed | |
| `MoveSiblingArgs.dir` | `packages/core/src/commands/tree.ts` | Fixed | |
| `DeleteArgs.children` | `packages/core/src/commands/elements.ts` | Fixed | |
| `BuiltinCommandName` | `packages/dom/src/labels/labels.ts` | May grow | Commands are added in minor releases. Take a command's shown words from `useCommand`'s `label`, which falls back to words made from its name. |
| `SessionActionName`, `SessionKeyActionName`, `WalkActionName`, `ToolName` | same | May grow | The same, for the session's actions and tools. |
| `countKinds(kindOf)()` | same | May grow | The kinds a function you give `countKinds` answers with: a drawn frame is `frame`, a group that is not drawn `group`. Return undefined for an element the counts have no word for. |
| `ActionValue.name`, `useAction(name)` | `packages/react/src/hooks/use-action.ts` | May grow | The same. |
| `Crossing` | `packages/react/src/hooks/use-command.ts` | May grow | What a command's `crossing` says about its next run. Use the command's plain `label`. |
| `MatchField` | `packages/react/src/hooks/find-elements.ts` | May grow | Which of an element's words a find matched. Show the match's text and leave the field unsaid. |
| `Target.kind` | `packages/dom/src/session/gestures/types.ts` | May grow | What is under a point. Treat an unknown kind as `empty`. |
| `Outline.kind` | `packages/dom/src/session/overlay.ts` | May grow | `node`, `group`, `region` (a group whose rule places its members, round all it draws) and `edge`. Draw an outline you do not know as a node's. |
| `ResizeHandle.handle` | same | May grow | A `SnapHandle`, or `tail` for the handle at the end of the selected lifeline's tail. Draw a handle you do not know as a resize handle at its point. |
| `EndSetting` | `packages/dom/src/session/ends.ts` | May grow | How an end of a line is held (`automatic`, `side`, `fixed`). Draw an end you do not know as `automatic`. |
| `ContextMenuRequest.input` | `packages/dom/src/session/reports.ts` | May grow | Treat it as `pointer`. |
| `DoubleClickRequest.input` | same | May grow | Treat it as `pointer`. |
| `NewNodeRequest.input` | `packages/dom/src/session/connected.ts` | May grow | Treat it as `pointer`. |
| `PortClickRequest.input` | same | May grow | Treat it as `pointer`. |
| `PointerKind` | `packages/dom/src/session/touch.ts` | May grow | Treat it as `mouse`. |
| `FieldEvent.type`, `FieldReply`, `TextField.part`, `TextField.select` | `packages/dom/src/session/field.ts` | May grow | An event: pass it on to the session. A reply: `pass`. |
| `ActionBinding.when`, `CommandBinding.when` | `packages/dom/src/keys/keymap.ts` | May grow | Options you give. |
| `Platform` | `packages/dom/src/keys/chord.ts` | May grow | Treat it as `other`. |
| `ViewportMode` | `packages/dom/src/viewport/math.ts` | May grow | An option you give. |
| `AnchorSide` | `packages/react/src/hooks/anchor-place.ts` | Fixed | |
| `SnapKind`, `SnapGuide.kind` | `packages/dom/src/snap/types.ts` | May grow | Draw no guide for it. Today the kind that decided a snap is `align`, `size`, `spacing` or `grid`, and a guide's kind is `align`, `size` or `gap`. The two name one thing in different words: a snap decided by `spacing` draws a `gap` guide. |
| `SnapAxis`, `SnapHandle`, `SnapSide` | same | Fixed | |
| `ExportOption` | `packages/export/src/browser/index.ts` | May grow | A choice an export dialog offers. A dialog offers the choices it knows and leaves the rest at the exporter's defaults. |
| `ExportGrade` | `packages/export/src/browser/index.ts` | May grow | How much of a diagram a format keeps. Treat a grade you do not know as `nearest`: list what the exporter says it could not carry. |

An exporter may declare inputs of its own beside the picture's choices (`Exporter.inputs` in the design system's export dialog), whose values reach it as `ExportContext.inputs`, which `@drawsmith/export/browser` restates as a record of strings, numbers and booleans by input id. An input is a record tagged by `type`. `choice` is the one tag today, and its value is a string. The tags may grow (a number, a line of text, a switch), so a dialog draws the tags it knows and leaves the rest out, and an exporter reads a value it was not given as its own default. The record of values is not a list of values, so the test below does not see it.

What a host chooses about snapping (`snapping`, a `SnappingOptions`, on `createEditor`, `Canvas`, `EditorRoot` and `session.setSnapping`) is a record whose switches may grow in a minor release: `align`, `spacing` and `sameSize` today, beside `distance`. A switch left out is on, so a kind of snap added later is on until a host turns it off. `snapping: false` turns all of it off, the grid included, as holding Cmd or Ctrl does for one drag.

The overlay (`Overlay` in `@drawsmith/dom/edit`, which `@drawsmith/react/edit` passes on) and a mark's look (`MarkStyle`) are records whose fields may grow in a minor release: a renderer draws the overlay fields it knows and leaves the rest, and a mark style field a release does not know leaves the element as drawn. Neither is a list of values, so the test below does not see them.

A key binding's `diagram` (`ActionBinding.diagram`, `CommandBinding.diagram`, and `diagram` on the key a keymap reads, `KeyInput` and `KeyEventFields`) is an option you give: the model of editing `editingOf` names (`EditingModel` in `@drawsmith/core/edit`: `mindmap` today, `sequence`, or a host layout's `custom:` name), and it may grow with that type. A binding for a model no diagram has is never in force.

A layout of a host's own (`LayoutEngine` in `@drawsmith/core`) is made of records whose fields may grow in a minor release, each new field optional. `LayoutOptions` is what an engine is given: it reads the options it knows and leaves the rest. `LayoutResult` is what it returns: a field it does not give keeps its meaning of today (no routes of its own, so every line is routed, and no notes). `LayoutEditing` is what it says an editor may offer: a facet it does not name is offered, as in a plain diagram, so an engine written today stays as editable as it is. `DefaultLayout` given by kind is keyed by `DiagramKind` and grows with that list, a kind it does not name keeping the engine's choice. A note an engine returns reaches the caller as `custom-layout-note`, and a route it gives that cannot be drawn as `custom-route-unusable`, both in `LAYOUT_CODES`.

### Fonts, icons and the command line

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `FontFaceCssOptions.display` | `packages/core/src/font-set/css.ts` | Fixed by CSS | The values of `font-display`. |
| `FaceModuleOptions.format`, `BuildFontOptions.format` | `packages/core/src/text/build/index.ts`, `packages/cli/src/font/build.ts` | May grow | Options you give. |
| `FontFaceSource.style` | `packages/export/src/browser/fonts.ts` | Fixed | |
| `GlyphColors`, `IconLibraryName` | `packages/icons/src/read/svg.ts`, `packages/icons/src/types.ts` | May grow | An option you give; the library an icon was drawn from. |
| `LayoutWorker.addEventListener(type)` | `packages/core/src/layout/elk-runner.ts` | May grow | The events a layout worker is listened to for, as a browser `Worker` sends them. |
| `RenderDiagramOptions.format`, `RenderDiagramPngOptions.format`, `RenderDiagramPdfOptions.format` | `packages/core/src/render/render.ts` | May grow | Options you give. |
| `PaperSize.size`, `PaperSize.orientation`, `PdfExportPaper` | `packages/export/src/pdf/page.ts`, `packages/export/src/pdf/exporter.ts` | May grow | Options you give; a paper the PDF exporter's row offers, which reaches it as `ExportContext.inputs.paper`. |

### Workflows

The step kinds, the rules and the runner of `@drawsmith/workflow`. A reason, a code or an event type you do not know comes from a newer release.

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `ConnectRefusal` | `packages/workflow/src/types.ts` | May grow | Show the reason the answer gives. |
| `StepFindingCode` | same | May grow | Show the finding's `message`. |
| `StepKindsOptions.loops` | same | May grow | An option you give. |
| `FailReason` | `packages/workflow/src/run/runner.ts` | May grow | Treat it as a failure. |
| `RunOutcome` | same | May grow | Treat the run as not completed. |
| `RunMark` | `packages/workflow/src/run/marks.ts` | May grow | Leave the element unstyled. |

The events of a run (`RunEvent`, by its `type`: `step-arrived`, `step-started`, `step-finished`, `step-held`, `step-failed` and `ended`) may grow too, in a minor release. Code that reads them ignores an event whose `type` it does not know.

### The Mermaid parse tree

`MermaidImported` carries the parse tree it was read from (`MermaidTree`). Its lists say what the Mermaid text held and grow whenever the reader learns more of Mermaid, in minor releases. A program that walks the tree skips a value it does not know.

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `ArchSide`, `ClassEnd`, `ErCardinality`, `FlowAccessibility.kind`, `FlowDirection`, `FlowHead`, `FlowStroke`, `Label.quote`, `MindmapShape`, `RequirementKind`, `SeqActivation.kind`, `SeqActorData.kind`, `SeqFragmentOp`, `SeqHead`, `SeqLine`, `SeqMessage.activation`, `SeqNote.placement`, `StateDecl.pseudo`, `StateRef.kind` | `packages/core/src/mermaid-parser/types.ts` | May grow | Skip it. |
| `KanbanItem.kind` | `packages/core/src/mermaid-parser/kanban.ts` | May grow | Skip it. |
| `TimelineDiagram.direction.value` | `packages/core/src/mermaid-parser/timeline.ts` | May grow | Skip it. |

## The drawn output

Pages style and test diagrams from outside, so these names are kept from release to release. Everything the engine writes into a page starts with `data-drawsmith-`, `drawsmith-` or `--drawsmith-`.

**What is stable is the names and values listed here, never the structure inside a drawn item.** Which elements make up a node or an edge, how many there are, how they nest and in what order may change in any release. Select by the attributes and classes below, never by position (`:nth-child`, `> path:first-of-type`, `g > g`).

### Each drawn item

Every item of a scene is one group, in `renderSvg`'s string and in React alike:

- the class `drawsmith-<part>`, where the part is a `ScenePart` (`drawsmith-node`, `drawsmith-edge`, `drawsmith-edge-label`, `drawsmith-frame`, `drawsmith-frame-title`, `drawsmith-band`, `drawsmith-stem`, `drawsmith-collapsed`, `drawsmith-background`);
- `data-drawsmith-kind`, a `SceneKind` (`node`, `edge`, `group`, `background`);
- `data-drawsmith-id`, the id of the document element it draws (absent on the background).

- `opacity`, when the element the item draws is below full opacity (`SceneItem.opacity`, from the document's `style.opacity`). The group is faded as one picture;
- `data-drawsmith-shadow`, the name of the theme's shadow the item casts (`SceneItem.shadow`). The shadow itself is drawn inside the group, first among what it holds (see below). The drawing from far away has neither;
- a group with `transform="rotate(angle x y)"` directly round everything the item draws, inside its link when it has one, when the item is turned (`SceneItem.rotation`, which a node's `angle` becomes, about the centre of its box). What it holds is the node drawn unturned. The group has no class or attribute of its own: never select by it;
- an `<a href>` as the group's one child, round everything the item draws, when the item has a link (`SceneItem.href`, which a node's `link` becomes). Only a link `isUsableLink` accepts is written, also for a scene built by hand or changed by `transformScene`. The canvas, the drawing from far away and the viewer's fading copy of what is leaving draw the item with no link, a PNG holds none, and a PDF holds it as a link annotation over what the item draws.

These are also the scene's tags: each `SceneItem` carries `kind`, `id` and `part`, and a `transformScene` must keep them truthful. Inside an item:

- an item's shadow is a group with the class `drawsmith-shadow-copies` and `data-drawsmith-shadow-copies`, the shadow's name, drawn first so it lies under everything else the item draws, with `pointer-events="none"`. It holds a few faint copies of the item's outline, moved by the shadow's offset and each grown a little more than the last, painted in the shadow's variable and faded by `fill-opacity` and `stroke-opacity`. Only the outline casts: never words, icons or the lines inside a shape. The group is not part of the item for measuring, so code that reads an item's elements for where it is skips it (`isShadowCopies` in `@drawsmith/core/svg`). The number of copies and their opacities may change between releases: select the group by its class or attribute, never by what it holds;
- a shape's drawing is a group with the class `drawsmith-shape` and `data-drawsmith-shape`, the name of the shape drawn (`rect`, `custom:server`; `rect` for a `custom:` name no definition was given for); text a shape draws has the class `drawsmith-shape-text`; an icon is a group with the class `drawsmith-icon`;
- in a live view, each piece a mark style reaches carries `data-drawsmith-piece`, a space-separated list of `MarkPiece` values (`outline`, `line`, `solid`, `stroke`, `label`, `caption`). `renderSvg` leaves pieces out, since a still picture has its marks drawn in;
- in a live view with marks, each group of a marked element carries `data-drawsmith-mark`, the host's words. Select one with `[data-drawsmith-mark~="word"]`.

Opacity is said in one place for each thing. An element's own opacity is on its items, as `SceneItem.opacity`, and nowhere else. `opacity` on a record (`ScenePath`, `SceneLine`, `SceneText`, `SceneGroup`) is for a part of an item that differs from the rest: the words of a faded edge's labels and of a faded frame's title carry it, on backings that stay whole. A renderer of its own that knows neither draws every element in place at full opacity, with no link, and one that does not know `SceneItem.shadow` draws the item without its shadow.

`SceneItems` and `SceneSvg` read the link from the item. They take no `links` map, and `withLinks={false}` draws the same picture with nothing to follow.

### The view and the editor

| Name | On | Value |
| --- | --- | --- |
| `drawsmith-diagram` | the `<svg>` of `renderSvg`, the viewer, the canvas and the server's markup | |
| `drawsmith-view` | the viewer's root | |
| `drawsmith-static` | `StaticDiagram`'s root | |
| `drawsmith-sizer` | an empty `<svg>` after the viewer's own, of the drawing's size | It gives the viewer its height and its natural width. It draws nothing and is not meant to be styled. |
| `data-drawsmith-stalled` | a sentence in the server's markup of the default loading view | Shown after 20 seconds when the page's script never starts, and taken out once it does. |
| `data-drawsmith-status` | the viewer's, the canvas's and the server's root | The drawing's status: `loading`, `ok`, `unsupported`, `empty` or `error`; on the canvas an `EditorStatus`. May grow. |
| `data-drawsmith-mode` | a root given `colors` of `light`, `dark` or `system` | `light` or `dark`. Absent for `page`. |
| `data-drawsmith-theme` | a root given a `theme` | The theme's print, for its scoped variables. Its value is not meant to be read. |
| `data-drawsmith-far` | the viewer's and the canvas's `<svg>` when seen from far away | `1` (text hidden, shadows off) or `2` (merged). Absent when near. May grow. |
| `drawsmith-far` | the merged drawing from far away | |
| `data-drawsmith-focus` | the element of a node that takes the keyboard in the viewer | The node's id. |
| `drawsmith-focus-ring` | the viewer's ring round the node with the keyboard | |
| `drawsmith-content` | the layer of a host's own content (`renderNode` and its siblings) | |
| `data-drawsmith-part` | each piece of that layer, and each chunk of the merged drawing | A `ScenePart`. |
| `data-drawsmith-own-input` | written by a host, on an element of its own content | Present: the element takes its own pointer and keys. |
| `data-drawsmith-busy` | the canvas's root while an auto layout runs | Present or absent. |
| `data-drawsmith-press-to-pan` | the canvas's `<svg>` given `pressToPan` | Present or absent. |
| `data-drawsmith-engaged` | the canvas's `<svg>` given `pressToPan`, from a press on it until Escape or a press outside | Present or absent. |
| `data-drawsmith-grid` | the canvas's `<svg>` while the document shows a grid | `dots` or `lines` (a `GridStyle`). |
| `drawsmith-grid` | the canvas's grid | |
| `drawsmith-text-layer`, `drawsmith-text-field` | the layer and the field where text is edited | |
| `drawsmith-overlay` | the editor's overlay, and inside it `drawsmith-marquee`, `drawsmith-guides`, `drawsmith-resize-box`, `drawsmith-handles`, `drawsmith-rotate` (the handle that turns the selected node, with its line to the corner), `drawsmith-ghost`, `drawsmith-bends`, `drawsmith-connect`, `drawsmith-connect-side`, `drawsmith-connect-preview`, `drawsmith-refused`, `drawsmith-drop`, `drawsmith-insert` (where a topic dragged in a mind map will land among its new parent's children), `drawsmith-stop` (the bar where a drag stops, as a tail at the last thing on its lifeline), `drawsmith-hold`, `drawsmith-entered`, `drawsmith-regions` (the regions shown, each a `drawsmith-region` with its hairline and its `drawsmith-region-chip`), `drawsmith-focus`, `drawsmith-label-place`, `drawsmith-slide` (the marks along a side an end slides on), `drawsmith-merge` (the ring on the end of other lines a dragged end lands on, given `mergeOnDrop`), `drawsmith-connect-moved` (each other line that drop moves), `drawsmith-end-side` (the bar of an end on a side), `drawsmith-end-tick` (the mark of a fixed end) and `drawsmith-hint` (the words near the pointer over a handle) | May grow. |
| `data-drawsmith-outline` | an entered group's outline | The group's id. |
| `data-drawsmith-guide` | each path inside `drawsmith-guides`, which holds every guide of one kind | A `SnapGuide.kind`: `align` (lines), `gap` (gap markers) or `size` (size markers). May grow as that list does. |
| `data-drawsmith-handle` | a resize handle | A `SnapHandle` (`n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`), or `tail` for the end of a selected lifeline's tail. |
| `data-drawsmith-rotate` | the rotate handle | The id of the node it turns. |
| `data-drawsmith-bend`, `data-drawsmith-bend-index` | a bend handle | `bend` or `middle`; its place among the line's handles. |
| `data-drawsmith-label-place` | the mark at a line's label placed by hand, and the label's automatic spot while it is dragged | `set` or `automatic`. |
| `data-drawsmith-bend-set` | a bend handle at a bend a person set | `true`; absent on the router's own corners and the middles. |
| `data-drawsmith-slide-tick` | a mark along a side an end slides on | `active` when the end is snapped to it, else `idle`. |
| `data-drawsmith-merge` | the ring on the end of other lines a dragged end lands on | `merges` when the lines will merge there, `apart` when they will only share the point. |
| `data-drawsmith-port`, `data-drawsmith-port-node` | a connection point | The side or port; the node's id. |
| `data-drawsmith-end`, `data-drawsmith-end-setting` | an edge's end handle | `from` or `to`; how the end is held, an `EndSetting`. |
| `data-drawsmith-refused` | a node drawn refused while connecting | The node's id. |

Two attributes are the engine's own markers and are not promised: `data-drawsmith-progress` (the words of a slow first drawing) and `data-drawsmith-grid-tick` (the grid's pattern).

`@drawsmith/markdown` puts each drawing in a `<figure>` of the class it is given (`drawsmith` by default), and the note above a block it could not draw gets that class with `-note` after it.

### CSS variables

Colours in the drawing are only ever `var(--drawsmith-*)`, a document's own hex colour, or a `color-mix()` of those, so a page re-themes with CSS. `@drawsmith/core/theme.css` sets them on `:root`, `.light` and `[data-theme="light"]`, `.dark` and `[data-theme="dark"]`, and on `data-drawsmith-mode`:

- `--drawsmith-bg`, `--drawsmith-surface`, `--drawsmith-ink`, `--drawsmith-muted`, `--drawsmith-edge`, and `--drawsmith-label-bg` when a theme gives labels a backing of their own;
- for each palette key, `--drawsmith-<key>` and its forms `--drawsmith-<key>-soft`, `--drawsmith-<key>-faint`, `--drawsmith-<key>-ink` (text in the colour) and `--drawsmith-<key>-on` (text on the colour as a solid fill); a new palette key brings all five;
- `--drawsmith-font`, `--drawsmith-font-serif`, `--drawsmith-font-mono` and `--drawsmith-font-rounded`, the font stacks;
- `--drawsmith-shadow-<name>` for each shadow the theme defines (`low` and `high` in the default theme): the colour the shadow is cast in, with its strength as the colour's alpha, which each copy's own `fill-opacity` or `stroke-opacity` multiplies;
- `--drawsmith-selection` and `--drawsmith-guide`, which only the editor draws with and a standalone SVG never holds.

A page that sets the colour variables itself sets the `-soft`, `-faint`, `-ink` and `-on` forms too. New variables may be added in a minor release, each with a value in `theme.css`.

## Reserved names

- **`meta.$drawsmith`**, on the document and on every element, is where `coerceDoc` keeps what it could not read. Never write to it.
- **`meta.editor`**, on the document, holds the editor's view settings (`grid`, `gridSize`). Other keys of `meta` are a host's; by convention a host keeps its own under one key of its name (`{ "acme": { ... } }`).
- **`doc:<id>`**, as a node's `icon`, names an icon the document carries itself in `icons`, and is drawn before any icon set is asked. `<id>` is 1 to 32 letters, digits, `.`, `_` or `-`, starting with a letter or digit. An icon set of a host's own should not use the prefix `doc`: a name the document carries wins.
- **`custom:<name>`** names a host's own shapes, layouts, rules and commands: 1 to 64 letters, digits, `.`, `_`, `:`, `/` or `-` after the prefix, starting with a letter or digit. Built-in names never start with `custom:`, so no release can take a name a host chose. The prefix is kept for arrowheads and routings as well. Today those two lists hold built-in values only and a document cannot name a head or a routing of a host's own: `validateDoc` refuses one, and `coerceDoc` keeps it under `meta.$drawsmith` and draws the default, as it does for any value it does not know. A later minor release may open either list the way shapes and layouts are open, with the fields `fromHead`, `toHead` and `routing` then holding a built-in value or `custom:<name>`. Code that reads those fields is ready for that when every `switch` and lookup over them has a branch for a name it does not know, and when no table is typed as complete over `ArrowHead` or `Routing` and then indexed by a field of a document.
- **`drawsmith-custom-<name>`**, as a class in Mermaid text, carries a host's shape: `toMermaid` writes it on each node of a `custom:` shape and `fromMermaid` turns it back into the shape wherever no `classDef` defines it. `<name>` is the part after `custom:` with `_` written as `__`, `.` as `_d`, `:` as `_c` and `/` as `_s`. Its form is kept from release to release, so text written by one release reads back in the next.
- **The ids the Mermaid import makes.** Mermaid's own ids are kept as written. Where Mermaid gives none, the import makes them: `link:<n>` (flowchart links, class and ER relations, state transitions, mind map edges), `subgraph:<n>`, `message:<n>`, `fragment:<n>`, `activation:<n>`, `note:<n>` and `box:<n>` in a sequence diagram, `note:<n>` and `note-link:<n>` for class and state notes, `start:<scope>` and `end:<scope>` for a state diagram's `[*]`, `node:<n>` in a mind map, `link:<n>` for requirement and C4 relations, `section:<n>`, `period:<n>`, `event:<n>` and `link:<node id>` in a timeline (with `title` for its title), `section:<n>`, `task:<n>` and `link:<node id>` in a user journey (with `title` for its title), and `column:<n>` and `node:<n>` in a kanban board, whose columns are held by a group with the id `board`, each counted in source order. No Mermaid id contains `:`, so they never collide with one, and the same text always gives the same ids. Their forms are kept from release to release.
- **`custom:workflow/*`** names the rules of `@drawsmith/workflow` (`custom:workflow/reachable`, `custom:workflow/required-ports` and `custom:workflow/has-start`, with the kinds' namespace after `workflow/` when they have one) and its delete (`custom:workflow/delete-and-join`). A host's own rules and commands take other names.
- **`meta.settings`**, on a node whose shape is a step kind of `@drawsmith/workflow`, holds the step's settings, and the package reads it. On any other node it is a host's key like any other.
- **`drawsmith-flowing`** is the keyframes `@drawsmith/workflow/run.css` moves a flowing line with. A page's own stylesheet uses another name.
- **Package names.** The editing session with no framework is `@drawsmith/dom/edit`, and the viewport and the mark store beside it are `@drawsmith/dom`: a page with no framework, and a binding for another one, build on those. `@drawsmith/react/edit` passes on the session's names a React host uses, so a React host installs and imports the React package alone. No entry named `@drawsmith/react/session` or `@drawsmith/react/editor` exists, and none is promised.

## The design system in `registry/`

Lineweight, in `registry/`, is not a package and has no version. A host copies its parts into its own project with the shadcn command line and owns that code from then on: a later copy may differ, and nothing updates a copy already made. Three things are promised all the same:

- **The `data-slot` table** in `registry/README.md`: the slots and states listed there are stable, so a stylesheet or a test a host wrote against them keeps working on a newer copy of the part. `scripts/registry-slots.test.ts` and the gallery's page check fail when a part loses one.
- **Where its files land and what its items are called**: every file under `components/lineweight/` in the host's project (in `src/` where the project keeps its code there), and no item named as one of shadcn's own (the primitives are `lw-button` and the like), so adding a part never overwrites a file a stock shadcn project has. `scripts/registry.test.ts` fails when a file or a name leaves that.
- **It reaches the engine only through published entries**, by their names (the `published` rule in `scripts/module-boundaries.json`), so a copied part goes on working against any later minor release of the packages it names.

## What is not promised

- Names tagged `@internal` in the source. They are exported only so that our own code can reach them by a package's name: one entry of a package reaching another, or one of our packages reaching another, as `@drawsmith/react/edit` reaches the session's working parts in `@drawsmith/dom/edit`. They are left out of the published declaration files, and may change or go in any release.
- Every entry under an `internal/` export (`@drawsmith/core/internal/mermaid/read/*`, `@drawsmith/core/internal/plantuml/read/*`, `@drawsmith/core/internal/layout/*`, `@drawsmith/react/internal/content`), which other entries load on demand, and the layout worker `@drawsmith/core/layout/elk-worker`, which a bundler starts.
- The examples in `examples/`, which show the packages in use and change with them.
- Anything under `src/` reached by a path rather than a published entry.

## How this page is kept true

`scripts/compatibility.test.ts`, run by `bun run test`, holds this page to the code:

- It reads every closed list the published entries reach (`scripts/lib/closed-lists.ts`: unions of two or more string or number literals, tuples of them written `as const`, and the tag of a union of objects told apart by one literal property, found through the type checker from each entry's exports, `@internal` names and `internal/` entries left out) and fails when one is missing from the tables above, or when a table names one that is gone.
- It reads every `data-drawsmith-*` attribute named in the packages' source, and every `drawsmith-*` class written out whole as a `className` or `class` value, and fails when one is not named on this page. A class built from a value (`drawsmith-${part}`) and the CSS variables are not read; the lists that make them, `ScenePart` and `PaletteKey`, are.

It cannot tell whether a list is rightly called fixed, whether a value was added in a minor release or a major one, or whether the advice for a value you do not know is right; those are for whoever changes the list. It sees lists only through types: a value checked at run time against a plain `string` is not a list to it, nor are the fields of an open record such as `MarkStyle`. A list written in place is named by the first place it is reached from, so moving a type can change the name the table must use.
