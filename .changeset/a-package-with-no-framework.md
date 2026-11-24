---
'@drawsmith/dom': minor
'@drawsmith/react': minor
'@drawsmith/core': patch
---

Add `@drawsmith/dom`, Drawsmith in a page with no framework. Until now the editing session had no React in it but shipped inside `@drawsmith/react`, so a page written with plain scripts had to install React to edit a diagram, and a binding for Vue, Svelte or a web component had nothing to build on.

`@drawsmith/dom` holds the mark store (`createMarks`, `isMark`, `isMarkStore`) and the types of the viewport (`Viewport`, `ViewportMode`, `ViewportController`). `@drawsmith/dom/edit` holds the editing session (`createEditor` and its types), the keyboard map (`createKeymap`, `DEFAULT_BINDINGS`, `formatKeys` and the rest), the clipboard (`attachClipboard`, `addBeside`, `replaceDoc`), the labels (`DEFAULT_LABELS`, `mergeLabels`), the element tree and find (`elementTree`, `findElements`) and snapping (`createSnap`, `snapPort`). The code is the same code, moved.

For a React host nothing moves. `@drawsmith/react` and `@drawsmith/react/edit` pass on every one of those names a React host uses, values and types, and `@drawsmith/dom` is installed with `@drawsmith/react` as its dependency, at the same version in every release. A React host installs and imports the React package alone, so it can never hold two versions of the session.

Removes `createEditor` from `@drawsmith/react/edit`. This is the one name not passed on, and the reason is that one job should have one place to get it from. In React the canvas starts the session (`Canvas`, or `EditorRoot` with a canvas inside) and `useEditorSession()` gives it, so a React host has no need to call `createEditor` itself. A page with no framework imports it from `@drawsmith/dom/edit`. The same function under two package names would be two ways to do one thing, and it could never be taken away after a release. A page that does import it from the React entry fails to compile, with the compiler saying the name is exported as a type only. Change the import to `@drawsmith/dom/edit`.

Adds `session.getItemShift(item)` and its type `ItemShift`. A session moves the items of a large diagram by a transform while they are dragged, and a renderer asks the session how far, so it can draw the item as built with one attribute changing. The React canvas asked a function of the module before. Asking the session means a page that somehow loaded two copies of the package still draws a moved item where it is.

In `@drawsmith/core` nothing public changes: the theme a font set's keys give (`fontSetTheme` in `@drawsmith/core/font-set`) is now the one definition the viewer and the editor use too.
