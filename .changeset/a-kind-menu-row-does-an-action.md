---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/registry': patch
---

A row of a kind's `menu` may now do one of the editor's own selection actions in place of a command: `{ action: 'selectFollowing' }`, with `KindMenuAction` naming the four it may do (`selectConnected`, `selectReachable`, `selectFollowing` and `selectContents`). `kindCommandProblems` refuses an action it does not know and a row that names both. `KindMenuRow.command` is now optional, and `useKindMenu` gives each row's `action`, with `command` undefined for such a row. The sequence kind's menu holds the row that selects a message and what follows it, so the registry's context menu shows it first among the kind's rows, also in a read-only editor, and no longer looks for messages itself.
