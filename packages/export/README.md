# @drawsmith/export

PNG pictures of Drawsmith diagrams on a server, in a worker or edge runtime and in a web page, and PDF documents with real text in all of those places. Each PNG place has an entry of its own, PDF has one entry for every place, and all of them draw through the SVG flattener, which is the main entry.

| Entry | Where | Draws with | What you install |
| --- | --- | --- | --- |
| `@drawsmith/export/node` | Node and Bun servers, build steps, command-line tools | resvg's native binding | `@drawsmith/export` (it brings `@resvg/resvg-js` and the binary for your platform) |
| `@drawsmith/export/wasm` | Cloudflare Workers, Vercel Edge, Deno, anywhere without native binaries | resvg compiled to WebAssembly | `@drawsmith/export` and `@resvg/resvg-wasm@2.6.2` |
| `@drawsmith/export/browser` | a web page | the browser's own canvas | `@drawsmith/export` |
| `@drawsmith/export/pdf` | pages, workers, Node and Bun | a PDF writer of its own, with text set by HarfBuzz | `@drawsmith/export` and `harfbuzzjs` |
| `@drawsmith/export` | anywhere | nothing: SVG in, SVG out | `@drawsmith/export` |

Importing the flattener, the main entry, never loads resvg or a font. The server entry loads resvg's binding the first time it draws, not when it is imported.

## PNG on a server

```ts
import { renderDiagramPng } from '@drawsmith/export/node';
import { writeFile } from 'node:fs/promises';

const result = await renderDiagramPng('flowchart LR\n  A --> B', {
  scale: 2,
  colors: 'dark',
  background: false,
});
if (result.status === 'ok') await writeFile('diagram.png', result.png);
```

`renderDiagramPng(source, options)` takes what `renderDiagram` from `@drawsmith/core/render` takes (Mermaid text, a document or its JSON text, and its options apart from `background`, with `colors` light or dark) and gives the same kinds of result: `ok` with `png` (the bytes), `width` and `height` in pixels, `svgWidth` and `svgHeight` (the size in diagram units), the document, its description and the warnings (`renderDiagram`'s, then the PNG's); or `unsupported`, `empty` or `error`. It never throws: a picture over the size limit comes back as `error` with the reason as its `message`.

`renderPng(svg, options)` draws an SVG you already have, from `renderSvg` or `renderDiagram` in any `colors` mode, and gives `{ png, width, height, warnings }`. It flattens the SVG first. An SVG that is flat already (no stylesheet, classes or variables left) is drawn as it is: `colors`, `theme` and `variables` change nothing, `false` leaves out its background, and a colour is painted beneath it. It throws when the SVG cannot be read, and a `RangeError` for a bad scale or a picture over the limit.

Each PNG warning has `from: 'png'`, a stable `code` and a `message`. `font-unreadable` names a font given that was left out: a path that cannot be read, or a file that is not a TrueType, OpenType or WOFF font. The PNG is still drawn, with the other fonts. `glyph-missing` lists the characters no font given has, which are drawn as empty boxes; with `systemFonts` it is not given, since the machine's fonts may have them.

The same SVG and options give the same PNG bytes on one machine, run after run, in Node and in Bun. Another kind of processor may anti-alias an edge a level differently.

Options:

| Option | What it does | Default |
| --- | --- | --- |
| `scale` | Pixels per diagram unit: 1, 2 or 3 for the usual screens, or any number above 0. | `1` |
| `colors` | `'light'` or `'dark'`. | `'light'` |
| `theme`, `variables` | As `flattenSvg` takes them (see below). | the default theme |
| `background` | `true` as the diagram paints it, `false` for a PNG with an alpha channel, or any CSS colour. | `true` |
| `maxPixels` | The most pixels the PNG may have. A larger picture is refused before anything is drawn. No side may pass 16,384 pixels, whatever this says. | 40 million (about 6,300 by 6,300) |
| `fallbackFonts` | More fonts, as file paths or bytes (TrueType, OpenType or WOFF; not WOFF2), registered after the bundled ones. A file that cannot be read or is not such a font is left out with the warning `font-unreadable`. | none |
| `families` | The family names written into the SVG, as `flattenSvg` takes them, for a font of your own. | `Fustat`, then `Inter Arabic` and `Noto Emoji` |
| `systemFonts` | Also register the fonts installed on the machine, after all the others. Off by default, because the PNG then depends on what the machine has installed. | `false` |

