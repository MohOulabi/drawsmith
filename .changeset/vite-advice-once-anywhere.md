---
'@drawsmith/core': patch
---

The console warning that names Vite's two config lines when the layout worker could not start in Vite's dev server is now also given when the host moved Vite's cache with `cacheDir`, and is said once per page even when the page holds two copies of the layout module.
