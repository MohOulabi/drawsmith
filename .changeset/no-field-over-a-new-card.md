---
'@drawsmith/react': patch
---

**Fixes.** A node made by a click on a connection point no longer opens a text field on the canvas when a host's `renderNode` draws its label: the canvas asked the content layer before the layer had been given the new node, and took its silence for a label drawn there. The layer now answers from the session's own document for an element it has not been given yet.
