---
'@drawsmith/export': patch
---

`png` from `renderPng` and `renderDiagramPng` (server and wasm) and `pdf` from `renderPdf` and `renderDiagramPdf` are typed `Uint8Array<ArrayBuffer>`, as they always were when they ran, so a route passes them to `new Response` or `new Blob` with no copy.
