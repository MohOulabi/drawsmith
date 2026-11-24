---
'@drawsmith/react': minor
---

The clipboard is attached to an editing session as an extension, through the list `connectedCopy` goes through and with the context every extension is given. Nothing changes for a host: it is on unless `createEditor` is given `clipboard: false`, which stays the one way to turn it off, and `onClipboard` is told what each copy, cut and paste did. To make that possible without reaching inside the session, `ExtensionContext` adds `visibleRect()`, the part of the canvas in view, and `layoutContext()`, what the session measures and lays out with at that moment (its shapes, measurer, icons, theme, layout worker and words). `LayoutContext`, the type `layoutContext()` gives and `addBeside` and `attachClipboard` already took, is exported by name. A host with a clipboard or an importer of its own can now write it as an extension that lays out what it brings in as the session would.
