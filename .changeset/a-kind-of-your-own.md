---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/markdown': minor
---

A diagram kind of your own is one plain object, and a document may name it.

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

- `DiagramDoc.kind` is a `KindName`, which is a `DiagramKind` or `custom:<name>`. `DiagramKind` is still the list of built-in kinds. `readRows` and `kindWithin` take and give a `KindName`.
- A kind of your own that has a layout wins over the document's `layout` and over `defaultLayout`. A built-in kind still only chooses the layout of a document that names none, as before.
- `HostLayouts` also holds `kinds`.
- `LayoutEngine.editing` is unchanged, and a kind says the same thing under the same names. The layout inside a kind has no `editing`: `kindProblems` refuses one, so there is one place a kind says it.
