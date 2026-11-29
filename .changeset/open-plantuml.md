---
'@drawsmith/core': minor
'@drawsmith/cli': minor
'@drawsmith/dom': minor
---

PlantUML opens as documents.

**Adds.**

- `@drawsmith/core/plantuml`, an entry of its own, with `fromPlantUML(text)`: sequence, class, activity (the current syntax), state, component, deployment, use case and entity relationship diagrams, mind maps (`@startmindmap`) and work breakdowns (`@startwbs`) read into documents of the kinds Drawsmith already draws. It gives `ok` with the PlantUML `type`, the document and its `warnings`, `unsupported` with the type for one that is not read (Gantt charts, JSON, YAML, timing diagrams, wireframes, object diagrams and the rest), or `empty` (`empty`, `not-plantuml`). It never throws. A line it does not understand is a warning with its line and column and is skipped. The document's `notation` is `{ name: 'plantuml', type }`.
- `@drawsmith/core/plantuml/load`, with `loadPlantUML(text)`: the same result as a promise, loading the reader for one type only when a diagram of that type arrives.
- Its types and lists: `FromPlantUMLResult`, `PlantUMLImported`, `PlantUMLUnsupported`, `PlantUMLEmpty`, `FromPlantUMLOptions`, `PlantUMLType` with `PLANTUML_TYPES`, and `PlantUMLWarning` with `PlantUMLWarningCode` and `PLANTUML_WARNING_CODES`.
- Colours written on an element and the fill, outline and text colours of `skinparam` are kept. Other styling gives one warning for each kind of thing. The preprocessor is not run and nothing is fetched: each `!include`, `!define`, `!procedure`, `!theme` and variable is a warning.
- `drawsmith convert` reads `.puml`, `.plantuml` and `.pu` files, and text with an `@start` line, and takes `--from` to say what every input holds. `render`, `check` and `layout` answer PlantUML with `convert-first`. New problem code: `not-plantuml`.
- Pasting PlantUML into the editor adds it beside the diagram. `ClipboardResult.format` gains `plantuml`.
