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

## Explore a sample

Open the **Storefront search** menu to choose a starting point. Each sample starts a fresh sandbox. You can change the operation or branches before previewing.

| Scenario | What to look for |
| --- | --- |
| Storefront search | Rebase three search commits onto the latest main. Compare their original and projected IDs. |
| Payments v2 | Merge a release that already contains a wallet merge. Follow both parents in the log. |
| Mobile checkout | Backport the double-tap fix without bringing the redesign along. |
| Avatar editor | Land four review changes as a single commit. |
| Cache outage | Undo the rollout while keeping its history intact. |
| Stacked pull requests | Rebase the theme branch and see why the button branch still uses the original token commit. |

Drag the `feat/search` tip to `main`. The action drawer offers a merge, squash merge, rebase or cherry-pick. Check the branch direction, choose a preview and inspect the new history. **Back** discards the preview. **Keep in sandbox** updates the history in this tab. The confirmation offers **Undo**. If the branch already contains the selected work, choose **Inspect branch tip** to review the result. Press Escape during a drag to cancel.

For a single change, drag **Rank results** to `main` to try a cherry-pick, or to `feat/search` to preview a revert. Right-click a commit, press Shift+F10 on a focused commit or use its **…** menu and **Choose destination** to do the same without dragging.

Select a commit to expand its details. The camera keeps that card readable while you inspect it. **Fit graph** closes the details and restores the overview. Open **Files changed** or **Contributors** inside the node or use the equivalent controls directly below the canvas. Follow the parent IDs below the diagram or use the menu to jump to a parent. The sample histories include illustrative file and line counts. Green and red marks show the split between additions and deletions. Imported and projected commits omit those counts.

Under **View**, choose detailed or compact nodes, or switch between horizontal and vertical layouts. Press `/` to open commit history and find a commit by subject, ID, author or branch. The branch filter includes the selected tip and its ancestors. **Collapse** gives that space back to the diagram.

## Try your own history

1. Choose **Import log** and copy the read-only command. It prints up to 80 commits across local branches. Each row starts with `@` and uses `::` between fields so the separators survive copying from a terminal.
2. Run it in your repository, paste the output and check the commit and branch counts. You can inspect and revert changes on a single branch. For a merge or rebase, include both branch tips and their fork point. The log stays in memory in this tab. Reloading returns to the sample.
3. Choose a commit to highlight its ancestors. In **Cherry-pick** and **Revert**, selecting a commit also chooses the change to copy or undo.
4. Compare **Before** and **After**. **Keep in sandbox** lets you try another operation on the result. Undo and redo move through the sandbox. **Export → Export SVG** saves the diagram, including visible commit subjects and branch names. Review it before sharing it.

Older tab-separated logs also work. If a terminal replaced the tabs with spaces, Switchyard tries to recover the original columns. Run the updated command if the fields look wrong.

Drag empty canvas or scroll to pan. Hold Shift while dragging to pan from a node. Use two fingers to pinch, or hold Ctrl or Command while scrolling to zoom around the pointer. Press Shift and an arrow key to pan from the keyboard.

Use Tab to reach the diagram, arrow keys to move between commits and Enter or Space to inspect one. Use + and - to zoom and 0 to fit. The operation picker and toolbar also accept arrow keys. Select the zoom percentage to return to actual size. Press Escape to exit the expanded view. Switch between light and dark themes from the header. The diagram respects reduced motion.

## What the preview knows

Switchyard models ancestry only. It has no access to your files, index or remotes. It never runs Git. A projected ID such as `new-1` stands for a new commit. Only Git can calculate the real hash, check for conflicts or skip an equivalent patch. Commands assume a clean working tree and the branch tips shown on screen. Review them before use, particularly if others share a branch you plan to rebase.

Supported operations include a linear rebase, a merge with `--no-ff`, a squash merge followed by a commit, and a single non-merge cherry-pick or revert. It rejects unsupported branch names and histories that lack enough ancestry to plan a rebase. Shorten long histories by limiting the log to the branches of interest.

## How the drawing works

- [history.ts](src/history.ts) parses the log, walks parent links and creates a projected history without touching the original. [The tests](src/history.test.ts) cover branches that share commits, missing history and invalid input.
- [graph.ts](src/graph.ts) defines a custom Drawsmith kind. It maps commits to nodes and parents to edges. A separate visual key follows each replayed commit so Drawsmith can animate the change even when Git would change its hash. A scene transform draws the same tracks and labels for the React viewer and the SVG file.
- [app.tsx](src/app.tsx) supplies the document to Drawsmith's Diagram, drives its viewport and keeps the sandbox history. Phones use a vertical layout.
- [actions.ts](src/actions.ts) checks each candidate against the planner. [drag.tsx](src/drag.tsx) and [commit-actions.tsx](src/commit-actions.tsx) both lead to the same [operation chooser](src/choose-action.tsx).
- [inspection.ts](src/inspection.ts) frames the active card and restores the full scene for export. [node-motion.ts](src/node-motion.ts) keeps the frame and sockets aligned with Drawsmith’s movement using the Web Animations API.
- [feedback.tsx](src/feedback.tsx) uses UI SDK toasts. The pending button and the toast follow the actual canvas animation. With reduced motion, operations finish immediately.
- [history-tree.tsx](src/history-tree.tsx) draws the parent edges that remain visible after filtering. [commit-list.tsx](src/commit-list.tsx) filters commits by subject, author, branch or ID and keeps the selection in sync with the diagram.
- [controls.tsx](src/controls.tsx) uses UI SDK controls for the operation chooser, dialog and buttons. [main.tsx](src/main.tsx) uses TanStack Router for links to each operation. Only sample names and operations go in the URL.
- [scenarios.ts](src/scenarios.ts) pairs a starting graph with a suggested operation. [pickers.tsx](src/pickers.tsx) renders the scenario menu, illustrated operations, searchable branch selects and commit combobox. [view-options.tsx](src/view-options.tsx) provides the display and export menus.
