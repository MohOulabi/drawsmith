# @drawsmith/react

React bindings for Drawsmith: the `Diagram` view, the `useDiagramScene` hook it is built on and a scene renderer; editing in `@drawsmith/react/edit`; an optional kit of controls in `@drawsmith/react/ui`; and drawing on a server in `@drawsmith/react/server`.

```tsx
import { Diagram } from '@drawsmith/react';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';

<Diagram source={mermaidText} />;
```

- `source` is Mermaid text, bare or inside a chat reply; `doc` is a Drawsmith document (or any JSON, repaired by `coerceDoc`).
- Without a height from the page the diagram takes its own height at the width it has, never larger than its natural size. Give it a height (`className` or `style`) and it fills that box and fits the drawing inside.
- `colors` is `light`, `dark`, `system` (the reader's system setting) or `page`, the default, where the page's `theme.css` variables apply.
- `onNodeClick` and `onEdgeClick` get the id and the document's element. A `ref` gives `fit`, `zoomIn`, `zoomOut`, `zoomTo`, `reset`, `getViewport`, `focusNode` and `relayout`.
- `renderLoading`, `renderUnsupported`, `renderEmpty` and `renderError` replace the quiet default states. Bad input never throws.

Layout runs in a Web Worker in browsers. In Vite's dev server, leave `@drawsmith/core` out of dependency pre-bundling, or layout falls back to the main thread (it still works):

```ts
// vite.config.ts
optimizeDeps: {
  exclude: ['@drawsmith/core'],
  include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
},
```

Production builds with Vite, webpack or Turbopack need nothing.

### Your own shapes and layouts

Shapes and layouts of your own are plain lists, given under the same names to everything that draws: `Diagram`, `useDiagramScene`, `drawDiagram`, the server entry, `Canvas`, `EditorRoot` and `renderDiagram` alike. Every option that draws (`theme`, `fontSet`, `icons`, `shapes`, `layouts`, `transformScene`, `nodeSize`, `stackLeaves`) has one type, `DrawingOptions` in `@drawsmith/core/svg`, and the editors add `rules` and `commands` (`EditingOptions` in `@drawsmith/core/edit`).

```tsx
const shapes = [{ name: 'custom:hex', size: { w: 120, h: 60 }, outline: hexPath }];
const layouts = [{ name: 'custom:column', run: columnLayout }];

<Diagram doc={doc} shapes={shapes} layouts={layouts} />;
```

Names are `custom:<name>`; the built-in shapes and commands are always there. Keep each array the same between renders: it is checked and made ready once, and a new one draws again. A list that cannot be used (a definition that is not valid, a built-in name, a name twice) does not draw, and the message names each problem. Nothing is registered anywhere, so two diagrams or editors on a page never share what they were given.

To build your own component, `useDiagramScene({ source })` returns the status, the scene and the warnings, and `<SceneSvg scene={scene} />` (or `<SceneItems>` inside your own `<svg>`) draws it. `drawDiagram` is the same chain with no React.

## Editing

```tsx
import { Canvas, EditorRoot, useCommand } from '@drawsmith/react/edit';

function Duplicate() {
  const duplicate = useCommand('duplicate');
  return (
    <button type='button' disabled={!duplicate.enabled} onClick={() => duplicate.run()}>
      {duplicate.label}
    </button>
  );
}

<EditorRoot defaultDoc={doc} onChange={save}>
  <Duplicate />
  <Canvas />
</EditorRoot>;
```

`EditorRoot` holds the document's store and gives it to the hooks inside it (`useCommand`, `useSelection`, `useStyle`, `useLayers`, `useViewport`, `useEditorSession` and the rest); `Canvas` is the editing surface. `bindings` on `EditorRoot` replaces or changes the default keys. `createEditor` is the same session with no React. A page that imports only `@drawsmith/react` ships none of this.

`@drawsmith/react/ui` is a kit built only from those hooks: `Editor` (everything in one element), or its toolbar, shape palette, inspector, layers panel, context menu, minimap, zoom controls, command palette, and import and export dialogs one by one. Its stylesheet is `@drawsmith/react/ui.css`.

### Which connections are allowed

`connectionRule` on `EditorRoot` (or `Canvas`, or `createEditor`) is asked about each connection the interface would make: while an edge is dragged, for the node under the pointer and every point the end may snap to, at most once each a frame; on the drop; when an end of an edge is moved; and by `connectSelected` (Alt+C). It gets both ends (a node and the side or port offered, none for the body), which end is being dragged, the edge when an end is moved, and the document, and answers `true`, `false`, or `{ allowed: false, reason }`.

```tsx
const rule: ConnectionRule = ({ from, to, doc }) =>
  to.id === 'start'
    ? { allowed: false, reason: 'The start takes no input' }
    : true;

<EditorRoot defaultDoc={doc} connectionRule={rule}>
  <Canvas />
</EditorRoot>;
```

Only the points the rule allows are offered; a node whose body it refuses takes the nearest point on it that it allows, or else is drawn refused (a dashed outline and the reason under it) and a drop there changes nothing. The canvas says the reason in its status region (`labels.connectionRefused`), and `useConnectionRefusal()` gives it to a host until the next press. A rule that throws counts as yes, with one warning. Ops a host applies itself are never asked about: a store's `rules` are for that.

### Live state: marks

Marks are a host's own words on drawn elements, such as a step that is running or a line that data is passing along. Each reaches the page as `data-drawsmith-mark` on the element's drawn groups (a node, an edge and its label) and on its content, and a `renderNode` is told it as `state.mark`, so a card can show a status chip without listening itself. A mark is up to eight words of letters, digits and hyphens; anything else is left out with one warning.

```tsx
// In a viewer: a store changes only the elements whose mark changed.
const marks = createMarks();
<Diagram doc={doc} marks={marks} />;
marks.update({ 'step-3': 'running', 'link:2': 'flowing' });

// In an editor: `marks` on EditorRoot or Canvas, or the root's store.
const marks = useMarks();
marks.set({ 'step-3': 'done' });
const mine = useMark('step-3');
```

Changing marks builds no new scene and lays nothing out: each drawn element listens for its own id. They survive scenes drawn again, culling and moves. They are never part of the document, the scene, an export, the server's markup or `renderSvg`. From far enough away that the diagram is merged into a few paths, marked elements that were drawn are kept as elements of their own over it, with their mark.

`theme.css` styles no mark: that is the host's CSS. Two recipes:

```css
/* A state outline on a node. */
.drawsmith-node[data-drawsmith-mark~='running'] path:first-of-type {
  stroke: var(--drawsmith-selection);
  stroke-width: 2.5;
}

/* Data moving along a line: slow and linear, with a still, heavier line
   for readers who prefer reduced motion. */
.drawsmith-edge[data-drawsmith-mark~='flowing'] path:first-of-type {
  stroke-dasharray: 6 6;
  animation: flowing 1.6s linear infinite;
}
@keyframes flowing {
  to { stroke-dashoffset: -12; }
}
@media (prefers-reduced-motion: reduce) {
  .drawsmith-edge[data-drawsmith-mark~='flowing'] path:first-of-type {
    animation: none;
    stroke-dasharray: none;
    stroke-width: 3;
  }
}
```

## On a server

`@drawsmith/react/server` has `ServerDiagram` (a Server Component), `prepareDiagram` (a drawing to pass to `Diagram` as `prepared`, so hydrating draws nothing again) and `StaticDiagram` (markup with no script). For the diagram as an SVG string, use `renderDiagram` from `@drawsmith/core/render`.

Functions cannot travel from a server to the page, so your own `shapes`, `layouts`, `icons`, `nodeSize` and `transformScene` are drawn with on the server and never sent, and the fingerprint that matches a prepared drawing to its input leaves them out. A page that prepares on a server and draws in the browser gives both the same ones: the browser shows the drawing as the server made it, and draws later inputs with what `Diagram` was given.
