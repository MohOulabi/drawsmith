---
'@drawsmith/registry': minor
---

The ready-made `Editor` now shows the sequence diagram's plus buttons: one by a lifeline selected alone, which adds an activation bar, and one by the first of the messages selected, which wraps them in a fragment. `EditorShell` and `Editor` take `sequenceButtons`, which gives the editor the library's sequence kind as `topicButtons` gives it the mind map kind. `Editor` turns it on, and false turns it off. A kind named `sequence` in `kinds` is the host's own and is left as it is. The Arabic dictionary names both buttons.
