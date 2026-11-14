---
'@drawsmith/react': minor
---

Remove `@drawsmith/react/ui` and `@drawsmith/react/ui.css`, the optional kit of editor controls (`Editor`, `Toolbar`, `Palette`, `ZoomControls`, `ContextMenu`, `Inspector`, `LayersPanel`, `CommandPalette`, `Minimap`, `ExportDialog`, `ExportButton`, `ImportDialog`, `ImportButton`, `readImport`, and the `UiLabels` dictionary with `DEFAULT_UI_LABELS`, `UiLabelsProvider` and `useUiLabels`). This breaks any page that imports them.

The editor that replaces them is Lineweight's, the design system kept in the repository's `registry/` as a shadcn registry. A host copies the complete editor into its own project with the shadcn command line (`npx shadcn@latest add <where it is served>/r/whole-editor.json`, after the `lineweight` tokens) and owns the code from then on: `Editor` with its document bar, tool rail and shape palette, inspector, element list, history list, context menu, command palette, minimap, zoom control, and import and export dialogs, each replaceable, with stable `data-slot` and `data-*` state attributes. Its words are in `labels.tsx`, in English and Arabic. A PNG export is still `pngFormat` from `@drawsmith/export/browser`, now passed to the editor's `exportFormats`. Everything the kit was built from stays in `@drawsmith/react/edit`: `EditorRoot`, `Canvas` and the hooks.
