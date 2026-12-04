---
'@drawsmith/core': patch
---

`deleteElements` in a sequence diagram now takes a fragment, an activation bar or a note not tied to a lifeline when every message it spans goes in the same step, whether the messages were named or went with a lifeline. Before, the part stayed and its range slid onto the messages after it, so a `loop` whose only message was deleted wrapped its neighbour. A note tied to a lifeline keeps its row, and a locked part stays.
