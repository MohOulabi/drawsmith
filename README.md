# Drawsmith

A headless diagram engine for React that AI can write and people can edit.

**Pre-release.** Nothing is published to npm yet, and the document format and APIs may still change. What a program can rely on from 1.0, and what it cannot, is in [COMPATIBILITY.md](COMPATIBILITY.md).

## What works today

Paste a Mermaid flowchart, get a diagram in a React component:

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

- Mermaid flowcharts, sequence, class, ER, state, requirement and C4 diagrams, user journeys, mind maps, timelines, kanban boards and `architecture-beta` diagrams, or Drawsmith's own JSON document, as input. PlantUML text and draw.io files are read into a document too, and a document can be written back as Mermaid or as a draw.io file.
- Layout by ELK in a Web Worker, drawn as plain SVG, with light and dark themes through CSS variables.
- A diagram that arrives a little at a time, as a model's reply does, grows on screen without jumping, and settles into its best layout once when the text is complete.
- Pan and zoom that leave the page's own scrolling alone, and stay smooth on diagrams of thousands of nodes.
- Drawn on a server too: as a Server Component, as markup with no script, or as an SVG string.
- Described in words for screen readers, with the nodes reachable from the keyboard.
- Icons from the built-in set, your own SVG files, an Iconify set or the cloud vendors' own files.
- Bad input never throws. Other Mermaid diagram types are recognised and reported as not supported yet, with the cleaned source handed back to you.
- The engine has no React and no DOM, so the same steps run in Node, Bun and workers and give the same SVG bytes.

And an editor, in one element or built from your own controls. The complete editor is Lineweight's, the design system kept in `registry/` as a shadcn registry: you copy it into your project with the shadcn command line (`npx shadcn@latest add <where it is served>/r/whole-editor.json`; see `registry/README.md`) and own it from then on.

```tsx
import { Editor } from '@/components/editor/editor';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';

export function Example({ doc, save }) {
  return (
    <div style={{ height: 600 }}>
      <Editor defaultDoc={doc} onChange={save} />
    </div>
  );
}
```

- Select, move with snapping and guides, resize, connect and reconnect, bend an edge by hand, edit text where it is drawn, frames you drag things into and out of, new shapes by click or by dragging in, tidy up that straightens what you arranged without reordering it, auto layout that starts again, a grid, copy, cut and paste (Mermaid and PlantUML text and draw.io diagrams too), import and export of Mermaid and draw.io files, and undo for all of it.
- Everything can be reached from the keyboard: Alt+. and Alt+, step through the elements, Alt with an arrow goes to the nearest one that way, Alt+Enter goes into a group and Alt+Shift+Enter out of it, Alt+E follows a line, and Tab leaves the canvas. The keys are a default you can rebind.
- An edit changes only the lines it has to: every other edge keeps the route it had, and undo gives back the picture you had.
- Everything the editor can do is a command or a hook. `EditorRoot` and `Canvas` from `@drawsmith/react/edit` are the only components you need; a toolbar button is `useCommand('duplicate')`, a colour picker is `useStyle()`.
- Lineweight's editor is built only from those hooks: `Editor`, or its document bar, tool rail with the shape palette, inspector, element list, history list, context menu, minimap, zoom control, command palette, and import and export, each usable alone, restyled through its `data-slot` and `data-*` attributes, or replaced.
- Your own React components inside nodes and on edge labels, with `renderNode` and `renderEdgeLabel`.
- Keys you can remap, every word translatable (the example runs in English and Arabic, mirrored), and editing by touch.
- A page that only shows diagrams ships none of the editing code.

Editing has been run in Chrome only, and touch only with emulated touch.

To try it:

```sh
bun install
bun run build
bun run --cwd examples/react-vite dev   # http://localhost:3142
bun run --cwd examples/next-app dev     # http://localhost:3143, drawn on the server
bun run --cwd examples/workflow dev     # http://localhost:3145, a small workflow builder
```

The Vite example has four pages: the viewer (`/`), an editor whose controls are built from the hooks (`/edit.html`), nodes drawn with the page's own components (`/custom.html`), and the looks of the drawing side by side (`/looks.html`). Lineweight's complete editor is on the gallery's editor page (`bun run --cwd examples/lineweight dev`, then `/editor.html`). The workflow example builds a small workflow tool on the Lineweight editor: steps as the host's own shapes and cards, which connections are allowed, and a run by a small runner with a handler per step type, shown live with marks; [Run what you drew](examples/workflow/README.md) says how a drawn workflow is run for real, and `bun run --cwd examples/workflow check` drives it in headless Chrome.

