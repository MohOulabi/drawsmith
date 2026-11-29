---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

The keyboard walks a mind map on a free canvas as a tree, and a screen reader hears which region a selected member is in.

**Changes.**

- Inside a mind map region, Alt with . and , walks the tree from its root, each branch before the topic it leads to, and the arrows move to the parent, a child or a sibling, as in a whole mind map. A sequence region is read lifelines first, then messages in time order. A line from outside the region is not taken for a branch.
- `selectOutside` (Alt+Shift+Enter) goes from a topic to its region, and from a region on the canvas to the canvas, with nothing selected.

**Adds.**

- `Labels.inRegion(selection, region)`: the selection's words when everything selected lies in one region, such as "Topic one, in Mind map" or "2 nodes selected, in Mind map". A host's own dictionary gains this key. The registry's Arabic dictionary has it.
