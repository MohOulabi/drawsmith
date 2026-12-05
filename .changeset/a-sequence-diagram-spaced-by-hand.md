---
'@drawsmith/core': minor
---

A sequence diagram keeps the spacing a person gives it. A message may hold `room`, how much more space stands above it than layout gives it, and a lifeline may hold `room` for the space before it in its row and `drop` for how far its header starts below the top row. Everything after a spaced message or lifeline moves with it, so a message added later lands on nothing, and time never runs backwards on the page. Leaving the fields out draws a diagram as before, `positions: 'fresh'` leaves them out, and the Mermaid writer reports them as positions it cannot hold.

A lifeline's `stem` is now the least length of its tail: a tail never ends above the last message or activation bar on it, where a shorter `stem` was drawn exactly before.
