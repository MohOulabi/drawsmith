---
'@drawsmith/icons': minor
---

Adds what an icon picker needs to every set. A set made by `createIconSet` now has `names()`, each icon once under its own name in the order given, and takes a `label`. `builtinIconSet` is labelled "Built-in". `iconifySet` and `cloudIconSet` take a `label` too, and an Iconify set without one uses the name it gives itself. Before this, `useIcons` listed no names for the built-in icons.
