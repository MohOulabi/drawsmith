---
'@drawsmith/core': patch
---

`paste` and `duplicate` keep the message indices of what they copy when no message is copied with it: an activation bar, a fragment or a note copied alone covers the messages it covered, and a lifeline copied alone keeps `createAt` and `destroyAt`. Before, the indices were counted past the document's last message, so the copy of a bar was drawn as a stub under the last message and the copy of a fragment or note pointed at nothing.
