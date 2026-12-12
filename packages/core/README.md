# @drawsmith/core

The Drawsmith engine, with no React and no DOM. It reads Mermaid, PlantUML, draw.io files and Drawsmith's own JSON document, lays the diagram out, routes its lines and writes it as an SVG string. It also holds the store and the commands every editor changes a document through. It runs in Node, Bun, workers and browsers, and the same input gives the same bytes in each.

Install it for a build step, a server or a script that draws diagrams, or beside `@drawsmith/react` for its stylesheets and its types. This is a beta before version 1, so the format and the APIs may still change.

```sh
npm install @drawsmith/core
```

```ts
import { renderDiagram } from '@drawsmith/core/render';

const result = await renderDiagram('flowchart LR\n  A --> B', { colors: 'light' });
if (result.status === 'ok') console.log(result.svg);
```

`renderDiagram` takes Mermaid text, a document, or a document written as JSON text, and never throws. Its result is `ok` with the SVG, its size, the document, a description in words and the warnings, or else `unsupported`, `empty` or `error`.

A page that shows diagrams needs the theme's colours and the bundled fonts:

```css
@import '@drawsmith/core/theme.css';
@import '@drawsmith/core/fonts.css';
```

## Entries

Each part is an entry of its own, so an app bundles only what it imports.

| Entry | What it holds |
| --- | --- |
| `@drawsmith/core` | The document types, `coerceDoc` (any JSON repaired into a valid document), `describeDoc`, `defineKind`, `runRules`, the shape registry and the types a host names when it calls the library, such as `DrawingOptions`, `Pack` and `IconSet` |
| `@drawsmith/core/render` | `renderDiagram`, and `prepareRender` with `writePrepared` to lay out once and write several colour modes |
| `@drawsmith/core/mermaid` | `fromMermaid`, every Mermaid type read at once. `@drawsmith/core/mermaid/load` gives the same as a promise and loads one reader per type. `@drawsmith/core/mermaid/write` has `toMermaid` |
| `@drawsmith/core/plantuml` | `fromPlantUML` for sequence, class, activity, state, component, deployment, use case and entity diagrams, mind maps and work breakdowns. `@drawsmith/core/plantuml/load` loads one reader per type |
| `@drawsmith/core/drawio` | `fromDrawio` reads one page of a draw.io file and `fromDrawioFile` reads every page. `@drawsmith/core/drawio/write` has `toDrawio` |
| `@drawsmith/core/json` | `fromJson`, a document written as JSON text, read whole or while it is still arriving |
| `@drawsmith/core/file` | A file of several pages, each a whole document: `coerceFile`, the page helpers such as `addPage` and `setPageDoc`, and links between pages |
| `@drawsmith/core/validate` | `validateDoc` and `validateFile`, strict checks against the schema. `@drawsmith/core/schema.json`, `file.schema.json` and `ops.schema.json` are the JSON Schemas |
| `@drawsmith/core/svg` | `measure`, `buildScene` and `renderSvg`: a document to sizes, to a scene of plain records, to an SVG string. Also `combinePacks`, `combineIcons` and a shape drawn alone (`shapeSvg`, `shapePreview`) |
| `@drawsmith/core/svg/selection` | `selectionScene`, the scene of part of a diagram |
| `@drawsmith/core/theme` | `createTheme`, `DEFAULT_THEME`, the theme's types, and the theme as CSS (`themeCss`, `scopedThemeCss`, `themeVariables`) or as data (`themeSwatches`) |
| `@drawsmith/core/layout` | `layoutDoc`, which loads ELK and runs it in the worker `@drawsmith/core/layout/elk-worker` only when a diagram needs it |
| `@drawsmith/core/routing` | `routeDoc`, the line router over boxes already placed. `@drawsmith/core/routing/edit` keeps one router for an editing session |
| `@drawsmith/core/edit` | Everything that changes a document: the ops, the commands, `createDiagramStore` with its history, and `EditingOptions`, the options every editor takes |
| `@drawsmith/core/document` | Questions about a document with nothing drawn, such as `readRows`, `stackOf`, `regionOf`, `backdropIds` and `lockedBy` |
| `@drawsmith/core/diagram-index` | `createDiagramIndex`: what is under a point, inside a rectangle or in view |
| `@drawsmith/core/graph` | `readGraph`: a document read as a graph, for a program that runs what is drawn |
| `@drawsmith/core/kinds` | `mindMap` and `sequence`, the library's own diagram kinds, to give an editor or to start a kind of your own from |
| `@drawsmith/core/kind-kit` | Helpers for writing a diagram kind, such as `between` and `slide` for its moves, and `describeKind` |
| `@drawsmith/core/kind-kit/test` | `testKind`: a kind asked what an editor asks it, with no browser and no test runner |
| `@drawsmith/core/text` | Text measurement over metric tables. Each bundled face is `@drawsmith/core/text/faces/*`, and `@drawsmith/core/text/build` builds a table from a font file |
| `@drawsmith/core/font-set` | `createFontSet`: your own fonts as one value that measuring, drawing and every export read |
| `@drawsmith/core/font-set/mono` | `MONO_FONT_SET`, an optional set of Cascadia Mono for the `mono` font key. Nothing loads it unless you import it |
| `@drawsmith/core/make-room` | `makeRoomPlan`: room made round a node, stack or region that grew |

