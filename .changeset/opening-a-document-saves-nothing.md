---
'@drawsmith/core': minor
'@drawsmith/dom': patch
'@drawsmith/react': patch
---

The places the canvas writes for what a document left without one now say so. Where a document leaves nodes without a place, the canvas lays them out and writes their places to the store; that batch used to come with source `host`, so a host that saved in `onChange` wrote a document back just because it was opened, which, with a page served from an older copy, could write old data over a newer edit. It now has its own source, `layout` (a new member of `OpSource`, also taken by `ApplyOptions.source`), in both `onOps` and `onChange`. The document means the same, so a save skips it: `onChange={(doc, { source }) => { if (source !== 'layout') save(doc); }}` writes nothing when a document is opened, and the next change carries the places.
