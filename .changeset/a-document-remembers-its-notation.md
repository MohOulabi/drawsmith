---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/export': minor
'@drawsmith/cli': minor
---

A document remembers the notation it was read from, and goes back as it.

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
