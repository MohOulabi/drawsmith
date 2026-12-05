---
'@drawsmith/core': patch
'@drawsmith/dom': patch
---

Text that arrives while a person edits can now take things back.

- A box or line the writing wrote and the text no longer says is removed, with the lines at that box. It stays when a person changed it, holds it or locked it, when a line or box of theirs refers to it, when Undo or Redo could still reach a step of theirs that names it, or when a kind says something that stays needs it.
- A field the text gave and no longer gives is cleared, such as a label. A place the editor gave a box is never cleared.
- What arrives goes after what comes before it in the text, so boxes and lines keep the text's order, also when they arrive late because a person brought back a box they had deleted.
- In a tree or a mind map, children the text writes under a branch a person deleted are left out, and come back with the branch through Undo. A box the text puts in a frame a person deleted with everything in it is left out. If they kept what was in the frame, the box arrives outside any frame.
- Fresh ids, for text ids already taken, come from the store's own id source (`idFactory`).
