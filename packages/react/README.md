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

## On a server

`@drawsmith/react/server` has `ServerDiagram` (a Server Component), `prepareDiagram` (a drawing to pass to `Diagram` as `prepared`, so hydrating draws nothing again) and `StaticDiagram` (markup with no script). For the diagram as an SVG string, use `renderDiagram` from `@drawsmith/core/render`.
