# Compatibility

What a program built on Drawsmith can rely on from one release to the next, and what it cannot.

## Today: before 1.0

Every package is private and at version `0.0.0`; nothing is on npm. Until 1.0 anything on this page may change in any commit: names, options, the document format and the drawn output. What follows is the promise that starts with 1.0. It is written down now so that the code is held to it before the first release, and `scripts/compatibility.test.ts` already holds this page to the code (see the end).

## Version numbers

Each package has its own version, and from 1.0 each follows semantic versioning:

- A **major** release may break code written against the one before. Its changelog lists every rename and removal.
- A **minor** release adds and never breaks: new exports, new optional options and fields, new commands, and new values in the closed lists below.
- A **patch** release fixes faults and changes nothing a program is meant to rely on.

What "break" covers: the exported names and their types, the options a function or component takes and what they mean, the document format, the attributes, classes and variables listed under the drawn output, and the codes of warnings and notes. It does not cover:

- **Where things are drawn.** A fresh layout, an edge's route and a label's place may improve in any release, minor and patch included. A document that holds its own positions keeps them; only what the engine works out may move.
- **The bytes of an SVG or PNG.** Within one release the same input gives the same bytes in Node, Bun and the browsers the checks run; between releases they may differ.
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
| `BuiltinShape`, `BUILTIN_SHAPES` | `packages/core/src/model/types.ts`, `constants.ts` | May grow | Draw it as `rect`, which is what `coerceDoc` reads it as. A shape of a host's own is `custom:<name>` and is never in this list. Added since the first release: `text`, words with no box, which a reader before it draws as a rectangle round the same words: the words still read, with a box the author did not draw. |
| `ArrowHead`, `ARROW_HEADS` | same | May grow | Treat it as the field's default: `none` at `fromHead`; at `toHead`, `solid`, or `open` for async and return messages. |
| `Routing`, `ROUTINGS` | same | May grow | Treat it as `orthogonal` (`curved` in a radial document). |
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
| `GridStyle` | `packages/core/src/commands/document.ts` | May grow | No grid, as the editor reads `meta.editor.grid`. |
| `OpName` | `packages/core/src/ops/types.ts` | May grow | An op of a kind your code does not know: pass it on, or store it, as it is. |

### Warnings and notes

