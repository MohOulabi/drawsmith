---
'@drawsmith/core': minor
'@drawsmith/dom': patch
---

The kind kit holds what writing a diagram kind of your own takes, and a kind can be tested with no browser.

- `@drawsmith/core/kind-kit` gains the small sums a kind's layout and moves are made of: `placed` gives nodes their places, `nearestTo` finds the box nearest a point, `turnAt` gives the turn a point takes among rows or columns and where its mark goes, `readingOrder` and `aroundPoints` read things in rows, `fillWord` fills a word such as `After {name}`, and `treeOf` and `rolesIn` read a kind's things as a tree. The mind map and the sequence diagram now use them too.
- `describeKind(kind)` in the same entry says what a kind brings as plain data: its moves, commands, keys, nodes, menu rows, panel fields, rules and words. It runs none of the kind's functions, so a page of docs, a prompt or a tool of your own can read it anywhere.
- `testKind(kind, { doc })` in the new entry `@drawsmith/core/kind-kit/test` asks your kind what an editor asks it: where a drag lands, what a key, a menu row or a handle does, the order it is read in, where an arrow goes, what its things need and whether its text reads back. `.checks()` runs the standard set and throws a plain error naming each one that failed, so it works under any test runner.
- A layout of your own that gives a node a width or a height draws the node at that size, in a page and in the editor alike, so a column can be as tall as what stands on it.
- `kindUnitOf` in `@drawsmith/core/edit` is public, for a page with no framework that shows a kind's menu and panel rows.
