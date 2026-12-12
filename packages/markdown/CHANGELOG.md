# @drawsmith/markdown

## 0.4.3

The first published release.

### Added

- A diagram kind of your own is one plain object, and a document may name it.

  **Adds.**

  - `defineKind`, `Kind` and `KindSpec` in `@drawsmith/core`: a kind is an object with a `custom:<name>` name, a `layout` (the name of a built-in layout, or a layout of its own as `{ run }`) and an `editing`. With `extends` a kind starts from another: `editing` is merged name by name, a name given as `null` is removed, and every other field given replaces the one it had. `defineKind` returns the finished kind, with no `extends` left in it.
  - `KindEditing`: how a kind is edited, under the names a layout already uses (`byPosition`, `bends`), and `ends`. A facet left out is as the kind's layout has it.
  - `kindProblems(kind)`: everything that keeps a kind from being used, as a list of sentences. It never throws.
  - `kinds`, a drawing option taken wherever `layouts` is in the engine (`renderDiagram` and its halves, `measure`, `layoutDoc`, `routeDoc`, `buildScene`, `createDiagramIndex`, `visibility`, a command's context), in `Diagram` and its hook, in the Markdown plugins, and as a list of a `Pack`, which `combinePacks` joins. A list that cannot be used fails as a list of shapes does, naming each problem.
  - A document's `kind` may be `custom:<name>` (`KindName`). `validateDoc` accepts it and reports any other unknown name with the new code `invalid-kind`. `coerceDoc` keeps it. The published JSON Schema says the same.
  - A document of a kind that was given is laid out by the kind's layout, on the path a layout of your own runs on. A group whose rule is the kind's name is a region of that kind, laid out the same way where the group stands.
  - `layoutOf` and `editingOf` ask the kind first. The model `editingOf` names for a kind is the kind's name.
  - Two layout notes. `kind-not-known`: the document names a kind that was not given, so it was drawn as a plain one and is kept as it is. `layout-ignored`: the document names a layout and its kind has another, so the kind's was used.
  - `KindContext`, `KindStart`, `Move`, `Pointer`, `Landing`, `LandingRun` and `Way`: the records a kind's own moves are written in. Nothing reads a move yet.

  **Changed.**

  - `DiagramDoc.kind` is a `KindName`, which is a `BuiltinKind` or `custom:<name>`. `BuiltinKind` is still the list of built-in kinds. `readRows` and `kindWithin` take and give a `KindName`.
  - A kind of your own that has a layout wins over the document's `layout` and over `defaultLayout`. A built-in kind still only chooses the layout of a document that names none, as before.
  - `HostLayouts` also holds `kinds`.
  - `LayoutEngine.editing` is unchanged, and a kind says the same thing under the same names. The layout inside a kind has no `editing`: `kindProblems` refuses one, so there is one place a kind says it.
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
- A `drawsmith` block may hold a file of pages. Its first page is drawn, or the page the fence names with `page=<id or name>`. A page the file does not have, or `page=` on a block that holds one diagram, is a block that cannot be drawn, handled as `failure` says. The page joins the cache key and the ids only when it is given, so every drawing made before keeps its bytes.
- `remarkDrawsmith` is also the package's default export, and the CommonJS build's `module.exports` is the plugin itself with every named export on it, so Next.js's MDX setup under Turbopack takes the plugin by the package's name, `['@drawsmith/markdown', options]`, with no file of your own. The named exports are unchanged.