Every warning and note carries a `code` from one of these lists and a `message` in words. Codes are stable: one is never renamed or reused for something else. New ones arrive in minor releases.

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `MermaidWarningCode`, `ImportWarningCode`, `IMPORT_WARNING_CODES`, `ParseWarningCode` | `packages/core/src/mermaid/warnings.ts`, `mermaid-parser/types.ts` | May grow | Show its `message` with its `severity`. |
| `WriteWarningCode`, `WRITE_WARNING_CODES` | `packages/core/src/mermaid/write/common.ts` | May grow | Show its `message`. A `stand-in` warning (a host's shape written as the built-in it stands in as) also carries `hostShape`, for an interface that says it in its own words. |
| `DrawioWarningCode`, `DRAWIO_WARNING_CODES`, `DrawioWarning.severity` | `packages/core/src/drawio/warnings.ts` | May grow | Show its `message`; a severity you do not know, as `warning`. A warning about one cell also carries its draw.io `id`. |
| `LayoutCode`, `LAYOUT_CODES` | `packages/core/src/layout/notes.ts` | May grow | Show its `message`. |
| `MeasureNote.code` | `packages/core/src/svg/measure/not-drawn.ts` | May grow | Show its `message`. |
| `CoerceCode`, `COERCE_CODES` | `packages/core/src/coerce/notes.ts` | May grow | Show its `message`; the document returned is valid whatever the note. |
| `IssueCode`, `ISSUE_CODES` | `packages/core/src/schema/issues.ts` | May grow | Treat it as a reason the document is not valid, with its `message`. |
| `OpCode`, `OP_CODES` | `packages/core/src/ops/result.ts` | May grow | Treat it as a reason the ops were refused, with its `message`. |
| `FontBuildError.code` | `packages/core/src/text/build/index.ts` | May grow | Treat it as a font that could not be read, with its message. |
| `RenderWarning.from` | `packages/core/src/render/render.ts` | May grow | Show the warning without saying where it came from. |
| `RenderWarning.severity`, `Severity` | `packages/core/src/render/render.ts`, `packages/cli/src/report.ts` | May grow | Treat it as `warning`. |

The command line's own problem codes (`unsupported-diagram` and the rest) are strings in its report, with the same promise: stable codes, messages that may be reworded. Its `--json` report carries `reportVersion`, which changes only when a field changes meaning or goes away.

### Results and statuses

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `RenderResult.status`, `PrepareRenderResult.status`, `RenderEmpty.reason` | `packages/core/src/render/render.ts` | May grow | Treat it as nothing drawn, as `error` is. |
| `DiagramPngResult.status` | `packages/export/src/node/index.ts` | May grow | The same. |
| `FromMermaidResult.status`, `MermaidEmpty.reason` | `packages/core/src/mermaid/from-mermaid.ts` | May grow | Treat it as no document. |
| `DrawioResult.status`, `DrawioEmpty.reason` | `packages/core/src/drawio/start.ts` | May grow | Treat it as no document. |
| `MermaidType` | `packages/core/src/mermaid-parser/types.ts` | May grow | A Mermaid type the reader recognises by its header. Show the type's name as written. |
| `MermaidWriteType`, `MERMAID_WRITE_TYPES` | `packages/core/src/mermaid/write/to-mermaid.ts` | May grow | A type `toMermaid` can write. |
| `NotLaidOut.reason`, `LaidOut.routes`, `EdgeRoutes`, `LayoutDocOptions.positions` | `packages/core/src/layout/layout-doc.ts` | May grow | A reason: treat it as `failed`. A route source: it says only which router drew the lines. |
| `DiagramResult.status`, `DiagramEmpty.reason`, `DiagramProgress.step` | `packages/react/src/diagram/draw.ts` | May grow | A status: treat it as nothing drawn. A step: show no step. |
| `DiagramProps.settle`, `DiagramSceneOptions.settle` | `packages/react/src/diagram/use-diagram-scene.ts` | May grow | An option you give. |
| `EditorStatus` | `packages/react/src/editor/session/session.ts` | May grow | Treat it as `loading`. |
| `DiagramEvent.status`, `DiagramLanguage`, `DrawsmithMarkdownOptions.failure` | `packages/markdown/src/draw.ts` | May grow | A status: treat the block as not drawn. The others are options you give. |
| `FileStatus` | `packages/cli/src/report.ts` | May grow | Treat the file as not written. |
| `ClipboardResult.format`, `ClipboardResult.operation`, `ClipboardResult.status` | `packages/react/src/editor/clipboard/clipboard.ts` | May grow | A status: treat it as nothing changed. |
| `ClipboardSummary.operation`, `ClipboardSummary.status` | `packages/react/src/editor/labels/labels.ts` | May grow | The same, as the editor's words are told it. |
| `InsertResult.status` | `packages/react/src/editor/clipboard/insert.ts` | May grow | Treat it as nothing inserted. |
| `FontFileFormat` | `packages/core/src/text/build/sfnt.ts` | May grow | A font file a newer release can read. |
| `IgnoredEdge.reason` | `packages/core/src/graph/read-graph.ts` | May grow | An edge `readGraph` left out for a reason it did not have before: treat it as not part of the graph, as every value there is. |

### The scene and the drawing

A renderer of its own draws what it is given. The scene's records name SVG tags and attributes; a renderer that meets one it does not know draws it in the order given, as the scene's comments say.

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `ScenePart` | `packages/core/src/svg/scene/types.ts` | May grow | Draw the item in the order given. Every item keeps its `kind`, `id` and `part` tags. |
| `SceneKind` | same | May grow | Draw the item in the order given. |
| `SceneElement.type` | same | May grow | An SVG tag. Write it as the tag it names. |
| `ScenePath.strokeLinecap`, `SceneText.textAnchor` | same | May grow | An SVG attribute value. Write it as given. |
| `MarkPiece` | `packages/core/src/theme/marks.ts` | May grow | A piece a mark style reaches. Leave it unstyled; `PIECE_PAINT` beside it says what each piece takes. |
| `IconPath.paint` | `packages/core/src/svg/icons.ts` | May grow | Fill the path. |
| `LabelPlacement` | `packages/core/src/svg/measure/measure.ts` | May grow | Draw the label inside the box. |
| `NodeText.look` | `packages/core/src/svg/measure/measure.ts` | May grow | A part of a mind map's look a topic is drawn in. Draw the node as its shape says. |
| `ShapePaint`, `ShapePart.type`, `ShapePart.anchor` | `packages/core/src/shapes/types.ts` | May grow | A shape's paint, tag or anchor. A host's shape names only those it knows. |
| `SvgElement.type`, `SvgText.textAnchor` | `packages/core/src/svg/shapes/elements.ts` | May grow | An SVG tag or attribute value. Write it as given. |
| `IndexKind`, `IndexPart`, `RectOptions.mode` | `packages/core/src/geometry/diagram-index.ts` | May grow | What a hit test found: treat an unknown part as its element (`kind` and `id`). |
| `Colors` | `packages/core/src/theme/css.ts` | May grow | An option you give. |
| `ColorMode` | `packages/core/src/theme/theme.ts` | Fixed | |
| `SceneFocus.role`, `SceneFocus.tabIndex` | `packages/react/src/diagram/scene.tsx` | May grow | Written as the ARIA role and tab index they name. |
| `ContentUnder` | `packages/react/src/diagram/content.tsx` | May grow | An option you give. |
| `RenderEndLabel(end)` | same | Fixed | |

### Editing

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `Ability`, `ABILITIES` | `packages/core/src/commands/policy.ts` | May grow | A new ability is on unless given as `false`, as every ability is. An editor that must change nothing uses `readOnly`, which turns every ability off, later ones included. |
| `PolicyRefusal.by` | `packages/core/src/store/gate.ts` | May grow | Treat it as refused. |
| `CanConnectQuestion.dragging` | `packages/core/src/commands/policy.ts` | Fixed | |
| `OpSource`, `ChangeEvent.source`, `ApplyOptions.source`, `RunOptions.source` | `packages/core/src/store/store.ts` | May grow | A change from somewhere else: treat it as `host`. |
| `ElementKind` | `packages/core/src/commands/types.ts` | May grow | Leave the element alone. |
| `AlignEdge` | `packages/core/src/commands/geometry.ts` | May grow | Options you give. |
| `DistributeArgs.axis` | same | Fixed | |
| `ReconnectArgs.end` | `packages/core/src/commands/elements.ts` | Fixed | |
| `MatchSizeArgs.size` | `packages/core/src/commands/geometry.ts` | Fixed | |
| `kindSelection(kind)` | `packages/core/src/commands/connected.ts` | Fixed | |
| `EndPair.from`, `EndPair.to` | `packages/core/src/commands/ends.ts` | May grow | The fields of an edge that belong to one end, in pairs (`END_PAIRS`). Swap a pair you do not know as you swap the rest. |
| `ReorderByOneArgs.dir`, `ElementListValue.reorderByOne(dir)` | `packages/core/src/commands/structure.ts`, `packages/react/src/hooks/use-element-list.ts` | Fixed | |
| `MoveSiblingArgs.dir` | `packages/core/src/commands/tree.ts` | Fixed | |
| `BuiltinCommandName` | `packages/react/src/editor/labels/labels.ts` | May grow | Commands are added in minor releases. Take a command's shown words from `useCommand`'s `label`, which falls back to words made from its name. |
| `SessionActionName`, `SessionKeyActionName`, `WalkActionName`, `ToolName` | same | May grow | The same, for the session's actions and tools. |
| `countKinds(kindOf)()` | same | May grow | The kinds a function you give `countKinds` answers with: a drawn frame is `frame`, a group that is not drawn `group`. Return undefined for an element the counts have no word for. |
| `ActionValue.name`, `useAction(name)` | `packages/react/src/hooks/use-action.ts` | May grow | The same. |
| `Crossing` | `packages/react/src/hooks/use-command.ts` | May grow | What a command's `crossing` says about its next run. Use the command's plain `label`. |
| `MatchField` | `packages/react/src/hooks/find-elements.ts` | May grow | Which of an element's words a find matched. Show the match's text and leave the field unsaid. |
| `Target.kind`, `Target.end` | `packages/react/src/editor/session/gestures/types.ts` | May grow (`end` fixed) | What is under a point. Treat an unknown kind as `empty`. |
| `Outline.kind`, `EndHandle.end` | `packages/react/src/editor/session/overlay.ts` | May grow (`end` fixed) | Draw the outline as a node's. |
| `EndSetting` | `packages/react/src/editor/session/ends.ts` | May grow | How an end of a line is held (`automatic`, `side`, `fixed`). Draw an end you do not know as `automatic`. |
| `EdgeEndsValue.setPort(end)`, `EdgeEndsValue.setPlace(end)` | `packages/react/src/hooks/use-edge-ends.ts` | Fixed | Which end of the selected line a setter changes. |
| `ContextMenuRequest.input` | `packages/react/src/editor/session/reports.ts` | May grow | Treat it as `pointer`. |
| `DoubleClickRequest.input` | same | May grow | Treat it as `pointer`. |
| `NewNodeRequest.input` | `packages/react/src/editor/session/connected.ts` | May grow | Treat it as `pointer`. |
| `PortClickRequest.input` | same | May grow | Treat it as `pointer`. |
| `PointerKind` | `packages/react/src/editor/session/touch.ts` | May grow | Treat it as `mouse`. |
| `FieldEvent.type`, `FieldReply`, `TextField.part`, `TextField.select` | `packages/react/src/editor/session/field.ts` | May grow | An event: pass it on to the session. A reply: `pass`. |
| `ActionBinding.when`, `CommandBinding.when` | `packages/react/src/editor/keys/keymap.ts` | May grow | Options you give. |
| `Platform` | `packages/react/src/editor/keys/chord.ts` | May grow | Treat it as `other`. |
| `ViewportMode` | `packages/react/src/editor/viewport/math.ts` | May grow | An option you give. |
| `AnchorSide` | `packages/react/src/hooks/anchor-place.ts` | Fixed | |
| `SnapKind`, `SnapGuide.kind` | `packages/react/src/snap/types.ts` | May grow | Draw no guide for it. |
| `SnapAxis`, `SnapHandle`, `SnapSide` | same | Fixed | |
| `ExportOption` | `packages/export/src/browser/index.ts` | May grow | A choice an export dialog offers. A dialog offers the choices it knows and leaves the rest at the exporter's defaults. |
| `ExportGrade` | `packages/export/src/browser/index.ts` | May grow | How much of a diagram a format keeps. Treat a grade you do not know as `nearest`: list what the exporter says it could not carry. |

The overlay (`Overlay` in `@drawsmith/react/edit`) and a mark's look (`MarkStyle`) are records whose fields may grow in a minor release: a renderer draws the overlay fields it knows and leaves the rest, and a mark style field a release does not know leaves the element as drawn. Neither is a list of values, so the test below does not see them.

A key binding's `diagram` (`ActionBinding.diagram`, `CommandBinding.diagram`, and `diagram` on the key a keymap reads, `KeyInput` and `KeyEventFields`) is an option you give: the model of editing `editingOf` names (`EditingModel` in `@drawsmith/core/edit`: `mindmap` today, `sequence`, or a host layout's `custom:` name), and it may grow with that type. A binding for a model no diagram has is never in force.

