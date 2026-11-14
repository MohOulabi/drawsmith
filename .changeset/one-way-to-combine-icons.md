---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/icons': minor
---

Combining icon sets has one name and one home.

- Adds `combineIcons(sets)` to `@drawsmith/core/svg`, beside `IconSet`: several sets as one, the first that has a name winning, with the sets kept on it as `sets` so `useIcons` lists them apart.
- Removes `combineIcons` from `@drawsmith/react/edit`: import it from `@drawsmith/core/svg`, which every host that draws already has.
- Removes `combineIconSets` from `@drawsmith/icons`, which did the same job without keeping `sets`: write `combineIcons([iconifySet(tabler), builtinIconSet])` with core's function. The icons package still depends on nothing; its sets go into core's function as they go everywhere core's `IconSet` is expected.
