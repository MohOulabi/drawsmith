# @drawsmith/export

## 0.4.3

The first published release.

### Added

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
- A node's and a frame's style take `gradient`, a palette name or a hex colour the fill fades into, and `gradientDirection`, the side that colour reaches (`bottom`, the default, `right`, `top` or `left`). Words on it take the ink that reads on both colours. The SVG string, the viewer, the canvas, PNG and PDF draw it alike, the view from far away paints it as its first colour, and a text field opened on such a node shows the first colour. draw.io's `gradientColor` and `gradientDirection` are read into it and written from it, and the Mermaid writers name it as left out. `StylePatch` and `useStyle` carry it, and the ready-made editor's inspector offers it under the fill as Fades to, with the side beside it.
- A monospace font ready to use. `@drawsmith/core/font-set/mono` exports `MONO_FONT_SET`, Cascadia Mono at weights 400, 500, 600 and 700 for text set in `mono`, measured from its own tables, Arabic included. Give it as `fontSet` to the viewer, the editor, `renderDiagram`, PNG, PDF or `drawsmith render --font-set`, and put `fontFaceCss(MONO_FONT_SET)` in the page. Nothing loads it unless you import it. PNG on a server now also reads a face's file given as a `file:` URL.
- A host's own shapes survive an export as far as the format allows, and a format that loses something says what. Nothing is removed or renamed, and a document with no host shape exports exactly as before.

  **Adds.**

  - `ShapeDefinition.standIn`: the built-in shape a node of a host's shape stands in as where the shape itself cannot be, such as Mermaid. Absent: `rect`. A name that is not a built-in shape refuses the list with the definitions' other faults. Nothing is drawn differently: a reader without the definition still draws a rectangle, since the document names only the host's shape (the stand-in is the definition's, not a field of the document).
  - `toMermaid(doc, { shapes })`: `ToMermaidOptions` takes `shapes` as every consumer does (it extends `Pick<DrawingOptions, 'shapes'>`). Each host shape is written as its stand-in's Mermaid shape, with one warning per shape under the new code `stand-in`, whose `hostShape` (`HostShapeLoss`) names the stand-in, the shape's nodes, those whose settings under `meta` are not carried and those whose lines end at the shape's own named points. Those settings and points are said there and no longer as `dropped`.
  - In every type with classes (flowchart, class, ER, state, mind map), the shape's name travels as the class `drawsmith-custom-<name>`, which `fromMermaid` and `loadMermaid` turn back into the shape wherever no `classDef` defines it, so a round trip through Mermaid keeps the shape though not its settings. Sequence and architecture diagrams have no classes, and their `stand-in` warning says the name is lost.
  - `drawsmith convert --to mermaid` writes with the `shapes` given to `run`.
  - `@drawsmith/export/browser`: `ExportGrade` (`whole`, `nearest`, `own`), restating the registry's, and `PngExporter.grade`, which is `whole`: a picture keeps everything drawn. `ExportContext.shapes`, the host's shapes as the editor draws with them, as the registry's context now gives them. The gallery's type check holds the two `ExportGrade`s equal, as it does the contexts.

  Lineweight's editor in `registry/`: `Exporter.grade` says how much of a diagram an exporter keeps (absent: `whole`; the editor's JSON and SVG are `whole`, its Mermaid `nearest`), and for one that is not whole the export dialog heads its warnings as what the format will not keep; a whole one's are Notes. The dialog gives exporters the host's `shapes` in `ExportContext`, and its Mermaid writes each host shape as its stand-in and lists before the download, from the writer's own `stand-in` warnings, at most one line for each kind of loss over all the host's shapes together: the nodes drawn as plain shapes (naming which become which built-in while there are few), and those whose settings, connection points and shape names are not carried (`mermaidLosses`; `EditorLabels.exportLostShape`, `exportLostSettings`, `exportLostPorts` and `exportLostName`, English and Arabic, and `ExportStandInGroup`). `defaultExporters` takes the editor's name for a shape as its second argument.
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
- `renderPdf` also takes a list of pages (`PdfPage`: `svg`, `id`, `name`) and writes one PDF with a page each, every page its own size or the paper chosen, the fonts embedded once for the whole file. A link `#page=<id>` jumps to that page inside the PDF, a link to a page that is not there is left out with the warning `page-link-missing`, and the pages' names are the PDF's outline. It gives `PdfPagesFile`, with each page's size in `pages`. `renderDiagramPdf` takes a file of pages (`DiagramFile` or its JSON text) and gives the same statuses, with `page` on what is said about a page and on a page that cannot be drawn. `pdfExporter` says `pages: 'every'` and writes every page of the `file` an export dialog gives it. One SVG gives the same bytes as before.
- Exports labels in several looks. `flattenSvg` keeps each run of a line as a `<tspan>` of its own, a stretch of characters the bundled family lacks a run of its own beside it with the same look, never a run inside a run, and leaves a run in italic to an oblique face rather than skewing its line. The package now ships oblique faces of Fustat and Inter Arabic in `dist/fonts` (`Fustat-Italic.ttf`, `Fustat-BoldItalic.ttf` and the rest): every outline leant as a browser leans an upright face, with the same advances. The server PNG entry draws with them when a picture holds a run in italic, and the wasm entry makes them in memory from the bundled fonts it is given. The PDF sets each run in its own weight, slant, size and colour, draws lines under and through runs, and writes a run's link as a link of its own. `checkFlatSvg` now names a run left inside another.
- Adds shadows under nodes and frames, drawn the same in the viewer, the editor's canvas, an SVG string, the flat SVG, a PNG and Markdown.

  Adds:

  - `style.shadow` on a node and on a group: the name of one of the theme's shadows. Only the element's outline casts it, never its words, its icon or the lines inside its shape, and an element with no outline casts none. An edge takes none, and absent means none. `coerceDoc`, `validateDoc` and the JSON Schema hold its form (`SHADOW_RE`, `LIMITS.shadowNameLength`), `StylePatch.shadow` sets and clears it through `styleSelection`, and `useStyle` reads it for nodes and frames, with `shadows`, the names the theme draws, for a panel to offer.
  - `Theme.shadows`, by name, with the type `Shadow` (`x`, `y`, `blur`, each up to 64): where a shadow falls and how blurred it is, the same in both modes. `ThemeColors.shadows` gives the colour each is cast in per mode, its strength as the colour's alpha, and a mode that leaves a name out takes the other mode's. The default theme has `low` and `high`. `createTheme` is the one way to change the numbers or add a name.
  - The variable `--drawsmith-shadow-<name>` for each shadow, in `theme.css`, `themeCss` and `scopedThemeCss`, and in a standalone SVG for the shadows it uses. It is the one way to restyle a shadow's colour and strength on a page.
  - `shadowLooks(theme)` and `shadowVariables(theme, mode, names?)` in `@drawsmith/core/theme`: the theme's shadows resolved, and their variables.
  - `SceneItem.shadow` and the type `SceneShadow`: the theme's shadow as an item carries it. The builder draws it into the item, after any `transformScene`, as a group of copies of the item's outline first among its elements, with the class `drawsmith-shadow-copies` and `data-drawsmith-shadow-copies`, each copy moved by the shadow's offset, grown by a wider stroke and faded by `fill-opacity` and `stroke-opacity`. How many copies follows the blur, from three to eight, and one for a hard shadow, and their opacities are worked out for the fainter of the shadow's two colours. The group lets the pointer through and is not part of the item for measuring: `isShadowCopies` and `ownElements` in `@drawsmith/core/svg` tell it apart. A `transformScene` may add a shadow to an item that draws an element's body. `ScenePath` takes `fillOpacity` and `strokeOpacity`, and `SceneGroup` takes `pointerEvents` and `data-drawsmith-shadow-copies`.
  - `data-drawsmith-shadow` on an item's group. No filter is written, so many shadowed nodes pan and zoom as plain ones do. A drawing that uses no shadow is written byte for byte as before.
  - The note `shadow-not-drawn` in `MeasureNote.code`, one for each name the theme does not draw, saying what the theme lacks. It reaches `renderDiagram`'s warnings, the viewer's and the command line's problems as `shape-not-drawn` does.
  - `embeddedCss` takes a fourth argument, the names of the shadows a drawing uses.
  - `flattenSvg` reads the theme's shadow colours for an SVG that takes its colours from the page. A colour keeps its alpha, which each copy's own opacity multiplies in resvg as in a browser.

  The view from far away draws no shadows: their copies are hidden from the first far level. The Mermaid writers leave `style.shadow` out and report it in the words every style property gets. The picture of a selection and the drawing's view box grow by a shadow's reach.

  Changes: a document that held a field named `shadow` under `style` before this release had it kept under `meta.$drawsmith`. A kept value that is a valid name is now lifted back into `style.shadow`, as every field a later release learns is.