### Fonts, icons and the command line

| List | Where | | A value you do not know |
| --- | --- | --- | --- |
| `FontFaceCssOptions.display` | `packages/core/src/font-set/css.ts` | Fixed by CSS | The values of `font-display`. |
| `FaceModuleOptions.format`, `BuildFontOptions.format` | `packages/core/src/text/build/index.ts`, `packages/cli/src/font/build.ts` | May grow | Options you give. |
| `FontFaceSource.style` | `packages/export/src/browser/fonts.ts` | Fixed | |
| `GlyphColors`, `IconLibraryName` | `packages/icons/src/read/svg.ts`, `packages/icons/src/types.ts` | May grow | An option you give; the library an icon was drawn from. |
| `LayoutWorker.addEventListener(type)` | `packages/core/src/layout/elk-runner.ts` | May grow | The events a layout worker is listened to for, as a browser `Worker` sends them. |
| `RenderDiagramOptions.format`, `RenderDiagramPngOptions.format` | `packages/core/src/render/render.ts` | May grow | Options you give. |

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

These are also the scene's tags: each `SceneItem` carries `kind`, `id` and `part`, and a `transformScene` must keep them truthful. Inside an item:

- a shape's drawing is a group with the class `drawsmith-shape` and `data-drawsmith-shape`, the shape's name (`rect`, `custom:server`); text a shape draws has the class `drawsmith-shape-text`; an icon is a group with the class `drawsmith-icon`;
- in a live view, each piece a mark style reaches carries `data-drawsmith-piece`, a space-separated list of `MarkPiece` values (`outline`, `line`, `solid`, `stroke`, `label`, `caption`). `renderSvg` leaves pieces out, since a still picture has its marks drawn in;
- in a live view with marks, each group of a marked element carries `data-drawsmith-mark`, the host's words. Select one with `[data-drawsmith-mark~="word"]`.

