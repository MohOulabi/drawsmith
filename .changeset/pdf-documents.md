---
'@drawsmith/export': minor
'@drawsmith/cli': minor
---

A diagram as a PDF with real text, in pages, workers, Node and Bun alike.

**Adds.**

- `@drawsmith/export/pdf`, one entry for every place: `renderPdf(svg, options)` gives `{ pdf, width, height, warnings }`, and `renderDiagramPdf(source, options)` gives `renderDiagram`'s statuses with `pdf` in place of the SVG. They mirror `renderPng` and `renderDiagramPng`. Shapes, lines, colours, opacity, shadows and turned items are drawn as vectors, links become links, and text is set in the fonts it was measured in, embedded and cut down to the letters used, so it can be searched and copied. Arabic and mixed directions are ordered by the Unicode bidirectional algorithm and shaped by HarfBuzz, and a line set right to left carries its text in the order it was written.
- `paper`: `fit` (the diagram's own size) or `{ size: 'a4' | 'letter' | 'a3', orientation, margin }`. `PdfPaper`, `PaperSize` and `PAPER_SIZES` name them.
- `title`, `lang`, `date` and `fontFolder` options, and `fallbackFonts` as the server's PNG takes them.
- `PdfWarning` with the codes `glyph-missing`, `font-variable` and `font-unreadable`, and `MissingHarfBuzz`.
- `pdfExporter(options)` for the editor's export dialog, with a paper row of its own whose words are `PDF_PAPER_WORDS` and, in Arabic, `PDF_PAPER_WORDS_AR`.
- `drawsmith render --to pdf`, with `--paper fit|a4|letter|a3`. `--fallback-font` now applies to PDF as well as PNG.

**Needs.** `harfbuzzjs`, an optional peer of `@drawsmith/export` (and already one of `@drawsmith/cli`), loaded only by the PDF entry on the first PDF with text. Without it the PDF functions and the command say to install it. `bidi-js` and `fflate` are new dependencies, loaded only by the PDF entry.

**Not yet.** One page only, RGB only, no tagged PDF or PDF/A, OpenType fonts with PostScript outlines embedded whole, and a variable font drawn at its default instance.
