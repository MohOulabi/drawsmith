---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/markdown': minor
'@drawsmith/cli': minor
---

A layout of your own is given what a built-in is, and can be the layout your documents get.

**Adds.**

- `LayoutOptions.previous`: the geometry drawn before, as `layoutDoc` was given it, so a layout of your own can keep what was drawn in place while a diagram grows.
- `LayoutResult.edges`: routes of the layout's own, each used exactly as given. A line it leaves out is routed by the edge router, as every line was before, and a label box a route leaves out is set on the route. A route that cannot be drawn goes to the router with the new note `custom-route-unusable`.
- `LayoutResult.notes` and `LayoutEngineNote`: what a layout wants its caller to know, which reaches the layout's notes as the new code `custom-layout-note`.
- `LayoutEngine.editing` and `LayoutEditing` (`byPosition`, `bends`): what a document drawn by the layout keeps when edited. `editingOf` answers with it, so the editor shows bend, end and label handles and writes places only where the layout keeps them, and the commands that set them do nothing where it does not. A layout that says nothing is edited as before.
- `defaultLayout` and `DefaultLayout`, a drawing option taken wherever `layouts` is (`renderDiagram`, `Diagram` and its hook, the server entry, `createEditor`, `Canvas`, `EditorRoot`, the Markdown plugins, the command line's `run`): the layout a document that names none gets, one name for every kind of diagram or one for each kind listed. The document is never changed. It is part of the fingerprint a prepared drawing carries, and the steps `measure`, `layoutDoc`, `routeDoc`, `buildScene`, `createDiagramIndex`, `createEditRouter` and `visibility` take it too.
- `HostLayouts` (`layouts` and `defaultLayout` together), which `layoutOf`, `editingOf`, `placesByPosition`, `createDiagramStore` and a command's context take. `store.setLayouts` replaces them in place, and an editor given either writes it to its store.
- `layoutOf(doc, host)` is now public in `@drawsmith/core/edit`: the layout a document is drawn with, for a layout picker.

**Changed.**

- The radial layout is run as a layout engine, on the terms a host's own has. Its places and lines are the same. When a mind map has both a frame that cannot be drawn and a line that is not the tree's, the `empty-group` notes now come after `radial-not-a-tree`.
- A layout engine's result may leave the nodes a folded branch hides without a position.
- `setLayout` writes the host's default layout for a document as no layout at all, as it does the engine's own choice.
