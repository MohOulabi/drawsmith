---
'@drawsmith/export': patch
---

On a server, `renderPdf` and `renderDiagramPdf` read the bundled fonts only from files. A Server Component in Next.js whose bundle moved them to a page's address used to wait for ever while the page was built. It now finishes at once with `font-unreadable` warnings that say to list `@drawsmith/export` in `serverExternalPackages`.
