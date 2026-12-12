# Drawsmith

Diagrams that a model can write and people can edit, in React or with no framework. Drawsmith reads Mermaid text or its own JSON document, lays the diagram out, draws it as plain SVG, and lets people change it in an editor you can take apart. The engine has no React and no DOM, so the same diagram is drawn on a server, in a worker, in a build step and on the command line.

**Beta.** Version 1 is not out yet. The document format and the APIs may still change between releases. What a program can rely on from 1.0, and what it cannot, is in [COMPATIBILITY.md](COMPATIBILITY.md).

## Show a diagram

```sh
npm install @drawsmith/react @drawsmith/core react react-dom
```

```tsx
import { Diagram } from '@drawsmith/react';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';

const text = `flowchart LR
  A[Paste Mermaid] --> B{Looks right?}
  B -->|yes| C[Ship it]
  B -->|no| A`;

export function Example() {
  return <Diagram source={text} />;
}
```

- Mermaid flowcharts, sequence, class, ER, state, requirement and C4 diagrams, user journeys, mind maps, timelines, kanban boards and `architecture-beta` diagrams are read, and so is Drawsmith's own JSON document. PlantUML text and draw.io files are read into a document too, and a document is written back as Mermaid or as a draw.io file.
- Layout runs in a Web Worker, and the drawing is plain SVG in light and dark themes through CSS variables.
- Text that arrives a little at a time, as a model's reply does, grows on screen without jumping and settles into its best layout once it is complete.
- Pan and zoom leave the page's own scrolling alone and stay smooth on diagrams of thousands of nodes.
- A diagram is drawn on a server too: as a Server Component, as markup with no script, or as an SVG string.
- A screen reader hears the diagram described in words, and the keyboard reaches every node.
- Icons come from the built-in set, your own SVG files, an Iconify set or the cloud providers' own files.
- Bad input never throws. A Mermaid type that is not drawn yet is reported as such, with the cleaned source handed back to you.

## Edit a diagram

`EditorRoot` and `Canvas` from `@drawsmith/react/edit` are the editor. Every control around them is a hook: a toolbar button is `useCommand('duplicate')`, a colour picker is `useStyle()`.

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

export function Example({ doc }: { doc: DiagramDoc }) {
  return (
    <EditorRoot defaultDoc={doc}>
      <Duplicate />
      <Canvas style={{ height: 480 }} />
    </EditorRoot>
  );
}
```

- Select, move with snapping and guides, resize, turn, connect and reconnect, bend a line by hand, edit text where it is drawn, drag things into and out of frames, tidy up, lay out again, copy, cut and paste (Mermaid, PlantUML and draw.io text too), and undo all of it.
- Everything is reached from the keyboard, the keys are data you can rebind, and every word the editor says can be translated. Right to left languages are mirrored.
- What a person may do (move, resize, connect, delete, or nothing at all) and which lines may join which nodes are yours to decide.
- Your own React components inside nodes and on line labels, your own shapes and layouts, and diagram kinds of your own with their own moves, keys and menus.
- A page that only shows diagrams ships none of the editing code.

The ready-made editor, with a document bar, a tool rail, an inspector, an element list, a history list, a context menu, a minimap, a command palette, a shortcuts panel, pages, and import and export dialogs, is Lineweight, kept as a shadcn registry. You copy it into your project with the shadcn command line and own the code from then on. [registry/README.md](registry/README.md) says how.

Editing is tested in Chrome and in Playwright's WebKit build. Safari itself and real touch screens have not been tried yet.

## Outside the browser

```sh
npm install --save-dev @drawsmith/cli
npx drawsmith render 'docs/**/*.mmd' --out docs/img --colors light,dark
npx drawsmith check 'docs/**/*.drawsmith.json'
```

- `@drawsmith/cli` draws files as SVG, PNG or PDF, converts between Mermaid, PlantUML, draw.io and documents, checks them, and writes laid out positions. The same input gives the same bytes, and a problem is printed with its file, line and column.
- `@drawsmith/markdown` draws `mermaid` and `drawsmith` code blocks as inline SVG when a site is built, with no script.
- `@drawsmith/export` makes PNG on a server, in a worker and in a page, and PDF with real text everywhere.
- `renderDiagram` from `@drawsmith/core/render` turns Mermaid text or a document into an SVG string in one call.

## Packages

| Package | What it is for |
| --- | --- |
| [`@drawsmith/core`](packages/core/README.md) | The engine, with no React and no DOM: the document, layout, routing, the SVG drawing, and reading and writing Mermaid, PlantUML and draw.io |
| [`@drawsmith/react`](packages/react/README.md) | The `Diagram` view, the editor's canvas and hooks, and drawing on a server |
| [`@drawsmith/dom`](packages/dom/README.md) | The viewer's viewport and the editing session for a page with no framework |
| [`@drawsmith/export`](packages/export/README.md) | PNG and PDF of a diagram, on a server, at the edge and in a page |
| [`@drawsmith/markdown`](packages/markdown/README.md) | A remark and a rehype plugin that draw diagram code blocks when a site is built |
| [`@drawsmith/cli`](packages/cli/README.md) | The `drawsmith` command: render, convert, check and lay out files |
| [`@drawsmith/icons`](packages/icons/README.md) | Built-in icons, and icon sets from your own SVG files, Iconify and the cloud providers |
| [`@drawsmith/workflow`](packages/workflow/README.md) | Step types for a workflow people draw, the rules it must meet, and a small runner |

## Examples

Runnable example apps, each with a README, show the packages at work: [a starter page in Vite and React](examples/react-vite/README.md) to begin from, [a workflow builder](examples/workflow/README.md), [an approval flow](examples/approvals/README.md) and [a wall of diagrams in four looks](examples/wall/README.md), with more in [examples](examples).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) says how to build, check and send a change of your own.

## Licence

MIT. The bundled fonts are under the SIL Open Font License 1.1: Fustat 1.010 and, for the Greek, Cyrillic and symbols Fustat lacks, Inter Arabic (Inter 4.1 merged with Noto Sans Arabic 2.013). The optional monospace set, `@drawsmith/core/font-set/mono`, ships Cascadia Mono 2407.024, also under the SIL Open Font License 1.1. The licence texts ship with `@drawsmith/core` in its `dist/fonts`.
