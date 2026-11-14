---
'@drawsmith/core': patch
---

`fixedEnd(shapes, node, box, port, at, outline)` and its `EndPoint`, in `@drawsmith/core/routing/edit` beside their inverse `fixedEndNear`, are public: the point and side where an end a document fixes (a named port, or a side with a place along it) is drawn, by the one rule every drawer uses, for a host that draws or places something at a line's end.
