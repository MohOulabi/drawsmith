---
'@drawsmith/core': minor
---

A kind's own `deleteElements`, `duplicate` or `paste` is given `ctx.builtin(args, { before, after })`, the editor's own command run after ops of its own and before others, as one undo step. The three are typed as `KindForm`.
