---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
'@drawsmith/cli': patch
---

A kind of your own now says what the editor and a screen reader show of it. `label` names the kind and `words` holds its other words, its commands' names among them, which a host translates under `labels.kinds`. `nodes` are offered on the tool rail, `menu` rows lead the context menu of the kind's own things, and `panel` rows add typed fields to the inspector (`switch`, `number`, `text` or `choice`), each read with `read(element, unit)` and written through a command as one undo step. `describe` adds sentences to the description, and `rules` run with `runRules(doc, rules, { kinds })` over each unit of the kind. With `extends`, `words`, `nodes` and `rules` are merged by name and `null` takes an entry out. The new hooks are `useKindMenu`, `useKindPanel` and `useKindNodes`. A kind's command no longer takes a `label`: its name comes from the kind's `words`. `createEditor` lays a kind's label and words under the host's labels as `EditorRoot` and `Canvas` do, so an editor with no framework shows them too.
