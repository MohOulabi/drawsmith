---
'@drawsmith/react': minor
---

Pasting a draw.io diagram into the editor adds it beside the diagram, as pasted Mermaid is.

- The clipboard recognises draw.io's XML (a file, a page, or a page URI-encoded, as draw.io copies it) while the paste event is dispatched, loads `@drawsmith/core/drawio` only then, and adds the page with its places kept, as one undo step, its warnings in the result.
- `ClipboardResult.format` gains `drawio`.
