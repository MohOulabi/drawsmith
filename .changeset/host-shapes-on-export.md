---
'@drawsmith/core': minor
'@drawsmith/cli': minor
'@drawsmith/export': minor
---

A host's own shapes survive an export as far as the format allows, and a format that loses something says what. Nothing is removed or renamed, and a document with no host shape exports exactly as before.

**Adds.**

- `ShapeDefinition.standIn`: the built-in shape a node of a host's shape stands in as where the shape itself cannot be, such as Mermaid. Absent: `rect`. A name that is not a built-in shape refuses the list with the definitions' other faults. Nothing is drawn differently: a reader without the definition still draws a rectangle, since the document names only the host's shape (the stand-in is the definition's, not a field of the document).
- `toMermaid(doc, { shapes })`: `ToMermaidOptions` takes `shapes` as every consumer does (it extends `Pick<DrawingOptions, 'shapes'>`). Each host shape is written as its stand-in's Mermaid shape, with one warning per shape under the new code `stand-in`, whose `hostShape` (`HostShapeLoss`) names the stand-in, the shape's nodes, those whose settings under `meta` are not carried and those whose lines end at the shape's own named points. Those settings and points are said there and no longer as `dropped`.
- In every type with classes (flowchart, class, ER, state, mind map), the shape's name travels as the class `drawsmith-custom-<name>`, which `fromMermaid` and `loadMermaid` turn back into the shape wherever no `classDef` defines it, so a round trip through Mermaid keeps the shape though not its settings. Sequence and architecture diagrams have no classes, and their `stand-in` warning says the name is lost.
- `drawsmith convert --to mermaid` writes with the `shapes` given to `run`.
- `@drawsmith/export/browser`: `ExportGrade` (`whole`, `nearest`, `own`), restating the registry's, and `PngExporter.grade`, which is `whole`: a picture keeps everything drawn. `ExportContext.shapes`, the host's shapes as the editor draws with them, as the registry's context now gives them. The gallery's type check holds the two `ExportGrade`s equal, as it does the contexts.

Lineweight's editor in `registry/`: `Exporter.grade` says how much of a diagram an exporter keeps (absent: `whole`; the editor's JSON and SVG are `whole`, its Mermaid `nearest`), and for one that is not whole the export dialog heads its warnings as what the format will not keep; a whole one's are Notes. The dialog gives exporters the host's `shapes` in `ExportContext`, and its Mermaid writes each host shape as its stand-in and lists before the download, from the writer's own `stand-in` warnings, at most one line for each kind of loss over all the host's shapes together: the nodes drawn as plain shapes (naming which become which built-in while there are few), and those whose settings, connection points and shape names are not carried (`mermaidLosses`; `EditorLabels.exportLostShape`, `exportLostSettings`, `exportLostPorts` and `exportLostName`, English and Arabic, and `ExportStandInGroup`). `defaultExporters` takes the editor's name for a shape as its second argument.
