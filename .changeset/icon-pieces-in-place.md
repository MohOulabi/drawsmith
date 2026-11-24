---
'@drawsmith/icons': patch
---

Fixes icons drawn with a piece out of place. An icon made of several shapes had each later shape moved by where the one before it ended whenever that shape's path began with a relative move. Nine built-in icons were drawn wrong (`api`, `broadcast`, `bug`, `cluster`, `container`, `loadbalancer`, `package`, `service`, `terminal`), and so was any Iconify or cloud icon written that way. Filled shapes that overlap are now kept as separate paths, so one never cuts a hole in another.
