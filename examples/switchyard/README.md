# Switchyard

[Open the Git playground](https://drawsmith.dev/switchyard/) · [Read the example](https://drawsmith.dev/examples/switchyard)

What will happen to the three commits on `feat/search` when you rebase it onto `main`? Select **Preview rebase**, watch the green track move, and compare the old and new IDs. Switch to **Merge** to see how a second parent changes the history.

![A sample Git history showing the main, search and cart branches](../../site/public/gallery/switchyard-light.webp)

## Run locally

From the root of the Drawsmith repository, run the following commands with Bun.

```sh
bun install --frozen-lockfile
bun run build
bun run --cwd examples/switchyard dev
```

Open [localhost on port 3176](http://localhost:3176). Run the example tests with `bun run --cwd examples/switchyard test`.

## Try your own history

1. Choose **Import log** and copy the read-only command. It prints up to 80 commits and local branch names, with tabs between fields.
2. Run it in your repository and paste the output. Include at least two local branch tips and their fork point. The log stays in memory in this tab. Reloading returns to the sample.
3. Choose a commit to highlight its ancestors. In **Cherry-pick**, selecting a commit also chooses the change to copy.
4. Compare **Before** and **After**. **Keep in sandbox** lets you try another operation on the result. Undo and redo move through the sandbox. **Export SVG** saves the diagram, including visible commit subjects and branch names. Review it before sharing it.

Use Tab to reach the diagram, arrow keys to move between commits and Enter or Space to inspect one. Use + and - to zoom and 0 to fit. The operation picker and toolbar also accept arrow keys. Select the zoom percentage to return to actual size. Press Escape to exit the expanded view. Switch between light and dark themes from the header. The diagram respects reduced motion.

## What the preview knows

Switchyard models ancestry only. It has no access to your files, index or remotes. It never runs Git. A projected ID such as `new-1` stands for a new commit. Only Git can calculate the real hash, check for conflicts or skip an equivalent patch. Commands assume a clean working tree and the branch tips shown on screen. Review them before use, particularly if others share a branch you plan to rebase.

The example models a linear rebase, a merge with `--no-ff` and a single non-merge cherry-pick. It rejects unsupported branch names and histories that lack enough ancestry to plan a rebase. Shorten long histories by limiting the log to the branches of interest.

## How the drawing works

- [history.ts](src/history.ts) parses the log, walks parent links and creates a projected history without touching the original. [The tests](src/history.test.ts) cover branches that share commits, missing history and invalid input.
- [graph.ts](src/graph.ts) defines a custom Drawsmith kind. It maps commits to nodes and parents to edges. A separate visual key follows each replayed commit so Drawsmith can animate the change even when Git would change its hash. A scene transform draws the same tracks and labels for the React viewer and the SVG file.
- [app.tsx](src/app.tsx) supplies the document to Drawsmith's Diagram, drives its viewport and keeps the sandbox history. Phones use a vertical layout.
- [commit-list.tsx](src/commit-list.tsx) filters commits by subject, author, branch or ID and keeps the selection in sync with the diagram.
- [controls.tsx](src/controls.tsx) uses UI SDK controls for the operation chooser, dialog and buttons. [main.tsx](src/main.tsx) uses TanStack Router for links to each operation. Only the operation goes in the URL.
