# @drawsmith/react

React bindings for Drawsmith. Today: the `Diagram` view, the `useDiagramScene` hook it is built on, and a scene renderer. The editing parts come later.

```tsx
import { Diagram } from '@drawsmith/react';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';

<Diagram source={mermaidText} />;
```

- `source` is Mermaid text, bare or inside a chat reply; `doc` is a Drawsmith document (or any JSON, repaired by `coerceDoc`).
- Without a height from the page the diagram takes its own height at the width it has, never larger than its natural size. Give it a height (`className` or `style`) and it fills that box and fits the drawing inside.
- `theme` is `light`, `dark` or `auto`; absent, the page's `theme.css` variables apply.
- `onNodeClick` and `onEdgeClick` get the id and the document's element. A `ref` gives `fit`, `zoomIn`, `zoomOut`, `zoomTo` and `reset`.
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
