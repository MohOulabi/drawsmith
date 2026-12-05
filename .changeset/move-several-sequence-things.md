---
'@drawsmith/core': minor
'@drawsmith/dom': patch
---

Several things of a sequence diagram now move as one. Selected lifelines dragged by one of them go across together, and selected messages go earlier or later together, by a drag or the arrow keys, each as one undo step. A bar, note or fragment that covered only the messages moved goes with them, and `MoveMessageArgs` gains `ranges` for a caller that says where each should run. Select contents on a fragment adds the messages it holds. A frame round lifelines is moved by its title through the sequence kind's new `frame` move, and the step is named for the frame. The sequence kind's `menu` adds rows that space the selected lifelines evenly, align their tops and tidy the selection or the diagram. Tidy up now runs in an editor on a canvas that holds only a sequence diagram spaced by hand.