The bundled fonts are files in the package's `dist/fonts`. `bundledFontDir()` and `bundledFontFiles()` give their paths, and they are exported as `@drawsmith/export/fonts/<file>`.

## PDF

```ts
import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { writeFile } from 'node:fs/promises';

const result = await renderDiagramPdf('flowchart LR\n  A --> B', {
  paper: { size: 'a4' },
});
if (result.status === 'ok') await writeFile('diagram.pdf', result.pdf);
```

`renderDiagramPdf` gives what `renderDiagramPng` gives, with `pdf` in place of `png` and the page's size in points; `renderPdf(svg, options)` writes an SVG you already have and gives `{ pdf, width, height, warnings }`. Shapes are vectors, and the text is set in the bundled fonts (or yours, given as `fallbackFonts` or a font set's files), cut down to the letters used, so it can be searched and copied. Arabic is joined and ordered by HarfBuzz and the Unicode bidirectional algorithm. `harfbuzzjs` is an optional peer loaded on the first PDF with text; without it the PDF functions say to install it. `paper` is `fit` (the diagram's own size) or `{ size: 'a4' | 'letter' | 'a3', orientation, margin }`. `pdfExporter()` puts PDF in the ready-made editor's export dialog, with a paper row of its own. The same input gives the same bytes in Node, Bun and Chrome.

## PNG in a worker or at the edge

```ts
import { renderPng } from '@drawsmith/export/wasm';
// However your bundler or runtime imports a .wasm module:
import wasm from '@resvg/resvg-wasm/index_bg.wasm';

const fonts = await Promise.all(
  fontUrls.map(async url => new Uint8Array(await (await fetch(url)).arrayBuffer()))
);
const { png } = await renderPng(svg, { scale: 2, fonts, wasm });
```

It draws exactly as the server entry does (the tests hold the two to the same pixels) but reads no files. Give it the font files as bytes, the bundled ones first (the `Fustat-*.ttf`, `InterArabicFallback-*.ttf` and `NotoEmoji-*.ttf` files of `@drawsmith/export/fonts/`) and your own after them. Give it resvg's wasm module, its bytes or its URL as `wasm`, or once with `initPng(wasm)`. In Node, Bun and Deno it finds the module of the installed `@resvg/resvg-wasm` by itself; elsewhere, and from CommonJS, it must be given. Install `@resvg/resvg-wasm` yourself: it is an optional peer dependency, so only those who use this entry get it.

## PNG in a page

```ts
import { renderPng } from '@drawsmith/export/browser';

const blob = await renderPng(svg, { scale: 2, colors: 'dark', background: false });
```

In a page the browser already draws the diagram, so this entry has it draw the PNG too: the SVG is flattened, drawn into a canvas through an image at the scale asked for, and given back as a PNG `Blob`. It needs no dependency, and only works where there is a `document`; in a worker use the wasm entry.

An SVG drawn as an image cannot see the page's stylesheets or web fonts, and loads nothing from the network, so the font faces it uses travel inside it, as data in a `<style>`. By default (`fonts: 'page'`) they are the faces the page declares with `@font-face` for the families the SVG names, such as those of `@drawsmith/core/fonts.css`, each fetched once. A variable face keeps its weight range (`font-weight: 200 800`) and a face split over files by script keeps each file's `unicode-range`, and only the files for the characters the picture draws are embedded, each once. Pass a list of `{ family, weight, style, src, unicodeRange }` to give them yourself (`weight` may be a variable face's range, `[100, 900]`), or `false` to embed none and let the reader's installed fonts draw the text. Only the weights and styles the diagram draws in are embedded. A typical diagram uses two or three of the bundled WOFF2 faces, about 195 kB each, so the SVG drawn while the PNG is made weighs about 0.5 to 0.8 MB. `svgForPng` gives that SVG, to look at.

Emoji come from the reader's system in a page, in colour, as the canvas draws them.

### In an editor's export dialog

`pngExporter(options)` makes an exporter for the export dialog of Lineweight's editor (the design system's, copied from the repository's shadcn registry). The editor does not depend on this package; you pass the exporter in through `exporters`, as one `Exporter` among the defaults:

```tsx
import { pngExporter } from '@drawsmith/export/browser';
import { Editor } from '@/components/editor/editor';

<Editor
  defaultDoc={doc}
  exporters={d => [...d, pngExporter()]}
/>;
```

It takes every choice the dialog offers a picture (`options`: the background, the colours, the scale and the live states) and draws the scene the dialog gives it, the whole diagram or the selection, at the scale, in the colours and with or without the ground chosen there, so the dialog's preview is the file itself. It states its limits as `maxPixels` (yours, or 40 million) and `maxSide`, and the dialog warns before a picture would pass them, naming a scale that fits. It takes what `renderPng` takes apart from those choices (`theme`, `variables`, `families`, `fonts`, `fontSet`, `maxPixels`), and `label`, `id` and `emptyMessage` (what it says when there is nothing to draw) take your own words.

## Part of a diagram

`selectionScene(scene, doc, ids, { margin, geometry })`, from `@drawsmith/core/svg/selection`, gives the scene of just the elements named, with a view box round them and a margin (20 units by default, the default theme's canvas padding), so `renderSvg` of it is the picture of the selection, drawn exactly as in the whole diagram. A selected frame brings everything inside it. An edge is drawn when both its ends are, or when it is selected itself: a selected edge whose ends are not selected is drawn alone, without the nodes at its ends. Pass the geometry the scene was built from to frame text exactly; without it, text is measured roughly. It gives null when nothing selected is drawn.

## Emoji, Chinese, Japanese and Korean, and your own font

- **Emoji** on a server and in a worker are drawn as black outlines from the bundled Noto Emoji face. resvg cannot draw colour emoji in any font format. In a page they come from the reader's system, in colour.
- **Chinese, Japanese and Korean** text has no glyphs in the bundled family, so on a server and in a worker it draws as empty boxes unless you give a font for it. Such a font is too large to bundle. Pass one in `fonts` (Noto Sans CJK, for example) and any character the bundled fonts lack is drawn from it. Without one, the PNG's `warnings` hold `glyph-missing` naming those characters. In a page the reader's system draws it.
- **Your own font** needs its file passed in `fallbackFonts` (or embedded in a page) and its family name written into the SVG with `families: { sans: 'Your Family' }`. Labels are sized with Fustat's measurements, so text in a font much wider or narrower than Fustat overflows its box or leaves room in it.

## Licences

The bundled fonts are under the SIL Open Font License 1.1, and their texts ship beside them in `dist/fonts`. Fustat is the default family (`Fustat-OFL.txt`); Inter Arabic, Inter merged with Noto Sans Arabic, draws the Greek, Cyrillic and symbols Fustat lacks (`Inter-OFL.txt`, `NotoSansArabic-OFL.txt`). Noto Emoji is Google's monochrome emoji face, taken from `@fontsource/noto-emoji` (`NotoEmoji-OFL.txt`). resvg's bindings are under the Mozilla Public License 2.0 and are used unmodified.

## The flattener

The SVG that `renderSvg` from `@drawsmith/core/svg` writes is made for web pages. Its colours are CSS variables, so one SVG follows a page's light or dark theme; its fonts are CSS font stacks; a right-to-left label relies on CSS `direction`. Browsers draw all of that. Strict SVG renderers such as resvg draw only what the SVG standard describes, so the same file comes out with black shapes, the wrong fonts and Arabic labels on the wrong side.

`flattenSvg` writes the same picture as a plain, self-contained SVG that such a renderer draws as a browser does:

- theme variables (`var(--drawsmith-...)`, with fallbacks and chains) and `color-mix()` are worked out to plain colours, for light or dark;
- the embedded `<style>` and every `class` are left out;
- every text is set in the bundled family, `Fustat`, with `Inter Arabic` and `Noto Emoji` listed after it, and every weight is one a face exists for (550 becomes 600, as CSS font matching picks); in the bundled family, each run of characters Fustat lacks (Greek, Cyrillic, some symbols) is put in a `tspan` naming `Inter Arabic`, because resvg would otherwise draw them from the first Inter face it has, whatever the weight;
- right-to-left lines get the anchor and the direction a browser gives them;
- the background is kept, left out or painted a colour of your choice.

It is a string in and a string out, with no DOM, no network and no file system, so it runs in Node, Bun, workers and browsers, and the same input gives the same bytes in every one of them.

```ts
import { renderSvg } from '@drawsmith/core/svg';
import { flattenSvg } from '@drawsmith/export';

const svg = renderSvg(scene); // any colors mode
const flat = flattenSvg(svg, { colors: 'dark' });
```

Options, all optional:

| Option | What it does | Default |
| --- | --- | --- |
| `colors` | `'light'` or `'dark'`: which colours of an SVG drawn with `colors: 'system'` to use, or which of the theme's colours for one drawn with `colors: 'page'`. An SVG drawn with fixed colours keeps them. | `'light'` |
| `theme` | The theme you gave `renderSvg`, for an SVG that carries no colours of its own (`colors: 'page'`). | the default theme |
| `variables` | Your page's own CSS variables, such as `{ '--drawsmith-ink': '#222' }`. They may use `var()` and `color-mix()`. The SVG's own colours win over them, as in a page. | none |
| `background` | `true` keeps the SVG's background, `false` leaves it out so an image keeps its alpha, and a string is a colour to paint instead (it may name a theme variable, such as `'var(--drawsmith-surface)'`). | `true` |
| `families` | The family names to write: `sans`, `serif`, `mono` and `rounded` (each defaults to `sans`, which defaults to `Fustat` with `Inter Arabic` after it), `emoji` (`Noto Emoji`, or `false` for none), and the `weights` and `italicWeights` your faces ship (400 to 700 for both: the bundled family has no italic face, and its italic is the upright slanted). | the bundled family |

A renderer of your own that draws the flat SVG must have the fonts registered under the names written: the four `Fustat` and four `Inter Arabic` faces and the `Noto Emoji` files in this package's `dist/fonts`. Turn system fonts off, so nothing else is picked up. The PNG entries do all of this for you.

`flattenSvg` throws when the input is not well-formed XML with an `<svg>` root, or names a colour it cannot work out (such as `color-mix(in lab, ...)`).

`checkFlatSvg(svg, options)` lists what a strict renderer would still draw wrongly in an SVG (variables, `color-mix()`, `context-stroke`, `auto-start-reverse`, `foreignObject`, `<style>`, classes, `direction`, and families or weights with no face), one line each, or an empty list.

`renderSvg` writes no markers, no `foreignObject` and no lines as `tspan`s, so the flattener leaves those as they are and `checkFlatSvg` names them. resvg sets digits inside Arabic text slightly wider than Chrome does.

## Checks

From this folder:

```sh
bun run test               # unit tests, the corpus in every colors mode, golden flat SVGs, the PNG entries
bun run check:determinism  # the same flat SVG in Node, Bun and headless Chrome; the same PNG bytes in Node and Bun (build first)
bun run check:pixels       # each PNG of the server entry against Chrome's picture of the original; wasm against server
bun run stock-take         # what renderSvg writes, against what resvg draws wrongly
bun run pixel-hashes       # record the pixel hashes of the small diagrams the tests hold, for this machine
```

The pixel comparison writes a page of the worst cases to `.check/compare/index.html`. Both browser checks skip when Chrome is not found; set `CHROME_PATH` to point at one.

The tests hold a few small diagrams to a hash of their decoded pixels, recorded for each platform in `src/node/__golden__/pixels.json`; on a platform with none recorded they are skipped. After a deliberate change to drawing, fonts or resvg, look at the comparison page, then run `bun run pixel-hashes` and commit the file.
