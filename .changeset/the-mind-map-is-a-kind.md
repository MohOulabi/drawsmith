---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

The library's mind map is now a kind object, `mindMap` in the new entry `@drawsmith/core/kinds`, and an editor edits mind maps by it. Give a kind named `mindmap` in `kinds` to change it: `defineKind({ extends: mindMap, name: 'mindmap', ... })` keeps everything you do not name. Its plus handles show where the kind is given, so the registry's `Editor` shows them and `createEditor` on its own does not. The registry's `topic-buttons` component is gone, and `EditorShell`'s `topicButtons` is now a switch.

A kind can now say more. `lines: 'branches'` draws its lines as a tree's branches under any layout. `editing.order(doc)` gives the order the keys and `describeDoc` read its things in, and `editing.walk(unit, from, way)` where an arrow goes, bound with `{ walk: way }` in `keys`. The word `keysHelp` is said once when the canvas takes the keyboard. A move with `copies` lands copies when Alt is held (`Pointer.copy`), a move's `needs` names the switches it needs, and `KindContext.locked(id)` says what is locked. Tab in a text field does what the kind's Tab does, a typed character in an empty document asks `editing.add`, and a kind's handles step aside while text is typed.

`defaultBindings(kinds)` is the list of bindings an editor given kinds starts from. `kindBindings` now returns `KeyBinding[]`. `Labels.mindMapKeys` is removed: the words are the mind map kind's `keysHelp`, and a host's go under `Labels.kinds.mindmap.words.keysHelp`. A kind named `mindmap` is no longer refused by `kindProblems`. The ghost of a dragged topic is drawn in the topic's own shape.
