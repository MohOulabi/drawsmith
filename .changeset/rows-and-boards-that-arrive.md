---
'@drawsmith/core': minor
'@drawsmith/dom': minor
---

Class, entity, state, requirement and C4 diagrams, user journeys, timelines and boards are written into an editor as their text arrives, while a person edits them.

**Changed.**

- The rows of a box are merged row by row with what a person did. A row they changed or deleted stays so, a row they added keeps its place, and a row the text adds goes at the end of its part, which may be the middle of the box. A box waits while one of its rows is selected, so the selected row stays the one picked, and takes what arrived once it is let go.
- Undo and Redo keep a box's rows row by row. Undoing a step that deleted one row brings that row back where it was and keeps the rows written since.
- An element Undo puts back goes after the element it followed in its list, when that one is still there. A card deleted from a column comes back after the card above it, even after cards were written above it meanwhile.
- A box the text later opens as a frame, as a state that becomes a composite state, becomes that frame under the same id, with its lines, unless a person touched it.
- A mind map or a sequence diagram that arrives beside other things moves away from what it was put beside as it grows, until it stands clear of every box, frame and region there. Once a person moves it, it stays where they put it.
