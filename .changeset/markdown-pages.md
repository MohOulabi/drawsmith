---
'@drawsmith/markdown': minor
---

A `drawsmith` block may hold a file of pages. Its first page is drawn, or the page the fence names with `page=<id or name>`. A page the file does not have, or `page=` on a block that holds one diagram, is a block that cannot be drawn, handled as `failure` says. The page joins the cache key and the ids only when it is given, so every drawing made before keeps its bytes.
