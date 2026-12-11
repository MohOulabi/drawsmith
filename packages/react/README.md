# @drawsmith/react

React bindings for Drawsmith: the `Diagram` view, the `useDiagramScene` hook it is built on and a scene renderer; editing in `@drawsmith/react/edit`; and drawing on a server in `@drawsmith/react/server`.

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

Shapes and layouts of your own are plain lists, given under the same names to everything that draws: `Diagram`, `useDiagramScene`, `drawDiagram`, the server entry, `Canvas`, `EditorRoot` and `renderDiagram` alike. Every option that draws (`theme`, `fontSet`, `icons`, `shapes`, `layouts`, `defaultLayout`, `transformScene`, `nodeSize`, `stackLeaves`) has one type, `DrawingOptions` in `@drawsmith/core/svg`, and the editors add `rules` and `commands` (`EditingOptions` in `@drawsmith/core/edit`).

```tsx
const shapes = [{ name: 'custom:hex', size: { w: 120, h: 60 }, outline: hexPath }];
const layouts = [{ name: 'custom:column', run: columnLayout }];

<Diagram doc={doc} shapes={shapes} layouts={layouts} />;
```

A layout is given the sizes of everything and the drawing before, and returns a place for every node. It may also return routes for the lines it draws itself, and say in `editing` what an editor may offer. `defaultLayout='custom:column'` gives it to every document that names no layout, with the document left as it is.

Names are `custom:<name>`; the built-in shapes and commands are always there. Keep each array the same between renders: it is checked and made ready once, and a new one draws again. A list that cannot be used (a definition that is not valid, a built-in name, a name twice) does not draw, and the message names each problem. Nothing is registered anywhere, so two diagrams or editors on a page never share what they were given.

A node with `backdrop: true` is drawn beneath the lines, with the frames, so lines pass over it; layout leaves it where it is. Your own content (`renderNode`) is HTML above the whole drawing and could only hide those lines, so it is never asked for a backdrop: a backdrop is always drawn as its shape and label. Which nodes are backdrops is `backdropIds(doc)` from `@drawsmith/core/svg` (none in a sequence diagram). In the editor, the `setBackdrop` command sends nodes behind the lines and brings them back, and `useElementList` lists backdrops first, as they are painted.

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

<EditorRoot
  defaultDoc={doc}
  onChange={(doc, { source }) => {
    if (source !== 'layout') save(doc);
  }}
>
  <Duplicate />
  <Canvas style={{ height: 480 }} />
</EditorRoot>;
```

Where a document leaves nodes without a place, the canvas lays them out and writes their places, and `onChange` and `onOps` say so with the source `layout`. The document means the same, so a save skips it: opening a document then writes nothing, and the next change carries the places.

`EditorRoot` holds the document's store and gives it to the hooks inside it (`useCommand`, `useSelection`, `useStyle`, `useElementList`, `useViewport`, `useEditorSession` and the rest); `Canvas` is the editing surface. `bindings` on `EditorRoot` replaces or changes the default keys. `createEditor` is the same session with no React. A page that imports only `@drawsmith/react` ships none of this.

The complete editor (a document bar, a tool rail with the shape palette, an inspector, an element list, a history list, a context menu, a minimap, a zoom control, a command palette, and import and export dialogs) is built only from those hooks, in Lineweight, the design system, which is served beside the docs as a shadcn registry. A host copies it with the shadcn command line and owns it from then on.

### One undo step for a drag

A control that changes the document many times in a row, a slider dragged or a number stepped by its arrow keys, should be undone at once. `useUndoStep()` gives the control a function that runs each change at once, so the picture follows, and joins every change after the first to the step the first made:

```tsx
import { useStyle, useUndoStep } from '@drawsmith/react/edit';

