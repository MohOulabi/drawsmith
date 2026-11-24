---
'@drawsmith/core': minor
---

Adds `combinePacks` and the `Pack` type to `@drawsmith/core/svg`. A pack is a host's definitions that belong together, an object with any of `shapes`, `layouts`, `rules`, `commands` and `icons`, and `combinePacks(packs)` joins several into one set of lists to give a consumer. Lists keep the order given, and icon sets are made one by `combineIcons`. A name two definitions of one kind share is refused with the error a list holding a name twice gives, naming the packs it came from. Before this a host joined the five lists by hand and met a repeated name only when a list was used.