### The view and the editor

| Name | On | Value |
| --- | --- | --- |
| `drawsmith-diagram` | the `<svg>` of `renderSvg`, the viewer, the canvas and the server's markup | |
| `drawsmith-view` | the viewer's root | |
| `drawsmith-static` | `StaticDiagram`'s root | |
| `data-drawsmith-status` | the viewer's, the canvas's and the server's root | The drawing's status: `loading`, `ok`, `unsupported`, `empty` or `error`; on the canvas an `EditorStatus`. May grow. |
| `data-drawsmith-mode` | a root given `colors` of `light`, `dark` or `system` | `light` or `dark`. Absent for `page`. |
| `data-drawsmith-theme` | a root given a `theme` | The theme's print, for its scoped variables. Its value is not meant to be read. |
| `data-drawsmith-far` | the viewer's and the canvas's `<svg>` when seen from far away | `1` (text hidden) or `2` (merged). Absent when near. May grow. |
| `drawsmith-far` | the merged drawing from far away | |
| `data-drawsmith-focus` | the element of a node that takes the keyboard in the viewer | The node's id. |
| `drawsmith-focus-ring` | the viewer's ring round the node with the keyboard | |
| `drawsmith-content` | the layer of a host's own content (`renderNode` and its siblings) | |
| `data-drawsmith-part` | each piece of that layer, and each chunk of the merged drawing | A `ScenePart`. |
| `data-drawsmith-own-input` | written by a host, on an element of its own content | Present: the element takes its own pointer and keys. |
| `data-drawsmith-busy` | the canvas's root while an auto layout runs | Present or absent. |
| `data-drawsmith-grid` | the canvas's `<svg>` while the document shows a grid | `dots` or `lines` (a `GridStyle`). |
| `drawsmith-grid` | the canvas's grid | |
| `drawsmith-text-layer`, `drawsmith-text-field` | the layer and the field where text is edited | |
| `drawsmith-overlay` | the editor's overlay, and inside it `drawsmith-marquee`, `drawsmith-guides`, `drawsmith-resize-box`, `drawsmith-handles`, `drawsmith-ghost`, `drawsmith-bends`, `drawsmith-connect`, `drawsmith-connect-side`, `drawsmith-connect-preview`, `drawsmith-refused`, `drawsmith-drop`, `drawsmith-insert` (where a topic dragged in a mind map will land among its new parent's children), `drawsmith-hold`, `drawsmith-entered`, `drawsmith-focus`, `drawsmith-label-place`, `drawsmith-slide` (the marks along a side an end slides on), `drawsmith-end-side` (the bar of an end on a side), `drawsmith-end-tick` (the mark of a fixed end) and `drawsmith-hint` (the words near the pointer over a handle) | May grow. |
| `data-drawsmith-outline` | an entered group's outline | The group's id. |
| `data-drawsmith-handle` | a resize handle | A `SnapHandle` (`n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`). |
| `data-drawsmith-bend`, `data-drawsmith-bend-index` | a bend handle | `bend` or `middle`; its place among the line's handles. |
| `data-drawsmith-label-place` | the mark at a line's label placed by hand, and the label's automatic spot while it is dragged | `set` or `automatic`. |
| `data-drawsmith-bend-set` | a bend handle at a bend a person set | `true`; absent on the router's own corners and the middles. |
| `data-drawsmith-slide-tick` | a mark along a side an end slides on | `active` when the end is snapped to it, else `idle`. |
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
- `--drawsmith-selection` and `--drawsmith-guide`, which only the editor draws with and a standalone SVG never holds.

