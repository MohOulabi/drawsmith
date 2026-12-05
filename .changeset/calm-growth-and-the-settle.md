---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Text that arrives in an editor now grows calmly round what a person did, and is laid out once more when it ends.

**Adds.**

- While a writing is open, the boxes it wrote that nobody placed, sized, turned, holds or locked may move to make room for what arrives, for a box that grew or one that belongs between two others. A box a person moved, a box the text placed, the two ends of a line a person bent or drew, a backdrop and every box the writing did not write hold still. What moved glides with the editor's glide, and what is new fades in to its own opacity over 240 ms. One glide runs at a time. Under reduced motion nothing fades and nothing glides.
- `settle` on `createStream` and on `EditorRoot`, which the registry's editor passes on: `'fresh'` (the default, the viewer's word) lays out once more the boxes nobody touched when the writing ends as complete, as a set round everything else, in the writing's own undo step, and they glide there once. `'keep'` leaves them where they grew. A stopped writing is never laid out again. The end waits for nothing a person holds: what they hold is never part of it.
- `StreamState.bounds`, the box round what the writing wrote that is drawn, through `useStreaming` too.
- `Glide.added`, the nodes and frames a growth added, which fade in.
- In the registry, a Show button on `WritingBar` that brings what is being written into the middle of the view, with the words `showWriting` and `showWritingLabel` in English and Arabic.
