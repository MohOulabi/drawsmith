---
'@drawsmith/core': patch
---

`reverseEdge` meets `canConnect` in the policy gate, as every other connecting command does, and no longer asks it itself. The gate asks once for each line, runs the command on the lines it allows, and refuses it only when it allows none; `policyRefusal` then gives the host's reason, so the editor says why, as it does for a refused connection. Called directly rather than through the store, `reverseEdge` is governed by nothing but `readOnly`, as the other built-in commands are.
