---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A host's command can say which switches it needs. `CommandEntry` adds `needs`, a list of abilities (`move`, `resize`, `connect`, `editText`, `delete`). While one of them is off the command is refused as a built-in command that switch governs is, by the same gate with the same reason: `runCommand` and the editor give no ops, `useCommand` and `useCommands` report it off, and a key bound to it does nothing. Before this a host command that moved or edited ran with its switch off, since the gate knew only the built-in commands. A command with no `needs` behaves as before: it runs under every switch and only `readOnly` stops it. `store.run` takes the same list as its `needs` option, which is how `runCommand` passes it on, and a list whose `needs` holds anything but those five names is refused with the other problems of a list. `canConnect` is not asked about a host's command.