function WidthSlider() {
  const { setStyle } = useStyle();
  const step = useUndoStep();
  // A press or leaving the slider starts a new step.
  const going = useRef(false);
  const stop = () => {
    going.current = false;
  };
  return (
    <input
      type='range' min={1} max={10}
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

Pass `continued` false for the first change of a drag or a run of keys and true for the rest, and hand the options on to `setStyle`, to `useRunCommand().run` or to `store.run`. A change made while something else has changed the document since (an undo, another control) starts a step of its own, and each control keeps its own run.

### The pointer with the keys held

What a modifier does while a pointer drags, as people know it from Figma, draw.io and tldraw. Cmd is Control off Apple platforms; a finger has none of them.

| Held | On a move | On a resize | On a bend, an end or a node being placed | On a click | On the selection rectangle |
| --- | --- | --- | --- | --- | --- |
| Nothing | Snaps into line and into even spacing, and joins the frame it is dropped in | Snaps the moving edges, and takes the width or height of a box in its row or column | Snaps | Selects | Takes the nodes it touches and the lines and frames wholly inside it (`feel.marquee.rule` chooses another rule) |
| Shift | Keeps to one axis, the one the pointer went further along | Keeps the proportions | | Adds to the selection or takes out | Adds to the selection |
| Cmd | Exactly where it is put: no snapping, no grid, no change of frame | No snapping, no grid | No snapping, no grid, no frame joined | | |
| Alt | Drags copies and leaves the originals, as one undo step | Sizes from the centre | | On a selected element, selects the one beneath it | Takes everything it touches, or under the rule `touch` what lies wholly inside |

A press on a line only selects it. A click on a frame's body, where no member is, selects the frame. A drag there draws the selection rectangle while the frame is not selected, so what it holds can be boxed, and moves the frame with everything in it once it is selected, as a drag from its border or its title always does. A drag from a node's connection point draws a line; a click on one does nothing unless an extension answers it (see Behaviours by choice). Shift+Mod+V pastes at the copied elements' own places, and Ctrl with an arrow (Alt+Shift with one on a Mac, where Cmd with an arrow never reaches the page) makes the selected nodes wider, narrower, taller or shorter by a unit, or a grid cell with the grid on.

`snapping` on `EditorRoot` or `Canvas` chooses what the first row does: `{ distance, align, spacing, sameSize }`, with `distance` in screen pixels (6 when absent) and each switch on unless false, or `false` for what the Cmd row does on every drag, the grid included. It is compared by what it says and reaches a running editor in place. Every guide that holds is drawn, all of one kind as one path that carries `data-drawsmith-guide` (`align`, `gap` or `size`).

### Behaviours by choice

What a document can say is never optional: the format, the drawing and the commands that change it are there for every editor. How a person's hands change it can be: a behaviour some applications will not want is off until the host asks for it, in `extensions`. A changed list reaches a running editor in place, by identity, so keep it a module constant.

`connectedCopy` makes a click (or tap) on a node's connection point add a copy of the node beyond that side, connected to it, with a faint ghost of where it goes while the pointer is on the point:

```tsx
import { Canvas, connectedCopy, type EditorExtension } from '@drawsmith/react/edit';

const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

<Canvas store={store} extensions={EXTENSIONS} />
```

It is an ordinary extension: it listens with `onPortClick(listener, { ghost: true })` and answers each `PortClickRequest` by performing `addConnectedNode`. A host answers a click its own way (a picker, say) with the same `onPortClick`. The context menu (`onContextMenu`), a double click on empty canvas (`onDoubleClick`) and a line dropped on empty canvas (`onNewNodeRequest`) are raised the same way, only while someone listens.

An extension is given the element, the store and a small context: `toCanvas`, `visibleRect`, `perform`, `geometry`, `layoutContext` (what the session measures and lays out with now, which is what `addBeside` and `attachClipboard` take) and `onPortClick`. The clipboard is an extension built on that context too. It is the one that is on without being asked for, attached by the session after the host's own, and `clipboard: false` on `EditorRoot`, `Canvas` or `createEditor` is the one way to turn it off, for a host that passes a clipboard of its own in `extensions`. It is read when the editor starts.

### What a person may do

`EditorRoot` and `Canvas` (and `createEditor` in `@drawsmith/dom/edit`, the session with no framework) take what a person may do, under the names `createDiagramStore` takes it, and write it into the store, which holds it for every key, pointer, hook and control:

```tsx
<EditorRoot defaultDoc={doc} abilities={{ move: false, delete: false }}>
  <Canvas style={{ height: 480 }} />
</EditorRoot>
```

- `abilities`: six switches, each on unless given as `false`. `move` (dragging, the arrow keys, bends, align and distribute, Tidy up and Auto layout), `resize` (the handles), `rotate` (the rotate handle and the `rotate` command), `connect` (connection points, moving an edge's ends, Alt+C), `editText` (the text field, by double click, Enter, F2 or typing) and `delete` (Delete, Backspace and cut). With a switch off its gesture does not start and the commands it governs (`ABILITY_COMMANDS` in `@drawsmith/core/edit`) give no ops, so `useCommand`, `useCommands` and every control built on them turn off by themselves. A press with `move` off still selects. A command of the host's own names the switches it needs in its entry's `needs` (`{ name: 'custom:acme/stack', run, needs: ['move'] }`) and is then refused the same way with the same reason. One that names none runs under every switch and is kept only by `readOnly`.
- `readOnly`: every ability off, and nothing a person does changes the document: no command gives ops (a host's included), undo and redo do nothing, and paste, cut, import and drop change nothing. Selecting, panning, zooming, the selection rectangle, copying and the context menu still work.

`useAbilities()` says what is allowed now, for a control that is not a command (a text field in a panel, say). A changed prop reaches a running editor in place. Inside an `EditorRoot`, give them to the root: it holds the store every canvas inside shares. A locked element is one no ability applies to. A program's own edits go round all of it: `applyOps`, `store.apply`, or `store.run` with `ignorePolicy`.

### Which connections are allowed

`canConnect` on `EditorRoot` (or `Canvas`, or the store) is asked about each connection a person would make: while an edge is dragged, for the node under the pointer and every point the end may snap to, at most once each a frame; on the drop; when an end of an edge is moved; and by `connect`, `reconnect` and `connectSelected` (Alt+C) run as commands, so `useCommand('connectSelected').enabled` tells the truth. It gets both ends (a node and the side or port offered, none for the body), which end is being dragged, the edge when an end is moved, and the document, and answers `true`, `false`, or `{ allowed: false, reason }`.

```tsx
const canConnect: CanConnect = ({ from, to, doc }) =>
  to.id === 'start'
    ? { allowed: false, reason: 'The start takes no input' }
    : true;

<EditorRoot defaultDoc={doc} canConnect={canConnect}>
  <Canvas style={{ height: 480 }} />
</EditorRoot>;
```

Only the points it allows are offered; a node whose body it refuses takes the nearest point on it that it allows, or else is drawn refused (a dashed outline and the reason under it) and a drop there changes nothing. The canvas says the reason in its status region (`labels.connectionRefused`), and `useConnectionRefusal()` (the session's `getConnectionRefusal()`) gives it to a host until the next press. A function that throws counts as yes, with one warning. `CanConnect` and its question come from `@drawsmith/core/edit`. Ops a program applies itself are never asked about.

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

How a mark looks is part of the theme, said with the document's own style words: `theme.marks` gives each word a style (`color`, `fill`, `textColor`, `strokeWidth` and `dash`, as a node's or an edge's `style` reads them, with colours as palette keys or hex). One map feeds both the live view and every picture:

```ts
const theme = createTheme({
  marks: {
    running: { color: 'indigo', strokeWidth: 2.5 },
    failed: { color: 'indigo', strokeWidth: 2, dash: true },
    flowing: { color: 'indigo', strokeWidth: 2, dash: true },
  },
});
<Diagram doc={doc} theme={theme} marks={marks} />;
```

Live, the theme's stylesheet carries a rule per word, keyed on `data-drawsmith-mark~="word"` and on `data-drawsmith-piece`, which names the pieces a style reaches: `outline` (a node's outline: colour, fill, weight and dash), `line` (an edge's line or a line of a node's shape: colour, weight and dash), `solid` (filled in the line's colour: a filled arrowhead, a solid part of a shape), `stroke` (outlined in the line's colour at its own weight: an open or hollow arrowhead) `label` (a line of a node's label on its fill: `textColor`, or else the ink that reads on the mark's `fill`, as on a fill the document gives) and `caption` (a line of text on the canvas or a backing, such as an edge's label: `textColor`). These attributes are stable; style pieces by them, never by their order in an item. Every attribute, class and variable the engine writes into a page, and which of their values may grow, is listed in [COMPATIBILITY.md](https://github.com/MohOulabi/drawsmith/blob/main/COMPATIBILITY.md). Changing marks builds no new scene and lays nothing out: each drawn element listens for its own id. They survive scenes drawn again, culling and moves, and the server's markup carries them, so hydration finds what it drew.

Everything that makes a picture draws the marks it is given into the scene as plain values: `renderDiagram` (and `prepareRender`, `writePrepared`), `renderDiagramPng`, `StaticDiagram`, `drawsmith render --marks <file>`, and the editors' exports, which take the session's marks (`session.getMarkedScene()`). A word the theme gives no style is never in a picture, and a picture made without marks shows no state. Marks are never part of the document.

From far enough away that the diagram is merged into a few paths, marked elements that were drawn are kept as elements of their own over the merged drawing, so their outline and line keep the mark's colour, weight and dash; their text is hidden there, as everyone's is.

Motion is not a style: animate a mark with CSS of your own, on the stable piece, and give it a still form under reduced motion that is the theme's own:

```css
/* Data moving along a line: slow and linear. With the theme's
   `dash: true` on `flowing`, the still form is the dashed line itself. */
[data-drawsmith-mark~='flowing'] [data-drawsmith-piece~='line'] {
  animation: flowing 1.6s linear infinite;
}
@keyframes flowing {
  to { stroke-dashoffset: -16; }
}
@media (prefers-reduced-motion: reduce) {
  [data-drawsmith-mark~='flowing'] [data-drawsmith-piece~='line'] {
    animation: none;
  }
}
```

## On a server

`@drawsmith/react/server` has `ServerDiagram` (a Server Component), `prepareDiagram` (a drawing to pass to `Diagram` as `prepared`, so hydrating draws nothing again) and `StaticDiagram` (markup with no script). For the diagram as an SVG string, use `renderDiagram` from `@drawsmith/core/render`.

Both components finish drawing within the task they start in and read nothing random, so a Next app with `cacheComponents` on prerenders a page that holds them with no `Suspense` or cached component round them; [the Next.js example](https://github.com/MohOulabi/drawsmith/tree/main/examples/next-app) is built that way.

Functions cannot travel from a server to the page, so your own `shapes`, `layouts`, `icons`, `nodeSize` and `transformScene` are drawn with on the server and never sent, and the fingerprint that matches a prepared drawing to its input leaves them out. A page that prepares on a server and draws in the browser gives both the same ones: the browser shows the drawing as the server made it, and draws later inputs with what `Diagram` was given.
