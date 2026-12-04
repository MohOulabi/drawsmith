---
'@drawsmith/core': patch
---

When Vite's dev server has moved `@drawsmith/core` into its cache and the layout worker cannot start there, layout says so once on the browser's console and in its `main-thread` note, naming the two `optimizeDeps` lines to add. Nothing is said in a production build, or when a worker of your own fails.
