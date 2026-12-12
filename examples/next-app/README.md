# Drawsmith with Next.js

A Next.js App Router app with `cacheComponents` on, showing every way a diagram reaches a page.

| Page | What it shows |
| --- | --- |
| `/` | Drawn on the server. The diagram is in the HTML before any script runs, and becomes live once the page loads. |
| `/client` | Drawn in the browser. |
| `/edit` | Edited in the browser: select a node and move it with the arrow keys. |
| `/static` | Drawn with no script at all. |
| `/pdf` and `/pdf/browser` | A PDF made in a Server Component, and one made in the page at a press. |
| `/api/png` and `/api/pdf` | Route handlers that send a PNG (`?colors=dark` for the dark one) or a PDF (`?paper=fit` to fit the page to the drawing). |
| `/guide` | A Markdown page whose Mermaid blocks are drawn at build time by `@drawsmith/markdown`. |
| `/plain` | The example on the first page of the docs, copied as a reader would copy it. |

The pages are dark from the first paint on a computer set to dark, with or without script. The diagrams come from the repository's test diagrams in `corpus/`, read on the server by [app/samples.ts](app/samples.ts). In your own app, read your own files there.

[next.config.ts](next.config.ts) holds what Next.js needs for PNG and PDF, each setting with a comment saying why.

## Run it

From a clone of the repository, at its root:

```sh
bun install
bun run build                              # the example imports the packages' built files
bun run --cwd examples/next-app dev        # http://localhost:3143
bun run --cwd examples/next-app check      # builds it and checks every page in headless Chrome
```

`check --webpack` builds it with webpack in place of Turbopack.

To start your own app from it, copy the folder, change each `workspace:*` version in `package.json` to the version you installed from npm, and take out the `root` lines in `next.config.ts`, which point at the repository.