### Fixed

- A font given to a PNG that cannot be drawn with now says so. In `@drawsmith/export/node`, a `fallbackFonts` path that cannot be read, or a file or bytes that are not a TrueType, OpenType or WOFF font, was passed over without a word and the PNG came out in the bundled fonts. Now each font is read before drawing, and one that cannot be is left out with the warning `font-unreadable`, whose message names the path (or `fallbackFonts[i]` for bytes). A font set's files are checked the same way. The PNG is drawn with the other fonts, as before.

  `renderPng` now gives `warnings` beside `png`, `width` and `height`, and `renderDiagramPng` puts the PNG's warnings after `renderDiagram`'s. Each is a `PngWarning`, exported from both entries: `from: 'png'`, a stable `code` and a `message`. In `@drawsmith/export/wasm`, bytes in `fonts` that are not a font are left out with the same warning, where resvg passed over them before. A WOFF2 file given as bytes still throws, as before; given as a path it is now left out with this warning.
- A PNG drawn on a server or in wasm now says which characters no font given has, as the PDF does. Japanese text drawn with no font for it came out as empty boxes with nothing said. Now `renderPng` and `renderDiagramPng` in `@drawsmith/export/node` and `renderPng` in `@drawsmith/export/wasm` give the warning `glyph-missing`, naming up to twelve of those characters with their code points and the option a font for them goes in. Each font's character map is read before drawing, so nothing is added to install. On the server with `systemFonts` the warning is not given, since the machine's fonts may have the characters.
- On a server, `renderPdf` and `renderDiagramPdf` read the bundled fonts only from files. A Server Component in Next.js whose bundle moved them to a page's address used to wait for ever while the page was built. It now finishes at once with `font-unreadable` warnings that say to list `@drawsmith/export` in `serverExternalPackages`.
- Dashes of merged lines fall in step. A dashed line merged with others at its `to` end counts its dashes from there (`EdgePath.dashFrom`, written as the path's `stroke-dashoffset`), so lines of different lengths no longer turn the stretch they share nearly solid. The PDF writer reads the offset, and a line cut to the view keeps it.
- The PDF writer names each bundled font file by its own address, so Next.js's default bundler no longer draws every bundled face from one file (a route's PDF came out in the bold face), and in a server bundle that gave the fonts a page's address it reads them from beside its own files. Files are read through `process.getBuiltinModule` where there is one, which a server bundle cannot take away. `harfbuzzjs` that is installed but cannot start now gives an error with its cause and the `serverExternalPackages` setting that fixes it in Next.js, in place of saying it is not installed. With that setting, and `module` left out of the page's bundle, the PDF writer runs in a Next.js client component and in a Server Component that Next.js prerenders.
- `png` from `renderPng` and `renderDiagramPng` (server and wasm) and `pdf` from `renderPdf` and `renderDiagramPdf` are typed `Uint8Array<ArrayBuffer>`, as they always were when they ran, so a route passes them to `new Response` or `new Blob` with no copy.
