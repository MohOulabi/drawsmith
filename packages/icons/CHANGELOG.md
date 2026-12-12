# @drawsmith/icons

## 0.4.3

The first published release.

### Added

- Adds what an icon picker needs to every set. A set made by `createIconSet` now has `names()`, each icon once under its own name in the order given, and takes a `label`. `builtinIconSet` is labelled "Built-in". `iconifyIconSet` and `cloudIconSet` take a `label` too, and an Iconify set without one uses the name it gives itself. Before this, `useIcons` listed no names for the built-in icons.
- Combining icon sets has one name and one home.

  - Adds `combineIcons(sets)` to `@drawsmith/core/svg`, for the `IconSet` type in `@drawsmith/core`: several sets as one, the first that has a name winning, with the sets kept on it as `sets` so `useIcons` lists them apart.
  - Removes `combineIcons` from `@drawsmith/react/edit`: import it from `@drawsmith/core/svg`, which every host that draws already has.
  - Removes `combineIconSets` from `@drawsmith/icons`, which did the same job without keeping `sets`: write `combineIcons([iconifyIconSet(tabler), builtinIconSet])` with core's function. The icons package still depends on nothing; its sets go into core's function as they go everywhere core's `IconSet` is expected.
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
- Adds `svgIconSet` in the new entry `@drawsmith/icons/svg`, the plain way to draw with your own SVG files. It takes each icon's SVG text by name with a `prefix`, a `label` for a picker and `glyphColors`, and gives a set whose icons are named `prefix:name`, with `explain(name)` saying why one is not drawn. `cloudIconSet` is now built on it and behaves as before.

### Fixed

- Fixes icons drawn with a piece out of place. An icon made of several shapes had each later shape moved by where the one before it ended whenever that shape's path began with a relative move. Nine built-in icons were drawn wrong (`api`, `broadcast`, `bug`, `cluster`, `container`, `loadbalancer`, `package`, `service`, `terminal`), and so was any Iconify or cloud icon written that way. Filled shapes that overlap are now kept as separate paths, so one never cuts a hole in another.