A page that sets the colour variables itself sets the `-soft`, `-faint`, `-ink` and `-on` forms too. New variables may be added in a minor release, each with a value in `theme.css`.

## Reserved names

- **`meta.$drawsmith`**, on the document and on every element, is where `coerceDoc` keeps what it could not read. Never write to it.
- **`meta.editor`**, on the document, holds the editor's view settings (`grid`, `gridSize`). Other keys of `meta` are a host's; by convention a host keeps its own under one key of its name (`{ "acme": { ... } }`).
- **`custom:<name>`** names a host's own shapes, layouts, rules and commands: 1 to 64 letters, digits, `.`, `_`, `:`, `/` or `-` after the prefix, starting with a letter or digit. Built-in names never start with `custom:`, so no release can take a name a host chose.
- **`drawsmith-custom-<name>`**, as a class in Mermaid text, carries a host's shape: `toMermaid` writes it on each node of a `custom:` shape and `fromMermaid` turns it back into the shape wherever no `classDef` defines it. `<name>` is the part after `custom:` with `_` written as `__`, `.` as `_d`, `:` as `_c` and `/` as `_s`. Its form is kept from release to release, so text written by one release reads back in the next.
- **The ids the Mermaid import makes.** Mermaid's own ids are kept as written. Where Mermaid gives none, the import makes them: `link:<n>` (flowchart links, class and ER relations, state transitions, mind map edges), `subgraph:<n>`, `message:<n>`, `fragment:<n>`, `activation:<n>`, `note:<n>` and `box:<n>` in a sequence diagram, `note:<n>` and `note-link:<n>` for class and state notes, `start:<scope>` and `end:<scope>` for a state diagram's `[*]`, `node:<n>` in a mind map, `link:<n>` for requirement and C4 relations, `section:<n>`, `period:<n>`, `event:<n>` and `link:<node id>` in a timeline (with `title` for its title), and `section:<n>`, `task:<n>` and `link:<node id>` in a user journey (with `title` for its title), each counted in source order. No Mermaid id contains `:`, so they never collide with one, and the same text always gives the same ids. Their forms are kept from release to release.
- **Package names.** `@drawsmith/mcp` is held for the MCP server and is empty today. The editing session with no framework (`packages/react/src/editor`) stays inside `@drawsmith/react/edit` until a second binding needs it; it will then be published as `@drawsmith/react/session`, and no entry will be named `@drawsmith/react/editor`.

