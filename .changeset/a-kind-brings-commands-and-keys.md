---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
'@drawsmith/cli': minor
---

An editor takes your kinds, and a kind brings its commands, its keys and what its things need.

**Adds.**

- `kinds` on `createDiagramStore`, `store.setLayouts`, `StoreState`, `createEditor`, `Canvas`, `EditorRoot`, the design system's editor and `session.setDefinitions`. An editor given a kind lays a document of that kind out by the kind's layout and edits it by the kind's `editing`, as a whole document and as a group beside other things. A changed list reaches a running session in place.
- `Kind.commands`, written as a `KindCommands` from `@drawsmith/core/edit`. A command named `addAfter` in the kind `custom:timeline` is run as `custom:timeline/addAfter` by `runCommand`, `useCommand`, `useRunCommand`, a key or a menu. It is one undo step, `readOnly` refuses it, and it may name the switches it needs in `needs`.
- `KindCommandContext` and `KindUnit`. A kind's command is given what every command is given, with `unit`: the unit's own document, nodes, lines, selection, region, direction and `newId`. It holds nothing drawn. A command that needs boxes takes them in its arguments, as the built-in commands do.
- `REPLACEABLE_COMMANDS`: `deleteElements`, `duplicate` and `paste`. A kind's command under one of these names is the kind's own form of that built-in command. It runs in the built-in's place when everything the command acts on lies in one unit of the kind, whoever ran it, under the same switch.
- `KindEditing.needs(unit, element)`: the ids in its unit an element cannot be without. Delete, cut, paste and text that arrives take away, in the same undo step, what their change would leave without something it needs.
- `Kind.keys`, with `KindKey` and `KindKeys`: chords for the kind alone, each a command's name or a record with `args`, `repeat`, `when` and `platform`. `kindBindings(kinds)` in `@drawsmith/dom/edit` and `@drawsmith/react/edit` gives them as key bindings. An editor with no keymap of its own joins them after the default bindings, and `EditorRoot` joins them after the defaults and before your own list.
- `kindCommandProblems(kind)` in `@drawsmith/core/edit`: what is wrong with a kind's commands and keys, as sentences. A key that names no command, a built-in name a kind may not give its own form of, and a command with no `run` are each named. `kindProblems` now also says when `editing.needs` is not a function.
- The command line's `--pack` reads a pack's `kinds`, and `layout` lays out with them.

**Changed.**

- A key binding says where it applies with `kind`, which was `diagram`: `{ keys: 'Tab', command: 'addChild', kind: 'mindmap' }`. `KeyInput` and `KeyEventFields` carry `kind` too. It takes `mindmap`, `sequence`, or the name of a kind or layout of your own. There is no alias for the old name.
- `commandRegistry` takes the kinds as a second argument.
- `store.setLayouts` replaces `kinds` with the other two, so pass all three each time.

**Not yet.** A kind's moves, handles, menus and looks are not read. The mind map and the sequence diagram are not kinds. Ids a kind keeps inside `meta` are not renamed when a copy is pasted, so a pasted element that needs an original names that original.
