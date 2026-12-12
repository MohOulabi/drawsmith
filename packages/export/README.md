# @drawsmith/export

PNG and PDF of Drawsmith diagrams. PNG is made on a server, in a worker or edge runtime, and in a web page. PDF is made in all of those places, with the text embedded so it can be searched and copied. Install it when a diagram has to leave as a picture or a document: from a route, a build step, the command line or the editor's export dialog.

This is a beta before version 1, so the APIs may still change.

```sh
npm install @drawsmith/export @drawsmith/core
```

```ts
import { renderDiagramPng } from '@drawsmith/export/node';
import { writeFile } from 'node:fs/promises';

const result = await renderDiagramPng('flowchart LR\n  A --> B', { scale: 2, colors: 'dark' });
if (result.status === 'ok') await writeFile('diagram.png', result.png);
```

## Entries

| Entry | Where it runs | What it holds | What else to install |
| --- | --- | --- | --- |
| `@drawsmith/export/node` | Node and Bun | `renderDiagramPng` and `renderPng`, drawn by resvg's native binding | nothing: the binding comes with the package |
| `@drawsmith/export/wasm` | workers and edge runtimes, anywhere a native binding cannot load | `renderPng` and `initPng`, drawn by resvg compiled to WebAssembly | `@resvg/resvg-wasm@2.6.2` |
| `@drawsmith/export/browser` | a web page | `renderPng`, drawn by the browser's own canvas, and `pngExporter` for the editor's export dialog | nothing |
| `@drawsmith/export/pdf` | pages, workers, Node and Bun | `renderDiagramPdf`, `renderPdf`, and `pdfExporter` for the editor's export dialog | `harfbuzzjs`, which sets the text |
| `@drawsmith/export` | anywhere | `flattenSvg` and `checkFlatSvg`: an SVG made for web pages written as one any strict renderer draws | nothing |

Importing an entry loads nothing heavy. The server entry loads resvg the first time it draws, and the PDF entry loads HarfBuzz the first time a PDF holds text.

## PNG on a server

`renderDiagramPng(source, options)` takes what `renderDiagram` from `@drawsmith/core/render` takes, Mermaid text, a document or its JSON text, and gives the same kinds of result: `ok` with `png` (the bytes), `width` and `height` in pixels, the document, its description and the warnings, or else `unsupported`, `empty` or `error`. It never throws. A picture over the size limit comes back as `error` with the reason.

`renderPng(svg, options)` draws an SVG you already have, from `renderSvg` or `renderDiagram`, and gives `{ png, width, height, warnings }`.

| Option | What it does | Default |
| --- | --- | --- |
| `scale` | Pixels per diagram unit. | `1` |
| `colors` | `'light'` or `'dark'`. | `'light'` |
| `background` | `true` as the diagram paints it, `false` for a transparent PNG, or any CSS colour. | `true` |
| `theme`, `variables` | A theme from `createTheme`, and your page's own CSS variables. | the default theme |
| `fontSet` | Your own fonts, from `createFontSet`, measured and drawn alike. | none |
| `fallbackFonts` | More font files, as paths or bytes (TrueType, OpenType or WOFF, not WOFF2), drawn after the bundled ones. | none |
| `maxPixels` | The most pixels the PNG may have. No side may pass 16,384 pixels. | 40 million |
| `systemFonts` | Also use the fonts installed on the machine. Off, because the PNG would then depend on the machine. | `false` |

Each warning has `from: 'png'`, a stable `code` and a `message`. `font-unreadable` names a font that was left out, and `glyph-missing` lists characters no font has. The same SVG and options give the same PNG bytes, run after run, in Node and in Bun.

## PDF

```ts
import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { writeFile } from 'node:fs/promises';

const result = await renderDiagramPdf('flowchart LR\n  A --> B', { paper: 'a4' });
if (result.status === 'ok') await writeFile('diagram.pdf', result.pdf);
```