## Outside the browser

```sh
drawsmith render "docs/**/*.mmd" --out docs/img --colors light,dark
drawsmith check "docs/**/*.drawsmith.json"
```

- `@drawsmith/cli`: `render`, `convert`, `check` and `layout` over files and globs. The same input gives the same bytes; an invalid input gives a non-zero exit and a `file:line:column` message, with annotations on GitHub.
- `@drawsmith/markdown`: remark and rehype plugins that draw `mermaid` and `drawsmith` code blocks when a site is built, as one inline SVG that follows the site's light and dark theme, with no script.
- `@drawsmith/export`: PNG without a browser on a server (through resvg), in a worker (its wasm build) and in a page (the canvas), at any scale, light or dark, with a transparent background if asked, for the whole diagram or the selection.
- `renderDiagram` in `@drawsmith/core/render`: Mermaid text or a document to an SVG string in one call.

Colour emoji come out as outlines in PNG, and Chinese, Japanese and Korean text needs a font you supply: `drawsmith render flow.mmd --to png --fallback-font NotoSansCJK.ttc` (`--fallback-font` is for PNG only, takes TrueType, OpenType or WOFF files, and can be given more than once). The command line's GitHub Actions workflow has not been run on GitHub yet.

## Where it is going

PDF export is next. It is not built yet.

## Packages

| Package | What it holds |
| --- | --- |
| `@drawsmith/core` | The engine, with no React and no DOM: the document and everything that lays it out, routes it, renders it to an SVG string, reads and writes Mermaid and draw.io files, and reads PlantUML |
| `@drawsmith/dom` | What knows the DOM and no framework: the viewport and the mark store, and in `@drawsmith/dom/edit` the editing session a page with no framework starts and a binding for another framework is built on |
| `@drawsmith/react` | The `Diagram` view, and editing in `@drawsmith/react/edit` (the canvas and the hooks), on `@drawsmith/dom` |
| `@drawsmith/export` | PNG from SVG, through resvg on servers and in workers and the canvas in browsers, and the flattener that makes an SVG any strict renderer can draw |
| `@drawsmith/markdown` | A remark and rehype plugin that renders `mermaid` and `drawsmith` code blocks at build time |
| `@drawsmith/cli` | `render`, `convert`, `check` and `layout` for files and globs |
| `@drawsmith/icons` | Lucide and Phosphor icons, sets from your own SVG files and from Iconify, and a loader for cloud icon sets |

## Working on it

Needs [Bun](https://bun.sh) 1.4 and Node 22.

```sh
bun install
bun run build        # every package, into dist/
bun run test         # vitest in every package
bun run type-check
bun run lint         # Biome; `bun run format` fixes what it can
```

The checks CI runs after those, each a root script:

| Command | What it checks |
| --- | --- |
| `bun run check:packages` | Each package as npm would publish it (`publint`, `attw`) |
| `bun run check:size` | Gzipped size of every entry point and self-contained module against its budget (build first) |
| `bun run check:licences` | Every installed dependency's licence against `scripts/licence-policy.json` |
| `bun run check:graph` | Declared dependencies between packages, and the boundaries of the modules inside them |
| `bun run check:build` | That building over an old `dist` gives the same files and bytes as a clean build |

The examples have browser checks of their own, run by hand: `bun run --cwd examples/react-vite check` drives the example pages in headless Chrome, and `bun run --cwd examples/react-vite check:webkit` runs the same checks, the editor's included, in Playwright's WebKit build; `examples/lineweight` and `examples/workflow` have the same two commands for Lineweight's editor. That is Safari's engine in a test build, not Safari itself, which is still to be tried by hand.

## Licence

MIT. The bundled fonts, Fustat 1.010 and, for the Greek, Cyrillic and symbols Fustat lacks, Inter Arabic (Inter 4.1 merged with Noto Sans Arabic 2.013), are under the SIL Open Font License 1.1; their licence texts are in `packages/core/fonts/`. The optional monospace set, `@drawsmith/core/font-set/mono`, ships Cascadia Mono 2407.024 (Microsoft), also under the SIL Open Font License 1.1, with its text in the same folder.