## The design system in `registry/`

Lineweight, in `registry/`, is not a package and has no version. A host copies its parts into its own project with the shadcn command line and owns that code from then on: a later copy may differ, and nothing updates a copy already made. Two things are promised all the same:

- **The `data-slot` table** in `registry/README.md`: the slots and states listed there are stable, so a stylesheet or a test a host wrote against them keeps working on a newer copy of the part. `scripts/registry-slots.test.ts` and the gallery's page check fail when a part loses one.
- **It reaches the engine only through published entries**, by their names (the `published` rule in `scripts/module-boundaries.json`), so a copied part goes on working against any later minor release of the packages it names.

## What is not promised

- Names tagged `@internal` in the source. They are exported only so that one entry of a package can reach another by the package's name, and are left out of the published declaration files.
- Every entry under an `internal/` export (`@drawsmith/core/internal/mermaid/read/*`, `@drawsmith/react/internal/content`), which other entries load on demand, and the layout worker `@drawsmith/core/layout/elk-worker`, which a bundler starts.
- The examples in `examples/`, which show the packages in use and change with them.
- Anything under `src/` reached by a path rather than a published entry.

## How this page is kept true

`scripts/compatibility.test.ts`, run by `bun run test`, holds this page to the code:

- It reads every closed list the published entries reach (`scripts/lib/closed-lists.ts`: unions of two or more string or number literals, tuples of them written `as const`, and the tag of a union of objects told apart by one literal property, found through the type checker from each entry's exports, `@internal` names and `internal/` entries left out) and fails when one is missing from the tables above, or when a table names one that is gone.
- It reads every `data-drawsmith-*` attribute named in the packages' source, and every `drawsmith-*` class written out whole as a `className` or `class` value, and fails when one is not named on this page. A class built from a value (`drawsmith-${part}`) and the CSS variables are not read; the lists that make them, `ScenePart` and `PaletteKey`, are.

It cannot tell whether a list is rightly called fixed, whether a value was added in a minor release or a major one, or whether the advice for a value you do not know is right; those are for whoever changes the list. It sees lists only through types: a value checked at run time against a plain `string` is not a list to it, nor are the fields of an open record such as `MarkStyle`. A list written in place is named by the first place it is reached from, so moving a type can change the name the table must use.
