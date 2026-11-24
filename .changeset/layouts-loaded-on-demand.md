---
'@drawsmith/core': patch
---

The entries layout loads on demand are named as what they are. `@drawsmith/core/layout/layered`, `/layout/sequence`, `/layout/radial`, `/layout/tree` and `/layout/arranged` become `@drawsmith/core/internal/layout/layered`, `/sequence`, `/radial`, `/tree` and `/arranged`, beside the Mermaid readers. They exist only so that `layoutDoc` can load a layout when a document needs it, and nothing about them is promised. A host calls `layoutDoc` from `@drawsmith/core/layout` as before, and nothing it does changes.