Entries under `@drawsmith/core/internal/` are loaded by other entries and are not for you to import.

## What a person may do

The store holds the editor's policy, given to `createDiagramStore`, and to every editor in React, under three names:

- `abilities`, six switches, each on unless given as `false`: `move`, `resize`, `rotate`, `connect`, `editText` and `delete`. While a switch is off, the built-in commands `ABILITY_COMMANDS` lists under it give no ops, so every control built on them turns off by itself.
- `readOnly`: every ability off, and nothing a person does changes the document. No command run through `store.run` gives ops, and undo and redo do nothing.
- `canConnect`, asked about each connection a person would make, answering `true`, `false` or `{ allowed, reason }`.

A locked element is one no ability applies to, and `store.setPolicy` changes the policy in place. A program's own edits go round all of it with `applyOps`, or with `store.run` and `ignorePolicy`.

## Your own shapes in an export

A shape of your own is a definition named `custom:<name>`, given as `shapes` to everything that draws. What becomes of it when a diagram leaves your app depends on the format:

- **Whole.** Drawsmith's own JSON keeps the shape's name, the ports its lines end at and your settings under the node's `meta`. A reader that has not been given the definition draws a rectangle and keeps the name, so the file comes back to you unharmed. SVG, PNG and PDF are pictures of what is drawn, your shapes included.
- **Nearest, with what was lost listed.** Mermaid and draw.io have fixed sets of shapes. `toMermaid(doc, { shapes })` and `toDrawio` write each of yours as its stand-in, the built-in shape its definition names in `standIn` (a rectangle without one), keep labels and connections, and give one `stand-in` warning per shape. Mermaid also carries the shape's name as a class, so `fromMermaid` turns it back into your shape.
- **Your own.** A format of your own, such as that of the engine that runs a workflow, is an exporter you write.

## Documents from other releases

The format is at version 1, and later releases add optional fields to it without a new version. `coerceDoc` is how any release reads a document, so that one written by a newer release survives being opened, edited and saved by an older one:

- A field it does not know, or a value it does not know in a closed list (a shape, an arrowhead, a colour name), is kept under the element's `meta.$drawsmith` and given back by a release that knows it.
- A value of the wrong type for a field it knows is dropped. The format never widens a field's type. It adds a field beside it.
- `validateDoc` stays strict and refuses unknown fields.

Which closed lists may gain values in a minor release, and what code should do with a value it does not know, is in [COMPATIBILITY.md](https://github.com/MohOulabi/drawsmith/blob/main/COMPATIBILITY.md).

## Docs

The Drawsmith docs cover each entry in their reference, with guides such as "Draw on the server", "Open and save diagram files", "Write a diagram kind of your own" and "Use your own fonts".

## Licence

MIT. The bundled fonts, Fustat, Inter Arabic and the optional Cascadia Mono, are under the SIL Open Font License 1.1, with their texts in the package's `dist/fonts`. Code ported from elsewhere is named in `THIRD-PARTY-NOTICES.md`.
