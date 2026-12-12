# @drawsmith/react

Drawsmith in React: the `Diagram` view, an editor made of a canvas and hooks, and drawing on a server. Install it to show Mermaid text or a Drawsmith document in a React app, to let people edit one, or to draw one in a Server Component.

This is a beta before version 1, so the APIs may still change.

```sh
npm install @drawsmith/react @drawsmith/core react react-dom
```

```tsx
import { Diagram } from '@drawsmith/react';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';

const text = `flowchart LR
  order[Order placed] --> pay{Paid?}
  pay -->|yes| ship[Ship it]
  pay -->|no| remind[Send a reminder]`;

export function Example() {
  return <Diagram source={text} title='Order flow' />;
}
```

- `source` is Mermaid text, bare or inside a chat reply, or a document written as JSON text. `doc` is a Drawsmith document, or any JSON, repaired by `coerceDoc`.
- Without a height from the page, the diagram takes its own height at the width it has. Give it a height (`className` or `style`) and it fills that box and fits the drawing inside.
- `colors` is `light`, `dark`, `system` (the reader's system setting) or `page`, the default, where the page's `theme.css` variables apply.
- `onNodeClick` and `onEdgeClick` get the id and the element. A `ref` gives `fit`, `zoomIn`, `zoomOut`, `zoomTo`, `reset`, `getViewport`, `focusNode` and `relayout`.
- `renderLoading`, `renderUnsupported`, `renderEmpty` and `renderError` replace the quiet default states. Bad input never throws.

## Entries

| Entry | What it holds |
| --- | --- |
| `@drawsmith/react` | `Diagram`, `useDiagramScene` for a component of your own, `SceneSvg` and `SceneItems` to draw a scene, `drawDiagram` (the same steps with no React) and `createMarks` |
| `@drawsmith/react/edit` | `EditorRoot`, `Canvas` and the editing hooks, such as `useCommand`, `useSelection`, `useStyle`, `useElementList`, `useExport` and `useShortcuts` |
| `@drawsmith/react/server` | `ServerDiagram`, a Server Component, `StaticDiagram`, markup with no script, and `prepareDiagram` |

A page that imports only `@drawsmith/react` ships none of the editing code.

## Vite

Layout runs in a Web Worker. In Vite's dev server, leave `@drawsmith/core` out of dependency pre-bundling, or layout runs on the page's own thread and the console says which two lines to add:

```ts
// vite.config.ts
export default {
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
};
```

A production build with Vite, webpack or Turbopack needs nothing.

## Editing

<!-- check: declare function save(doc: import('@drawsmith/core').DiagramDoc): void; -->
```tsx
import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot, useCommand } from '@drawsmith/react/edit';

function Duplicate() {
  const duplicate = useCommand('duplicate');
  return (
    <button type='button' disabled={!duplicate.enabled} onClick={() => duplicate.run()}>
      {duplicate.label}
    </button>
  );
}

export function Editor({ doc }: { doc: DiagramDoc }) {
  return (
    <EditorRoot
      defaultDoc={doc}
      onChange={(next, { source }) => {
        if (source !== 'layout') save(next);
      }}
    >
      <Duplicate />
      <Canvas style={{ height: 480 }} />
    </EditorRoot>
  );
}
```

`EditorRoot` holds the document's store and gives it to the hooks inside it. `Canvas` is the editing surface. Where a document leaves nodes without a place, the canvas lays them out and writes their places with the source `layout`, so opening a document saves nothing and the next change carries the places.

The ready-made editor, with a document bar, a tool rail, an inspector, an element list, a history list, a context menu, a minimap, a command palette, a shortcuts panel and import and export dialogs, is built only from these hooks. It is Lineweight's, kept as a shadcn registry that you copy into your project and own from then on.

### What a person may do

`EditorRoot` and `Canvas` take `abilities`, six switches each on unless `false` (`move`, `resize`, `rotate`, `connect`, `editText` and `delete`), and `readOnly`, which turns every one off. With a switch off its gesture does not start and the commands it governs give no ops, so every control built on them turns off by itself. `canConnect` is asked about each line a person would draw:

<!-- check: import type { DiagramDoc } from '@drawsmith/core'; declare const doc: DiagramDoc; -->
```tsx
import type { CanConnect } from '@drawsmith/core/edit';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';

const canConnect: CanConnect = ({ to }) =>
  to.id === 'start' ? { allowed: false, reason: 'The start takes no input' } : true;

export function Editor() {
  return (
    <EditorRoot defaultDoc={doc} abilities={{ delete: false }} canConnect={canConnect}>
      <Canvas style={{ height: 480 }} />
    </EditorRoot>
  );
}
```

A refused place is drawn refused with the reason under it, and the canvas says the reason to a screen reader.

### One undo step for a drag

A control that changes the document many times in a row, such as a slider, should be undone at once. `useUndoStep()` runs each change at once, so the picture follows, and joins every change after the first to one step:

```tsx
import { useRef } from 'react';
import { useStyle, useUndoStep } from '@drawsmith/react/edit';

export function WidthSlider() {
  const { setStyle } = useStyle();
  const step = useUndoStep();
  const going = useRef(false);
  const stop = () => {
    going.current = false;
  };
  return (
    <input
      type='range'
      min={1}
      max={10}
      onPointerDown={stop}
      onBlur={stop}
      onChange={e => {
        const width = e.target.valueAsNumber;
        step(going.current, options => setStyle({ strokeWidth: width }, options));
        going.current = true;
      }}
    />
  );
}
```

### The overlay

Everything the canvas draws over the diagram (the selection, the handles, the connection points, the guides) is a component inside `<Canvas>`, such as `Canvas.Selection`, `Canvas.ResizeHandles` and `Canvas.ConnectPoints`. Give one `show={false}` to remove it, a `className` to style it, or a function as its child to draw each item yourself while the canvas still places it and takes its press.

### Behaviours by choice

A behaviour some apps will not want is off until you give it in `extensions`. `connectedCopy` makes a click on a node's connection point add a connected copy of the node there:

<!-- check: import type { DiagramDoc } from '@drawsmith/core'; declare const doc: DiagramDoc; -->
```tsx
import { Canvas, connectedCopy, EditorRoot, type EditorExtension } from '@drawsmith/react/edit';

const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

export function Editor() {
  return (
    <EditorRoot defaultDoc={doc} extensions={EXTENSIONS}>
      <Canvas style={{ height: 480 }} />
    </EditorRoot>
  );
}
```

Keep the list a module constant, since a new list reaches a running editor in place. An extension of your own listens with `onPortClick`, `onContextMenu`, `onDoubleClick` and `onNewNodeRequest`. The clipboard is an extension that is on unless `clipboard={false}`.

## Your own shapes and layouts

Shapes and layouts of your own are plain lists, given under the same names to everything that draws: `Diagram`, the server entry, `Canvas`, `EditorRoot` and `renderDiagram` alike.

<!-- check: declare const doc: import('@drawsmith/core').DiagramDoc; declare const columnLayout: import('@drawsmith/core').LayoutEngine['run']; -->
```tsx
import type { LayoutEngine, ShapeDefinition } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';

const shapes: ShapeDefinition[] = [
  {
    name: 'custom:hex',
    size: { w: 140, h: 60 },
    outline: (w, h) => `M${h / 2},0 H${w - h / 2} L${w},${h / 2} L${w - h / 2},${h} H${h / 2} L0,${h / 2} Z`,
  },
];
const layouts: LayoutEngine[] = [{ name: 'custom:column', run: columnLayout }];

export function Example() {
  return <Diagram doc={doc} shapes={shapes} layouts={layouts} />;
}
```

Names are `custom:<name>`, and the built-in shapes are always there. Keep each array the same between renders: it is checked once, and a new one draws again. A list that cannot be used does not draw, and the message names each problem. Nothing is registered anywhere, so two diagrams on a page never share what they were given. `renderNode` and `renderEdgeLabel` put your own React components inside nodes and on line labels.

## Live state: marks

Marks are your own words on drawn elements, such as a step that is running. Each reaches the page as `data-drawsmith-mark` on the element's drawn groups, and the theme says how each word looks:

<!-- check: import type { DiagramDoc } from '@drawsmith/core'; declare const doc: DiagramDoc; -->
```tsx
import { createTheme } from '@drawsmith/core/theme';
import { createMarks, Diagram } from '@drawsmith/react';

const theme = createTheme({
  marks: {
    running: { color: 'indigo', strokeWidth: 2.5 },
    failed: { color: 'rose', strokeWidth: 2, dash: true },
  },
});
const marks = createMarks();

export function Run() {
  return <Diagram doc={doc} theme={theme} marks={marks} />;
}

// Later, as the run goes on. Only the elements whose mark changed draw again.
marks.update({ 'step-3': 'running' });
```

In an editor, `useMarks()` gives the root's store and `useMark(id)` one element's mark. Every picture made from a diagram, `renderDiagram`, PNG and PDF included, draws the marks it is given. Marks are never part of the document.

## On a server

`@drawsmith/react/server` has `ServerDiagram`, a Server Component, `prepareDiagram`, a drawing to pass to `Diagram` as `prepared` so the browser draws nothing again when the page comes alive, and `StaticDiagram`, markup with no script. Both components finish within the task they start in, so a Next.js app with `cacheComponents` on prerenders a page that holds them. For the diagram as an SVG string, use `renderDiagram` from `@drawsmith/core/render`.

## Docs

The Drawsmith docs have a guide for each part of this, such as "Show a diagram in React", "Build your own editor", "Limit what people can change", "Put your own React content in nodes", "Show live status on a diagram" and "Draw on the server", and a reference page for each entry.

## Licence

MIT
