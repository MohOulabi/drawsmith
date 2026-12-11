# Install test

`run.ts` installs the packages the way someone who found them on npm would, and uses them in the kinds of project people build. It packs every package in `packages/` with `bun pm pack`, which writes the tarball as it would be published: only the files `files` names, and every `workspace:` version turned into a real one. Then it installs the tarballs with npm and again with Bun into fresh projects in a temporary folder outside the repository, so nothing in the workspace can be reached.

Build first, then run it from the root:

```sh
bun run build
bun scripts/install-test/run.ts
```

It needs the npm registry for React, Vite, Next.js, TypeScript and the packages' own third-party dependencies, at the versions the repository's examples use. Nothing is published. A whole run takes several minutes, and stops itself after forty.

## What it checks

Each tarball on its own: no `workspace:` version left, a README and a licence, every relative link in the README naming a file in the tarball, a file behind every export and bin, a `#!` line on every bin, and every package the built code and its declarations import named as a dependency, a peer or an optional dependency.

Then, with npm and with Bun:

| Case | What it does |
| --- | --- |
| `node` | A plain Node script calls `renderDiagram` and writes an SVG, once as an ES module and once as CommonJS. |
| `vite` | A Vite and React app draws a `Diagram` and an editor (`EditorRoot` with a `Canvas`) and is built with `vite build`. The build must emit the stylesheet, the font files and the layout worker. |
| `next` | A Next.js App Router app draws one diagram on the server with `ServerDiagram` and one in a client component with `Diagram`, and is built with `next build`. The prerendered page must hold the drawn diagram. |
| `cli` | `npx drawsmith render` draws a Mermaid file to SVG and to PNG, with `@drawsmith/export` installed beside the command line. |
| `types` | `tsc --noEmit` imports every public entry of every package, strict and with `skipLibCheck` off, under `moduleResolution` `bundler` and `node16`, as an ES module and as CommonJS. |

After each install it checks that every `@drawsmith` package in `node_modules` is a real folder outside the repository, not a link back into it.

## Options

| Option | Meaning |
| --- | --- |
| `--with npm,bun` | Which package managers to install with. Default: both. |
| `--only node,vite,next,cli,types` | Which cases to run. Default: all. |
| `--dir <folder>` | Where to make the temporary folder. Default: the system's temporary folder. It must be outside the repository. |
| `--keep` | Keep the folder at the end, to look inside the projects. |

It prints one line per check, `ok` or `FAIL` with the last lines of what went wrong, then a count, and exits with 1 when anything failed.
