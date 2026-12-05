---
'@drawsmith/core': minor
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

A kind can now bring its own handles and its own look.

`handles(ctx, thing)` on a kind gives a list of `KindHandle`s for a selected node, or for one under the pointer. Each has a name, a place taken from the node's box, and either `run`, a command pressed as a button, or `grip`, the `grip` of one of the kind's moves, which a drag from it starts. The editor draws them, finds their press with a mouse and a finger, and reaches them from the keyboard with Alt+K, where Enter or Space presses a button and the arrows step a grip's move. The handle's name is read from the kind's `words`. They are one new overlay, `kindHandles`, with `Canvas.KindHandles` to restyle, replace or remove it, and `kindHandles` in `drawOverlays`. `feel.handle` sets their size and reach.

`look(node, ctx)` on a kind says how each of its nodes looks where it stands. A `KindLook` gives a shape, a style, a solid fill, an underline and a count. Measuring and drawing read the same answer, so a look that changes a node's size changes the layout too. Its context is `KindLookContext` from `@drawsmith/core/svg`.

A kind's keys now reach its only unit on a plain canvas when nothing is selected. Escape then Tab leaves the canvas in a kind that binds Tab. A kind's command that returns a selection and no ops selects without an undo step, so an arrow bound to one walks between the kind's things.

A new key action, `nextHandle`, is bound to Alt+K. Hosts with their own `actions` labels add a word for it.
