# @drawsmith/dom

Drawsmith in a page with no framework. The package knows the DOM and nothing else: it holds the viewer's viewport, the marks a host puts on drawn elements, and the editing session, which reads the pointer and the keys on one `<svg>` element and changes the diagram. Use it for a page written with plain scripts, or to write a binding for a framework Drawsmith has none for yet.

A React app does not install this package. `@drawsmith/react` is built on it and passes on every name a React app uses. This is a beta before version 1, so the APIs may still change.

```sh
npm install @drawsmith/dom @drawsmith/core
```

## An editor in a plain page

The session does not draw. It hands out the picture as plain records, and the page draws it with `renderSvg` and the overlay with `drawOverlays`:

<!-- check: import type { DiagramDoc } from '@drawsmith/core'; declare const doc: DiagramDoc; -->
```ts
import { createDiagramStore } from '@drawsmith/core/edit';
import { renderSvg } from '@drawsmith/core/svg';
import { createEditor } from '@drawsmith/dom/edit';
import { drawOverlays } from '@drawsmith/dom/overlay/draw';

const svg = document.querySelector('svg')!;
svg.setAttribute('tabindex', '0'); // the keys reach the session while it has focus

const store = createDiagramStore({ doc });
const session = createEditor(svg, { store });

// One group takes the view, so pan and zoom never draw anything again.
const stage = document.createElementNS('http://www.w3.org/2000/svg', 'g');
const picture = document.createElementNS('http://www.w3.org/2000/svg', 'g');
stage.append(picture);
svg.append(stage);
session.viewport.subscribe(view =>
  stage.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.zoom})`)
);

function paint() {
  const scene = session.getScene();
  picture.innerHTML = scene ? renderSvg(scene, { colors: 'page' }) : '';
  const drawn = picture.firstElementChild;
  drawn?.setAttribute('x', String(scene?.viewBox.x ?? 0));
  drawn?.setAttribute('y', String(scene?.viewBox.y ?? 0));
}
session.subscribe(paint);
paint();
drawOverlays(session, stage);
```

People can now select, drag, resize, connect, type, delete and undo on the element. `store.getState().doc` is the diagram to save, and `session.destroy()` ends the session. Options that change later reach a running session in place: `setTheme`, `setFontSet`, `setLabels`, `setMarks`, `setCanConnect`, `setSnapping` and `setDefinitions` keep the selection, the history and the view.

## Entries

| Entry | What it holds |
| --- | --- |
| `@drawsmith/dom` | The mark store (`createMarks`, `isMark`, `isMarkStore`) and the viewport's types. A page that only shows diagrams imports this one and ships no editing code |
| `@drawsmith/dom/edit` | The editing session (`createEditor`), the keyboard map (`DEFAULT_BINDINGS`, `createKeymap`, `rebind`, `formatKeys`, and `listShortcuts` for a panel that lists the keys), the clipboard (`attachClipboard`, `addBeside`, `replaceDoc`), the words (`DEFAULT_LABELS`, `mergeLabels`), the element tree and find, snapping (`createSnap`), and `admitImport` and `admitExport`, which ask a host's import and export hooks |
| `@drawsmith/dom/overlay` | The look of everything drawn over the diagram while it is edited, as plain records: `defaultLooks` and `layOutOverlay` |
| `@drawsmith/dom/overlay/draw` | `drawOverlays`, which keeps an SVG group in step with a session's overlay, with any look replaced by your own |
| `@drawsmith/dom/stream` | `createStream`: Mermaid or JSON text written into an editor as it arrives, while a person may still be editing |
| `@drawsmith/dom/make-room` | `makeRoom`: room made round something that grew, in a running session |

## Keys, words and the clipboard

The keyboard map is data. `DEFAULT_BINDINGS` is the list a session starts with, and `createKeymap`, `addBinding`, `rebind` and `removeBinding` make another. `formatKeys` writes a binding as the keys of the reader's platform.

Every word the session says is in one dictionary. `DEFAULT_LABELS` is the English one, and `mergeLabels` puts your own words over it.

Copy, cut and paste are on unless `createEditor` is given `clipboard: false`. A paste takes Drawsmith JSON, Mermaid, PlantUML and draw.io.

## Marks

A mark is a host's word on a drawn element, for live state such as a step that is running. `createMarks()` makes a store of them, and `session.marks` is the session's own. A mark is never part of the document.

## Snapping

`snapping` on `createEditor` chooses what a drag snaps to: `{ distance, align, spacing, sameSize }`, each switch on unless `false`, or `false` to turn all of it off, the grid included, as holding Cmd or Ctrl does for one drag. `createSnap` and `snapPort` are the same snapping over plain `{ x, y, w, h }` boxes, for a host that drags things of its own.

## Docs

The Drawsmith docs have a guide, "An editor without React", and a reference page for each entry.

## Licence

MIT
