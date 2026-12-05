---
'@drawsmith/core': minor
---

Adds commands to `@drawsmith/core/edit` that edit the parts of a sequence diagram by the messages they belong to, each naming messages by id and counting them within one diagram:

- Activation bars: `addActivation`, `moveActivation` (to another lifeline, or along its messages keeping how many it covers, governed by `move`) and `resizeActivation` (one end to another message, governed by `resize`).
- Notes: `addNote` and `moveNote` (governed by `move`), over a lifeline, beside it, or over two, at a place in time, with `joins` saying whether a note between two messages is in the fragments of the one before or after it.
- Fragments: `addFragment` (round messages, the selection by default), `setFragmentRange` (take messages in or let them go, governed by `resize`), `moveFragment` (slide over the messages, governed by `move`), `addSection`, `moveSection` (governed by `move`), `removeSection` (governed by `delete`) and `relabelSection` (governed by `editText`), with `messagesWithin` to read which messages lie between two heights as drawn.
- Lifelines: `moveLifeline` takes `others`, so several lifelines move as one step, each to its own place and drop (`LifelineTurn`); `spaceLifelines` (evenly between the first and last), `alignLifelineTops` (headers on one row), both governed by `move`, and `setCreatedBy` and `setDestroyedBy` (governed by `connect`), which name the message that creates a lifeline or ends it with a cross.
- `tidySequence`: Tidy up for a sequence diagram, which keeps the spacing a person gave and puts right only what is nearly right or in the way.

Each needs no layout: what it reads of the drawing (tails across, message heights, header boxes) it is given in its arguments.
