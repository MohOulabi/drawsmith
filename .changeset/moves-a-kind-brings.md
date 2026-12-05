---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

A diagram kind of your own now says how its things are moved by hand. `editing.moves` holds moves by name, each one function, `land`, from where the pointer is to what a drop there would do and what to show meanwhile: a line in the gap, the thing it lands in, where it stops and why, guides, and a word by the pointer. The editor runs the drag from that answer, as one undo step, with the arrow keys, touch, Escape and what a screen reader hears coming from the same move. A move marked `live` runs as the pointer moves. `editing.add` and `editing.connect` answer the same way for a node added to the kind and a line drawn from one of its things. The new entry `@drawsmith/core/kind-kit` has two helpers that write a move: `between`, for things that land in a gap, and `slide`, for things that move along one axis. `feel.move.stop` sets how far the bar at a stop reaches, and the dictionary has `moveLocked`, said when something locked is dragged.
