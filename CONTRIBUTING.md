# Contributing to Drawsmith

Thank you for helping. This guide takes you from a fresh clone to a pull request: what to install, how to build and check, where the code lives, the rules every change keeps, how each common kind of change is made, and what a pull request should hold.

By taking part you agree to follow the [code of conduct](CODE_OF_CONDUCT.md). To report a security problem, read [SECURITY.md](SECURITY.md) and do not open a public issue.

## What to install

- [Bun](https://bun.sh) at the version named in `packageManager` in the root `package.json` (`bun@1.4.4` today). It installs, builds and runs the scripts.
- Node 22 or later. Every package says `"node": ">=22"` in its `engines`, and the tests, the package checks and the determinism checks run on Node. The continuous integration uses Node 22.
- Google Chrome, for the browser checks. They find it on your machine and skip with a note when there is none. The WebKit checks use Playwright's WebKit build. To fetch it, run `bunx playwright-core install webkit` from `tools/checks`.

## The first build

```sh
git clone https://github.com/MohOulabi/drawsmith.git
cd drawsmith
bun install
bun run build
```

`bun install` takes a few seconds. `bun run build` builds every package into its `dist` folder, one after another, and takes a few minutes the first time. Build before anything else: the type check, the size check and every example read the built packages.

## Where things live

```
packages/core       @drawsmith/core: the engine, with no React and no DOM. It runs in Node, workers and browsers.
  src/model           the document types, the format with its comments
  src/coerce          coerceDoc, which repairs any input into a valid document
  src/schema          strict validation (validateDoc), the only code that uses zod
  src/mermaid         Mermaid text to a document; src/mermaid-parser is the parser, src/mermaid/write writes it back
  src/plantuml        PlantUML text to a document
  src/drawio          draw.io files in and out
  src/text            text measurement and the bundled fonts' tables
  src/shapes          the built-in shapes, the arrowheads and the shape registry
  src/layout          layoutDoc, with the sequence, radial and tree layouts in folders of their own
  src/routing         line routing over the boxes; src/router is the router itself
  src/svg             sizing, the scene and the SVG writer
  src/theme           the theme; theme.css is generated from it
  src/ops, commands, store   everything that changes a document, behind @drawsmith/core/edit
  src/kinds, kind-kit diagram kinds, defineKind and testKind
packages/dom        @drawsmith/dom: the viewport and the editing session, with the DOM and no framework
packages/react      @drawsmith/react: Diagram, Canvas, EditorRoot and the editing hooks
packages/export     @drawsmith/export: PNG and PDF
packages/markdown   @drawsmith/markdown: the remark and rehype plugins
packages/cli        @drawsmith/cli: the drawsmith command
packages/icons      @drawsmith/icons: the built-in icons and icon sets
packages/workflow   @drawsmith/workflow: steps, rules and a runner for a drawn workflow
registry/           Lineweight, the design system and the ready-made editor, as a shadcn registry
examples/           apps that use the packages as a host does, each with its browser checks
site/               the docs, built statically with Next.js and Fumadocs
corpus/             test diagrams in Mermaid, PlantUML and JSON, described in corpus/README.md
scripts/            the repository checks: sizes, boundaries, licences, builds
```

Each package's README says what it does and how its parts fit, and the comments at the top of a module say what it holds and what it may import. Read the parts that touch your change before you start. The export, icons and Markdown packages also keep a `DEVELOPING.md` beside their README for their own scripts.

## Building and checking

Run these from the root before you open a pull request. They are the steps the continuous integration runs, in its order.

```sh
bun run lint             # Biome: format, lint and import order
bun run build            # every package into its dist folder
bun run type-check       # TypeScript over the packages, the scripts, the examples, the registry and the site
bun run test             # the unit tests of every package and example, then the script tests
bun run check:packages   # publint and attw for every package
bun run check:size       # gzipped size budgets
bun run check:licences   # dependency licences against the allowlist
bun run check:graph      # package dependencies and module boundaries
bun run check:build      # a build over stale output must match a clean build
```

`bun run format` fixes what Biome can fix by itself.

Use `bun run test`, never a bare `bun test`, which starts Bun's own test runner and reports failures that are not real.

### One package, one file

```sh
bun run --cwd packages/core test
bun run --cwd packages/core test src/schema/valid.test.ts
```

The first runs one package's tests. The second runs one file: give its path from the package's folder.

### One browser check

Changes to drawing, layout or the editor usually have a browser check beside the app that shows them: in `playground` (the test bed), in `gallery` (the design system and the ready-made editor) or in an example. Each app's `check` script runs all of its checks on one build. To run one, name it with `--match`:

```sh
bun run --cwd gallery check --match flip
```

This builds the gallery once, starts it on a free port and drives `scripts/check-flip.ts` in headless Chrome. Add `--engine webkit` to run it in WebKit. The checks start and stop their own servers, so nothing is left running.

### The previews

Each app is one you can open while you work. `dev` starts a development server and `preview` serves a build. Each keeps to its own port and stops if that port is taken.

| App | What it shows | Port |
| --- | --- | --- |
| `playground` | the test bed: Mermaid beside its diagram, an editor with no framework, the looks | 3142 |
| `examples/next-app` | drawing on the server and in the browser, PNG and PDF routes | 3143 |
| `gallery` | the design system's gallery and the ready-made editor (`editor.html`) | 3144 |
| `examples/workflow` | a small workflow builder that runs what it draws | 3145 |
| `site` | the docs | 3147 |
| `examples/kinds` | three diagram kinds written outside the library | 3156 |
| `examples/wall` | fifteen front end patterns from one set of documents | 3157 |
| `examples/approvals` | an approval flow with held steps | 3158 |
| `examples/react-vite` | the starter: a diagram from Mermaid text and a small editor beside it | 3172 |

```sh
bun run --cwd playground dev
bun run --cwd playground build
bun run --cwd playground preview
```

The site needs the registry built and its reference data made before its first start. `bun run --cwd site dev` makes the reference data itself. Build the registry once with `bun run --cwd registry build:registry`.

### Slower checks

These are not part of the steps above. Run the ones that cover your change.

- `bun run --cwd packages/core check:svg-determinism`: the same SVG bytes in Node, Bun and Chrome.
- `bun run --cwd packages/core check:self` and `check:determinism`: text measurement against HarfBuzz, and the same widths in Node, Bun and Chrome. The continuous integration runs both.
- `bun run --cwd packages/core check:contrast`: every colour the engine chooses against the contrast bar, in light and dark.
- `bun run --cwd packages/export check:pixels` and `check:determinism`: PNG against Chrome, and the same bytes in Node and Bun.
- `bun run --cwd packages/markdown check:proof`: a page built with the Markdown plugin, checked in Chrome.
- `bun run --cwd site check`: builds the site and checks every page.
- `bun run check:consume` and `bun scripts/install-test/run.ts` install the packages as someone outside the repository would. They need the npm registry. See `scripts/install-test/README.md`.

## Recording a change with a changeset

A change that a user of a published package would notice needs a changeset: a Markdown file in `.changeset`, named in a few words that say what changed, as the files there are.

`bun run changeset` asks its questions and writes the file, or write it by hand. Its front matter names each package the change touches and the kind of release, and the text under it says in plain words what changed:

```md
---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

The `flip` command mirrors the selection left to right or top to bottom as one picture and one undo step.
```

Name every public name the change adds, renames or removes, with the job each one does. Use `minor` for anything that adds and `patch` for a fix. A change to tests, checks, examples or the docs alone needs no changeset.

Do not run `changeset version` or `changeset publish`. The maintainers set versions and publish when a release is made. `@drawsmith/dom` and `@drawsmith/react` are always released together.

## Rules a change keeps

Most of these are held by a check, so a change that breaks one fails before review.

**The format only grows.** A new document field is optional, and its absence means its default. It never widens the type of a field that exists: add a field beside it instead. It gets a coercer in `packages/core/src/coerce/fields.ts` and is listed in `NOT_DRAWN` (`packages/core/src/svg/measure/not-drawn.ts`) until it is drawn. A new value in a closed list, a new list, a `data-drawsmith-*` attribute or a `drawsmith-*` class goes on `COMPATIBILITY.md` in the same commit, and `scripts/compatibility.test.ts` fails until it does. Never edit a corpus diagram to make a test pass.

**The main entry stays small.** `@drawsmith/core` holds the document types, `coerceDoc`, the shape registry and the text measurer interface. It never loads a font table or zod, and holds nothing that changes a document: that goes behind `@drawsmith/core/edit`. Heavy or optional code gets an entry point of its own so a page loads only what it imports.

**Size budgets.** `bun run check:size` measures every entry point, gzipped, against `scripts/size-budgets.json`, and also fails when an entry loads code it must never load. When your change passes a budget, first make it smaller: move the new code to an entry of its own, or load it only when it is needed. If the growth buys cleaner code, raise the limit, add the measured size and the reason to the end of the budget's `source` sentence, and say so in the pull request.

**Boundaries.** `bun run check:graph` holds them, from `scripts/module-boundaries.json`.

- `core` has no DOM and no Node built-ins in its source, and never imports React or `@drawsmith/react`.
- `@drawsmith/dom` and `@drawsmith/workflow` import no React.
- The self-contained modules (`text`, `router`, `arrange` and `mermaid-parser` in `core`, `snap` in `dom`) import nothing from outside their own folder.
- Nothing under `packages/` knows the design system, and the registry and the examples reach the packages only by their published entry names.
- A package imports only what its `package.json` declares.
- Every export has its own type annotation and a plain comment, because the published types are written without the type checker.

**No new dependency without a licence on the list.** `bun run check:licences` checks everything installed against `scripts/licence-policy.json`. A dependency whose licence is not on the allowlist is not added. If you think one should be, open an issue first and give the reason: an exception is decided by the maintainers and written into that file with its reason.

**Determinism.** The same input gives the same bytes in Node, Bun and every browser. Every number in geometry goes through `roundPx`, every number in the SVG through `fmt`, and turns are worked out by `cosSin`, never `Math.sin` or `Math.cos`. The determinism checks hold this.

**Accessibility.** Every drawn diagram has a title and a description a screen reader reads. Everything the editor does works by keyboard as well as by pointer, with a visible focus ring, and works under reduced motion. Every word the editor shows is in its dictionary, in English and in Arabic, so nothing is hard coded. The browser checks run axe on every page, and `check:contrast` holds the engine's colours to 4.5 to 1 for text and 3 to 1 for lines.

## How each kind of change is made

These are short.

**A built-in shape.** Add its name to `BUILTIN_SHAPES` in `packages/core/src/model/constants.ts` and its definition to `BUILTIN_DEFINITIONS` in `packages/core/src/shapes/builtins.ts`. Run the shape tests in `packages/core/src/shapes` and update the golden SVGs with `bun run --cwd packages/core test src/svg -u` after looking at them. A new shape is a new value in a closed list, so it goes on `COMPATIBILITY.md` and in a minor changeset. Say how Mermaid and draw.io write it (`packages/core/src/mermaid/write`, `packages/core/src/drawio/tables.ts`).

**A Mermaid diagram type.** Write a parser file in `packages/core/src/mermaid-parser` and an adapter in `packages/core/src/mermaid` beside the ones for a similar type, and a reader in `packages/core/src/mermaid/read/<type>.ts` so `loadMermaid` can load it on demand: list it in `src/mermaid/load.ts` and among the readers' entries in `packages/core/bunup.config.ts`. Add samples to `corpus/mermaid/<type>/` with their entries in `corpus/manifest.json`. The corpus counts and the every-prefix test (`src/mermaid/prefix.test.ts`) must pass. Give the reader a size budget in `scripts/size-budgets.json`, teach the writer in `src/mermaid/write` the type, and update the format page `site/content/docs/reference/format-mermaid.mdx`.

**A layout.** A built-in layout lives in `packages/core/src/layout`, in a folder of its own when it is large, and is loaded on demand as the sequence, radial and tree layouts are, with its own size budget. It never throws and gives the same numbers in every engine. Most new layouts belong outside the library, as a `LayoutEngine` a host gives in `layouts`. The docs' Layout guides show four.

**A command.** A command is a pure function from the document to operations, in `packages/core/src/commands`, exported from `commands/index.ts` and added to `BUILTIN_COMMANDS` in `packages/core/src/parts/commands.ts`. It runs through the store, so it is one undo step and the store's policy can refuse it. Give it its words in `packages/dom/src/labels/labels.ts`, both its label and the name of its step, and the Arabic ones in `registry/src/components/editor/engine-labels-ar.ts`. Give it keys in `packages/dom/src/keys` only when it needs them, and a row in the registry's menus where a person would look for it.

**A diagram kind.** A kind is an object made with `defineKind`. Most belong outside the library, written as a host writes them: `examples/kinds` holds three. Test a kind with `testKind` from `@drawsmith/core/kind-kit/test`, which needs no browser. The library's own kinds, the mind map and the sequence diagram, live in `packages/core/src/kinds/own`.

**A docs page with a live example.** Pages are MDX under `site/content/docs` in three areas (Learn, Guides, Reference), listed in each area's `meta.json`. A page never holds an example's code: put the code in a file under `site/examples`, list it in `site/examples/index.ts`, and show it with `<Example name='...' />`. A live example is loaded in `site/examples/live.tsx`. `site/WRITING-CODE.md` has the rules for code on a page. Write for someone who installed the packages from npm: plain sentences, no dashes as punctuation, no semicolons, no command that works only in a clone. Then make the reference data again and check the site:

```sh
cd site
bun scripts/reference-data.ts --fresh
bun scripts/check.ts
```

**A registry component.** Components live in `registry/src/components`, built from the primitives in `registry/src/components/ui` and the public hooks, never from engine internals. List every file in `registry/registry.json`, give every part a stable `data-slot` and add it to the table in `registry/README.md`, and give every word to both dictionaries (`labels.tsx` and `labels-ar.ts` in `registry/src/components/editor`). `scripts/registry.test.ts` holds the registry to its source. Show it in `gallery` and add or extend a browser check there that drives it by pointer and by key, in English and in Arabic.

## Adding a diagram to the corpus

The corpus in `corpus/` is the shared test input, and `corpus/README.md` describes every folder and field. In short:

1. Write the diagram the way a person or a model would, with real names and real content. Put Mermaid in `corpus/mermaid/<type>/`, PlantUML in `corpus/plantuml/<type>/` and Drawsmith JSON in `corpus/json/<kind>/`.
2. Add its entry to `corpus/manifest.json`.
3. Update the stored text hashes, which every new file changes, and format what that writes:

   ```sh
   cd packages/core
   bun scripts/text/determinism.ts --update
   cd ../..
   bun run format
   ```

4. Run `bun run test`. A new file may change a recorded layout print or a golden picture. Update those only after you have looked at the new picture and it is right.

## Writing commits

Write the subject as a plain instruction, such as `Add the shape registry` or `Keep a bent line merged after a move`. Add a body when the reason is not plain from the subject. Keep each commit to one change, and keep each commit passing the checks where you can.

## Opening a pull request

Keep a pull request to one subject, and fill in the template that opens with it. It should hold:

- what the change does and why, in plain words
- the checks you ran, and the browser checks by name when the change touches drawing, layout or the editor
- a changeset when a user would notice the change, naming every public name it adds, renames or removes
- pictures when it changes what is drawn or shown
- any size budget it raised, with the measured size and the reason

## Reporting a security problem

Do not report a security problem in a public issue or pull request. [SECURITY.md](SECURITY.md) says how to report one privately, what to include and what counts.
