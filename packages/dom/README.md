# @drawsmith/dom

Drawsmith in a page with no framework. The package knows the DOM and nothing else, so a page written with plain scripts installs no React, and a binding for Vue, Svelte or a web component is built on it. `@drawsmith/react` is such a binding.

It has two entries. A page that only shows diagrams imports the first and ships no editing code.

| Entry | What it holds |
| --- | --- |
| `@drawsmith/dom` | The mark store (`createMarks`, `isMark`, `isMarkStore`) and the types of the viewport (`Viewport`, `ViewportMode`, `ViewportController`) |
| `@drawsmith/dom/edit` | The editing session (`createEditor`), the keyboard map, the clipboard, the labels, the element tree and find, and snapping |

A React host does not install this package. `@drawsmith/react/edit` passes on every name here that a React host uses.

## The editing session

`createEditor(svg, { store })` starts a session on one `<svg>` element. The store comes from `@drawsmith/core/edit` and holds the document and its history.

```ts
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { createEditor } from '@drawsmith/dom/edit';

export function startEditor(svg: SVGSVGElement, doc: DiagramDoc) {
  const store = createDiagramStore({ doc });
  const session = createEditor(svg, { store });
  return { session, stop: () => session.destroy() };
}
```

The session listens to the pointer and the keys on the element, changes the document through the store, and keeps a picture of the document that is always right. It does not draw. It hands out what to draw, and the page or the binding draws it:

- `session.getScene()` is the scene, as plain records. `renderSvg` in `@drawsmith/core/svg` turns it into SVG text.
- `session.getOverlay()` is what goes over the scene: the selection, the handles, the guides and the hint.
- `session.viewport` is pan, zoom and fit. Apply `session.viewport.get()` to the group that holds the scene as `translate(x, y) scale(zoom)`.
- `session.subscribe(listener)` calls the listener whenever any of these change.

Options that change later reach a running session in place: `setTheme`, `setFontSet`, `setLabels`, `setMarks` and `setDefinitions` keep the selection, the history and the view.

## Keys, labels and the clipboard

The keyboard map is data. `DEFAULT_BINDINGS` is the list the session starts with, and `createKeymap`, `addBinding`, `rebind` and `removeBinding` make another one. `formatKeys` writes a binding as the keys of the reader's platform.

Every string the session says is in one dictionary. `DEFAULT_LABELS` is the English one and `mergeLabels` puts your own words over it.

Copy, cut and paste are on unless `createEditor` is given `clipboard: false`. `attachClipboard`, `addBeside` and `replaceDoc` are the parts a clipboard or an importer of your own is made from.

## Marks

A mark is a host's word on a drawn element, for live state such as a step that is running. `createMarks()` makes a store of them, and `session.marks` is the session's own. A mark is never part of the document.

## Snapping

`createSnap(still, options)` and `snapPort` are the snapping the session uses, over plain `{ x, y, w, h }` boxes with no idea of documents. They are exported for a host that drags things of its own.

The session's own snapping is chosen with `snapping` on `createEditor`, and again on a running session with `session.setSnapping`: `{ distance, align, spacing, sameSize }`, each switch on unless false, or `false` to turn all of it off, the grid included, as holding Cmd or Ctrl does for one drag. The overlay's `guides` are every guide that holds: `align` lines, `gap` markers and `size` markers. Draw nothing for a kind you do not know.
