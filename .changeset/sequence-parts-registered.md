---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

The commands that edit a sequence diagram's parts are built-in commands, run by name and governed through the store like every other: `addActivation`, `addNote`, `addFragment` and `addSection` by no switch; `moveActivation`, `moveNote`, `moveFragment`, `moveSection`, `spaceLifelines`, `alignLifelineTops` and `tidySequence` by `move`; `resizeActivation` and `setFragmentRange` by `resize`; `setCreatedBy` and `setDestroyedBy` by `connect`; `relabelSection` by `editText`; and `removeSection` by `delete`. A refusal names the switch, and each has a name and an undo step title in the dictionary.

- `keepDrawnSpacing` turns a sequence diagram that holds a place for every lifeline and message into one spaced by room, kept as it is drawn, from where its parts are drawn and where the layout puts them. Governed by `move`.
- Tidy up (`tidy`, `tidySelection`) tidies a sequence diagram's spacing in the same step, and is offered while a part holds spacing a person gave. `distribute` across spaces selected lifelines by their tails, and `align` to the top puts their headers on one row. These are the ways to call `tidySequence`, `spaceLifelines` and `alignLifelineTops`.
- A part `tidySequence`'s `slack` does not name may stand closer than the layout's spacing by the room the layout leaves round words: 28 for a lifeline, 14 for a message.
- A step of `moveLifeline` with `others` is named by every lifeline it moved, and the dictionary says "Moved 3 elements".
