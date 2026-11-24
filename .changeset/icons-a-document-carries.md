---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A document can carry its own icons, so a diagram with a logo draws the same on a page, on a server and in every export with no icon set from the host.

**Adds.**

- `DiagramDoc.icons`, a list of `DocIcon` (`id`, `viewBox`, `paths`, and `colors: 'keep'` for a glyph that keeps the colours its paths carry). It holds checked path data, never SVG markup, and each glyph is read again before it is drawn, as a host set's are. A node draws one by naming it `doc:<id>` in its `icon` (`DOC_ICON_PREFIX`). `LIMITS` gains `docIcons` (256), `iconPaths` (64) and `iconPathLength` (32,768). `coerceDoc` leaves out an icon it cannot use and the later of two with one id, `validateDoc` refuses them, and the JSON Schema describes the field.
- `IconPath` is now defined with the document's types in the main entry. `@drawsmith/core/svg` still exports it.
- `docIconSet(doc)` in `@drawsmith/core/svg`: the icons a document carries as an `IconSet`. `measure` draws with them before the `icons` it is given, so every drawing of a document has them: `renderDiagram`, the viewer, the server entry, the editing session, PNG export, the command line and the Markdown plugins.
- The command `setDocIcon` (`SetDocIconArgs`, `DocIconContent`) and `docIconName` in `@drawsmith/core/edit`: keeps a glyph in the document and draws it on nodes as one undo step. The glyph is named by its content, so the same one is kept once, and icons no node draws any more are taken out. Its label and step are in `Labels`.
- `Elements.icons`: `collectElements` takes the icons the copied nodes draw, and `paste`, `duplicate` and `insertTemplate` add the ones the document lacks, renaming one whose id the document uses for another glyph. The clipboard, an import placed beside the diagram and one put in its place carry them.
- `useIcons` gains `document` (the icons the document carries, as a picker lists them) and `addIcon(icon)`, which runs `setDocIcon` on the selection. Its `glyph(name)` looks in the document's own icons first.
