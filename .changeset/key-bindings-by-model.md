---
'@drawsmith/react': patch
---

A key binding's `diagram`, and `diagram` on the key a keymap reads (`KeyInput`, `KeyEventFields`), take the model of editing `editingOf` names (`EditingModel`): `mindmap` as before, and later `sequence` or a host layout's `custom:` name, each with its own bindings. The editing session reads how a document is edited from `editingOf` alone, so a line's label in a document with lifelines or messages is placed by layout whatever its `kind` says.
