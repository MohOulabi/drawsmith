# Contributing to Drawsmith

Thank you for taking the time to help. This page says how to set up the repository, how to build and check it, how to write a commit, how changes are recorded for a release, and how to add a diagram to the test corpus.

By taking part you agree to follow the [code of conduct](CODE_OF_CONDUCT.md). To report a security problem, follow [SECURITY.md](SECURITY.md) and do not open a public issue.

## Setting up

You need [Bun](https://bun.sh) at the version named in `packageManager` in the root `package.json`, and Node 22 or later. Some checks open pages in a headless Chrome, which they find on your machine and skip with a note when there is none.

```sh
git clone https://github.com/MohOulabi/drawsmith.git
cd drawsmith
bun install
bun run build
```

`the contributor notes` at the root is the map of the code: what each package and folder holds, how a diagram is drawn, and the rules the checks enforce. `the contributor notes` holds the same text. Read the parts that touch your change before you start.

## Building and checking

Run these from the root before you open a pull request. They are the same steps the continuous integration runs.

```sh
bun run lint             # Biome: format, lint and import order
bun run build            # every package into its dist folder
bun run type-check       # TypeScript over the packages, the scripts and the examples
bun run test             # the unit tests of every package, then the script tests
bun run check:packages   # publint and attw for every package
bun run check:size       # gzipped size budgets
bun run check:licences   # dependency licences against the allowlist
bun run check:graph      # package dependencies and module boundaries
bun run check:build      # a build over stale output must match a clean build
```

Use `bun run test`, never a bare `bun test`, which starts a different test runner. To run one package, use `bun run --cwd packages/core test`. To run one file, add its path after `test`.

`bun run format` fixes what Biome can fix by itself.

Two checks install the packages as someone outside the repository would and need the npm registry: `bun run check:consume`, and `bun scripts/install-test/run.ts`, which also builds a Vite app and a Next.js app and runs the command line on the installed tarballs. See `scripts/install-test/README.md`.

Some packages keep notes for working on them in a `DEVELOPING.md` beside their README: the export package's pixel and determinism checks, the Markdown plugin's proof page and how the built-in icons are generated. Those files are not published.

A change to drawing, layout or the editor usually has a browser check beside the example that shows it. `the contributor notes` names them. Run the ones that cover what you changed.

## Writing commits

Write the subject as a plain instruction in the imperative, such as `Add the shape registry` or `Keep a bent line merged after a move`. Add a body when the reason for the change is not plain from the subject. Keep each commit to one change, and keep each commit passing the checks where you can.

## Recording a change with changesets

A change that a user of a published package would notice needs a changeset. Run this from the root and answer its questions:

```sh
bun run changeset
```

It writes a Markdown file into `.changeset`. Name each package the change touches and the kind of release it needs. Then say in plain words what changed, and list every public name it adds, renames or removes, with the job each one does. A change to tests, checks, examples or the docs site alone needs no changeset.

Do not run `changeset version` or `changeset publish`. Versions are set and packages are published by the maintainers when a release is made. `@drawsmith/dom` and `@drawsmith/react` are always released together.

## Adding a diagram to the corpus

The corpus in `corpus/` is the shared test input. Its README describes every folder and field in full. In short:

1. Write the diagram the way a person or a model would write it, with real names and real content. Put Mermaid in `corpus/mermaid/<type>/`, PlantUML in `corpus/plantuml/<type>/` and Drawsmith JSON in `corpus/json/<kind>/`.
2. Add an entry for it to `corpus/manifest.json`: its `id`, `path`, `format`, `kind`, the counts of nodes, edges and groups, any `detail` that counts alone would miss, `tags`, a one sentence `description`, its `source` and `licence`, and what it is held to in `expect`.
3. Update the stored text hashes, which every new file changes, and format the file it writes:

   ```sh
   cd packages/core
   bun scripts/text/determinism.ts --update
   cd ../..
   bun run format
   ```

4. Run `bun run test`. The corpus tests read every entry, and a new file may also change a recorded layout print or golden picture. Update those only when you have looked at the new picture and it is right.

Never edit an existing corpus file to make a test pass. A file that shows a fault stays as it is until the fault is fixed.

## Opening a pull request

Keep a pull request to one subject. Say what it changes and why, how you checked it, and which browser checks you ran. Fill in the template that opens with it.
