---
'@drawsmith/react': minor
---

A drawn frame is said as a frame, and a group that is not drawn as a group.

- Adds `frames` to `ElementCounts`, beside `groups`, which now counts only groups that are not drawn. The selection in the status region, what the clipboard says, `ClipboardResult` and `InsertResult` count each under its own word ("1 node and 1 frame selected"); a mixed selection counts each kind apart. A host's own `Labels.selection` and `Labels.clipboard` are given the new count.
- `countKinds` takes `frame` as a kind.
