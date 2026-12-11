---
'@drawsmith/export': minor
---

`renderPdf` also takes a list of pages (`PdfPage`: `svg`, `id`, `name`) and writes one PDF with a page each, every page its own size or the paper chosen, the fonts embedded once for the whole file. A link `#page=<id>` jumps to that page inside the PDF, a link to a page that is not there is left out with the warning `page-link-missing`, and the pages' names are the PDF's outline. It gives `PdfPagesFile`, with each page's size in `pages`. `renderDiagramPdf` takes a file of pages (`DiagramFile` or its JSON text) and gives the same statuses, with `page` on what is said about a page and on a page that cannot be drawn. `pdfExporter` says `pages: 'every'` and writes every page of the `file` an export dialog gives it. One SVG gives the same bytes as before.
