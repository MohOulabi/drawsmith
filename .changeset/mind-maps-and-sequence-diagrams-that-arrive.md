---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A mind map or a sequence diagram written into the editor arrives as one diagram, and a second answer can add to either.

**Changes.**

- A mind map or a sequence diagram that arrives on its own is one region from the first part written, and stays clear of what is already on the canvas while it is written.
- A mind map grows from what is drawn: a topic once drawn moves only to make room, and when the writing ends complete the map is laid out once more. A sequence diagram keeps the space a person adds before a lifeline or a message.
- A part of a sequence diagram that names a message the text has not written yet waits for that message, so a loop or a bar lands round the messages it is about.
- With `extend`, a message the answer adds goes after the message before it in the text, a mind map topic is matched by its parent and its label, and a note, a fragment or a bar of a sequence diagram by what it is and the lifelines it stands on. `extend-not-matched` is now given only for a timeline, a user journey or a kanban board.

**Adds.**

- An optional third argument to `asRegion` in `@drawsmith/core/edit`, the region's id.
