---
'@drawsmith/core': patch
'@drawsmith/dom': patch
---

A copy of something a rule places now lands beside what it was copied from, in the same diagram, selected and editable like the original. Nothing is added to or removed from the public names.

- **Mind maps.** A copy of a topic (Mod+D, the menu's Duplicate, a copy and paste, or a drag with Alt held) is its next sibling, a copy of a branch brings the topics under it, and a copy of the root is a child of the root. Before, every copy became a second root that the layout drew far from the map, with nothing to drag it by.
- **Trees and org charts.** A copy hangs from the same parent as its source, with what hangs under it.
- **Lifelines, messages and stack members.** A copy of a lifeline is the next lifeline, a copy of a message the next message, and a copy of a card or another stack member the next member of its stack. Before, each went to the end.
- `collectElements` takes the nodes under a tree node and the line from its parent, and `paste` puts each copy whose source is in the document right after it.
- A paste of topics, lifelines or cards whose diagram is there goes into it, where before it was laid out on its own as a new diagram beside the rest.
- A drag with Alt held on a topic, a lifeline's header, a message's line or a stack member leaves it where it is and lands a copy where it is let go, as one undo step. Before, it did nothing.
