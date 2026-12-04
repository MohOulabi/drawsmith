---
'@drawsmith/export': patch
---

The PDF writer names each bundled font file by its own address, so Next.js's default bundler no longer draws every bundled face from one file (a route's PDF came out in the bold face), and in a server bundle that gave the fonts a page's address it reads them from beside its own files. Files are read through `process.getBuiltinModule` where there is one, which a server bundle cannot take away. `harfbuzzjs` that is installed but cannot start now gives an error with its cause and the `serverExternalPackages` setting that fixes it in Next.js, in place of saying it is not installed. With that setting, and `module` left out of the page's bundle, the PDF writer runs in a Next.js client component and in a Server Component that Next.js prerenders.