`renderDiagramPdf` gives what `renderDiagramPng` gives, with `pdf` in place of `png` and the size in points. `renderPdf(svg, options)` writes an SVG you already have. Shapes are vectors, and the text is set in the fonts it was measured in, cut down to the letters used. Arabic is joined and ordered right to left. `paper` is `'fit'` (the diagram's own size), `'a4'`, `'letter'`, `'a3'` or `{ size, orientation, margin }`.

A file of several pages gives one PDF with a page each: `renderDiagramPdf` takes the file, or `renderPdf` takes a list of `{ svg, id, name }`. A link from one page to another jumps there inside the PDF, and the pages' names are its bookmarks. The same input gives the same bytes in Node, Bun and Chrome.

## PNG in a worker or at the edge

<!-- check: declare const svg: string; declare const fontUrls: string[]; declare const wasm: import('@drawsmith/export/wasm').WasmSource; -->
```ts
import { renderPng } from '@drawsmith/export/wasm';

// `wasm` is resvg's wasm module, its bytes or its URL, as your bundler or runtime gives it.
const fonts = await Promise.all(
  fontUrls.map(async url => new Uint8Array(await (await fetch(url)).arrayBuffer()))
);
const { png } = await renderPng(svg, { scale: 2, fonts, wasm });
```

It draws exactly as the server entry does, but reads no files. Give it the font files as bytes, the bundled ones first (the `Fustat-*.ttf`, `InterArabicFallback-*.ttf` and `NotoEmoji-*.ttf` files under `@drawsmith/export/fonts/`) and your own after them.

## PNG in a page

<!-- check: declare const svg: string; -->
```ts
import { renderPng } from '@drawsmith/export/browser';

const blob = await renderPng(svg, { scale: 2, colors: 'dark', background: false });
```

The SVG is drawn into a canvas and given back as a PNG `Blob`. The font faces the diagram uses travel inside it, taken by default from the page's own `@font-face` rules. In a worker, use the wasm entry.

## In the editor's export dialog

`pngExporter()` and `pdfExporter()` add PNG and PDF to the export dialog of the ready-made editor, Lineweight's, which you copy into your app with the shadcn command line:

<!-- check: declare const doc: import('@drawsmith/core').DiagramDoc; -->
```tsx
import { pngExporter } from '@drawsmith/export/browser';
import { pdfExporter } from '@drawsmith/export/pdf';
import { Editor } from '@/components/lineweight/editor/editor';

export function App() {
  return <Editor defaultDoc={doc} exporters={given => [...given, pngExporter(), pdfExporter()]} />;
}
```

Each takes every choice the dialog offers (the background, the colours, the scale, the live states, and for PDF the paper), and the dialog's preview is the file itself. The editor does not depend on this package.

## Emoji, Chinese, Japanese and Korean

- **Emoji** on a server and in a worker are drawn as black outlines from the bundled Noto Emoji face. In a page they come from the reader's system, in colour.
- **Chinese, Japanese and Korean** have no glyphs in the bundled fonts, which would be too large to ship. On a server or in a worker, give a font for them in `fallbackFonts` (the wasm entry's `fonts`), such as Noto Sans CJK. Without one they are drawn as empty boxes and the warnings say `glyph-missing`.

## The flattener

The SVG that `renderSvg` writes is made for web pages: its colours are CSS variables and its fonts are CSS stacks. `flattenSvg` writes the same picture as a plain SVG that a strict renderer such as resvg draws as a browser does, with the colours worked out, the stylesheet and classes left out, every font named by a face that exists, and right to left lines anchored as a browser anchors them. It is a string in and a string out, with no DOM, network or file system.

<!-- check: declare const scene: import('@drawsmith/core/svg').Scene; -->
```ts
import { renderSvg } from '@drawsmith/core/svg';
import { flattenSvg } from '@drawsmith/export';

const flat = flattenSvg(renderSvg(scene), { colors: 'dark' });
```

`checkFlatSvg` lists what a strict renderer would still draw wrongly in an SVG, one line each, or an empty list.

## Docs

The Drawsmith docs have guides, "Export PNG on a server or at the edge", "Export SVG and PNG in the browser" and "Export a PDF", and a reference page for each entry.

## Licences

MIT. The bundled fonts are under the SIL Open Font License 1.1, with their texts beside them in `dist/fonts`: Fustat, Inter Arabic (Inter merged with Noto Sans Arabic) and Noto Emoji. resvg's bindings are under the Mozilla Public License 2.0 and are used unmodified.
