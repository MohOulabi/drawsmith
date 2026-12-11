---
'@drawsmith/core': minor
---

A kind is typed whole through `defineKind<KindTypes>({ ... })`, with `KindTypes` from `@drawsmith/core/edit`: its commands, its `look` and its `canConnect` are typed as an editor reads them, with no cast and no `satisfies`. `KindTypes` is a type alone, so the main entry still loads no command or theme code. A kind named `mindmap` or `sequence` may now bring commands of its own, named `mindmap/<name>` and `sequence/<name>`.
