---
'@drawsmith/react': patch
---

Adds `EditorSession.answerNewNodes()`, which says a host answers the nodes asked for where a new line is dropped on empty canvas itself, reading them with `getNewNodeRequest`, until the function it gives back is called. `useNewNodeRequest` now says so this way rather than by listening with an empty function; what a drop does is unchanged.
